import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { beforeAll, afterAll, it } from 'vitest';
import { createHarness, cookieHeader, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, enableVendor, PNG_BYTES } from '../support/fixtures.js';

const sizes=[[1920,1080],[1440,900],[1366,768],[1280,720],[768,1024],[390,844],[360,800]] as const;
const evidence=process.env.M07_SCROLL_EVIDENCE_DIR ?? process.env.RUNNER_TEMP ?? os.tmpdir();
const before=process.env.M07_CAPTURE_BEFORE==='1';
let h:Harness, browser:Browser, vite:ViteDevServer, customer:Page, vendor:Page, admin:Page;
let base='', thread='', support='', customerCookie='', vendorCookie='', adminCookie='';
const errors:string[]=[];
async function inject(cookie:string,url:string,payload:unknown){
 const r=await h.app.inject({method:'POST',url,headers:{cookie,'idempotency-key':`scroll-${crypto.randomUUID()}`},payload:payload as any});
 expect(r.statusCode,r.body).toBe(201);return r.json();
}
async function apiMessage(cookie:string,id:string,body:string,adminMode=false){
 return inject(cookie,adminMode?`/api/admin/support/${id}/messages`:`/api/messages/threads/${id}/messages`,{body});
}
async function open(page:Page,id:string,adminMode=false){
 await page.goto(`${base}/${adminMode?'admin/messages':'messages'}?thread=${id}`,{waitUntil:'networkidle'});
 if(before) await expect(page.locator('.message-bubble')).toHaveCount(50);
 else await expect(page.locator('.message-composer')).toBeVisible();
}
async function send(page:Page,other:Page,body:string){
 await page.bringToFront();
 const outsideY=await page.evaluate(()=>scrollY);
 await page.getByLabel('اكتب رسالة',{exact:true}).fill(body);
 const response=page.waitForResponse(r=>r.request().method()==='POST'&&/\/messages$/.test(new URL(r.url()).pathname));
 await page.getByRole('button',{name:'إرسال الرسالة',exact:true}).click();expect((await response).status()).toBe(201);
 await expect(page.getByLabel('اكتب رسالة',{exact:true})).toHaveValue('');
 expect(await page.evaluate(()=>scrollY),'sending leaves the outer page in place').toBe(outsideY);
 await expect(page.getByLabel('اكتب رسالة',{exact:true})).toBeFocused().catch(async error=>{
  await fs.mkdir(evidence,{recursive:true});await fs.writeFile(path.join(evidence,'focus-failure.json'),JSON.stringify(await page.evaluate(()=>({tag:document.activeElement?.tagName,id:document.activeElement?.id,focused:document.hasFocus(),disabled:document.querySelector<HTMLTextAreaElement>('#message-draft')?.disabled}))));throw error;
 });
 await other.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect(other.locator('.message-bubble').filter({hasText:body}).last()).toBeVisible({timeout:12000});
}
async function metrics(page:Page){return page.evaluate(()=>{
 const rect=(s:string)=>{const e=document.querySelector(s)!;const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height}};
 const e=document.querySelector<HTMLElement>('.message-stream')!;
 return {workspace:rect('.message-workspace'),composer:rect('.message-composer'),header:rect('.conversation-header'),stream:rect('.message-stream'),client:e.clientHeight,scroll:e.scrollHeight,top:e.scrollTop,y:scrollY,overflow:document.documentElement.scrollWidth>innerWidth};
});}
async function bounded(page:Page){
 await expect.poll(async()=>{
  const m=await metrics(page),height=await page.evaluate(()=>visualViewport?.height??innerHeight);
  return Math.abs(m.workspace.bottom-(height-12))<2;
 }).toBe(true);
 const m=await metrics(page);expect(m.overflow).toBe(false);
 for(const selector of ['.conversation-header','.message-composer','.composer-controls button']){
  for(const item of await page.locator(selector).all()){
   const r=(await item.boundingBox())!;
   expect(r.y,selector).toBeGreaterThanOrEqual(m.workspace.top-1);
   expect(r.y+r.height,selector).toBeLessThanOrEqual(m.workspace.bottom+1);
   expect(r.y+r.height,selector+' visible viewport').toBeLessThanOrEqual(await page.evaluate(()=>visualViewport?.height??innerHeight));
  }
 }
 expect(m.stream.height).toBeGreaterThan(25);expect(m.scroll).toBeGreaterThan(m.client);
 expect(m.workspace.bottom).toBeLessThanOrEqual(await page.evaluate(()=>innerHeight));return m;
}
async function capture(page:Page,name:string){
 await page.evaluate(()=>document.fonts.ready);await fs.mkdir(evidence,{recursive:true});
 await page.screenshot({path:path.join(evidence,`marketplace-m07-scroll-${name}.png`),animations:'disabled'});
}
beforeAll(async()=>{
 h=await createHarness();await h.reset();
 const w=await bootstrapCatalogWorld(h,{availabilityMode:'quantity',commerceMode:'direct_contact',revenueMode:'subscription',commissionBps:null,shippingEnabled:false,paymentMethods:[]});adminCookie=w.adminCookie;
 const v=await enableVendor(h,adminCookie,'scroll','scroll-fixture',w.cityId);vendorCookie=v.cookie;
 const registration=await h.app.inject({method:'POST',url:'/api/auth/register',payload:{email:'scroll-customer@acceptance.test',password:'scroll-password-1',displayName:'عميل اختبار التمرير'}});expect(registration.statusCode).toBe(201);customerCookie=cookieHeader(registration);
 thread=(await inject(customerCookie,'/api/messages/threads',{kind:'customer_vendor',storeId:v.storeId})).thread.id;
 support=(await inject(vendorCookie,'/api/messages/threads',{kind:'vendor_admin'})).thread.id;
 for(let i=0;i<14;i++){
  const reg=await h.app.inject({method:'POST',url:'/api/auth/register',payload:{email:`scroll-list-${i}@acceptance.test`,password:'scroll-password-1',displayName:`اختبار قائمة ${i}`}});expect(reg.statusCode).toBe(201);
  await inject(cookieHeader(reg),'/api/messages/threads',{kind:'customer_vendor',storeId:v.storeId});
 }
 const api=await h.app.listen({host:'127.0.0.1',port:0});
 const frontend=before&&process.env.M07_BASELINE_WEB_DIR?process.env.M07_BASELINE_WEB_DIR:path.resolve('web');
 vite=await createServer({configFile:path.resolve('vite.config.ts'),root:frontend,cacheDir:path.resolve('node_modules/.vite-m07-scroll'+(before?'-baseline':'')),server:{host:'127.0.0.1',port:0,strictPort:false,fs:{allow:[process.cwd(),path.resolve(frontend,'..')]},proxy:{'/api':{target:api,changeOrigin:false},'/uploads':{target:api,changeOrigin:false}}},logLevel:'error'});await vite.listen();base=`http://127.0.0.1:${(vite.httpServer!.address() as {port:number}).port}`;
 // Playwright's headless default hides native scrollbars, defeating visual/drag acceptance.
 browser=await chromium.launch({headless:true,ignoreDefaultArgs:['--hide-scrollbars']});
 async function page(cookie:string){const c=await browser.newContext({viewport:{width:1440,height:900},locale:'ar-SA',timezoneId:'Asia/Riyadh',deviceScaleFactor:1,reducedMotion:'reduce'});await c.addCookies(cookie.split(';').map(s=>{const [name,...value]=s.trim().split('=');return {name:name!,value:value.join('='),url:base}}));const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));return p;}
 customer=await page(customerCookie);vendor=await page(vendorCookie);admin=await page(adminCookie);
},120000);
afterAll(async()=>{await browser?.close();await vite?.close();await h?.close()});

it('keeps 50 sequential messages, independent scrolling, latest-message intent and composers stable in customer/vendor/admin viewports',async()=>{
 if(before){
  for(let i=0;i<50;i++)await apiMessage(i%2?customerCookie:vendorCookie,thread,`رسالة تشخيص ${i+1} — `+'نص طويل لاختبار تراكم الرسائل والتمرير. '.repeat(10));
  await open(customer,thread);const result=[];
  for(const [width,height] of sizes){await customer.setViewportSize({width,height});await customer.evaluate(()=>window.scrollTo(0,0));await capture(customer,`before-${width}x${height}`);result.push({width,height,...await metrics(customer)});}
  await customer.setViewportSize({width:1440,height:900});await customer.evaluate(()=>window.scrollTo(0,0));
  const first=await metrics(customer);await customer.locator('.message-stream').hover();await customer.mouse.wheel(0,-600);await customer.waitForTimeout(150);const second=await metrics(customer);
  await fs.writeFile(path.join(evidence,'before-metrics.json'),JSON.stringify({sizes:result,wheel:{before:first,after:second}},null,2));
  expect(result.every(m=>m.composer.bottom<=m.workspace.bottom&&m.composer.bottom<=m.height),'baseline reproduces clipped composer').toBe(true);return;
 }
 await open(customer,thread);await open(vendor,thread);
 for(let i=0;i<50;i++){
  const body=`رسالة متتابعة ${i+1} — `+(i%5===0?'نص طويل متعدد الأسطر للتحقق من ثبات السجل دون تمدد الحاوية.\n'.repeat(12):'إرسال واستقبال فعلي عبر نموذج المحادثة.');
  await send(i%2?customer:vendor,i%2?vendor:customer,body);await bounded(i%2?customer:vendor);
 }
 await expect(customer.locator('.message-bubble')).toHaveCount(50);await expect(vendor.locator('.message-bubble')).toHaveCount(50);
 // Native wheel scrolling stays inside the history, and incoming data must not steal a reader's position.
 const stream=customer.locator('.message-stream');await stream.hover();const external=await customer.evaluate(()=>scrollY);
 await customer.mouse.wheel(0,-100000);await expect.poll(()=>stream.evaluate(e=>e.scrollTop)).toBeLessThan(10);
 await expect(customer.getByRole('button',{name:/أحدث الرسائل/})).toBeVisible();
 const oldTop=await stream.evaluate(e=>e.scrollTop);
 await send(vendor,customer,'وارد أثناء مراجعة الرسائل القديمة');
 expect(await stream.evaluate(e=>e.scrollTop)).toBeCloseTo(oldTop,0);expect(await customer.evaluate(()=>scrollY)).toBe(external);
 await customer.getByRole('button',{name:/أحدث الرسائل/}).click();await expect.poll(()=>stream.evaluate(e=>e.scrollHeight-e.clientHeight-e.scrollTop)).toBeLessThan(3);
 await stream.evaluate(e=>{e.scrollTop=0});await send(customer,vendor,'إرسال أثناء مراجعة سجل قديم');await expect.poll(()=>stream.evaluate(e=>e.scrollHeight-e.clientHeight-e.scrollTop)).toBeLessThan(3);expect(await customer.evaluate(()=>scrollY)).toBe(external);
 await send(vendor,customer,'وارد عند أسفل المحادثة');await expect.poll(()=>stream.evaluate(e=>e.scrollHeight-e.clientHeight-e.scrollTop)).toBeLessThan(3);
 const stable=await stream.evaluate(e=>e.scrollTop);await customer.evaluate(()=>window.dispatchEvent(new Event('online')));await customer.waitForTimeout(300);expect(await stream.evaluate(e=>e.scrollTop)).toBeCloseTo(stable,0);
 await stream.focus();await customer.keyboard.press('Home');await expect.poll(()=>stream.evaluate(e=>e.scrollTop)).toBeLessThan(10);
 await customer.keyboard.press('End');await expect.poll(()=>stream.evaluate(e=>e.scrollHeight-e.clientHeight-e.scrollTop)).toBeLessThan(3);
 await stream.hover();await customer.mouse.wheel(0,-600);await expect.poll(()=>stream.evaluate(e=>e.scrollHeight-e.clientHeight-e.scrollTop)).toBeGreaterThan(100);
 await customer.mouse.wheel(0,100000);await expect.poll(()=>stream.evaluate(e=>e.scrollHeight-e.clientHeight-e.scrollTop)).toBeLessThan(3);expect(await customer.evaluate(()=>scrollY)).toBe(external);
 const list=vendor.locator('.thread-list');await list.hover();await vendor.mouse.wheel(0,800);await expect.poll(()=>list.evaluate(e=>e.scrollTop)).toBeGreaterThan(20);await bounded(vendor);
 // Existing private attachment API and the UI composer remain intact.
 await customer.locator('input[type="file"]').setInputFiles({name:'scroll-image.png',mimeType:'image/png',buffer:PNG_BYTES});await expect(customer.locator('.attachment-chip')).toHaveCount(1);
 await send(customer,vendor,'صورة ضمن المحادثة');const image=vendor.getByRole('link',{name:/scroll-image.png/});await expect(image).toBeVisible();const img=await vendor.request.get(new URL((await image.getAttribute('href'))!,base).href);expect(img.status()).toBe(200);expect(Buffer.from(await img.body()).equals(PNG_BYTES)).toBe(true);
 await open(vendor,support);await open(admin,support,true);
 await send(vendor,admin,'طلب دعم طويل — '+'رسالة دعم البائع إلى الإدارة. '.repeat(20));await send(admin,vendor,'رد الإدارة على طلب الدعم');
 for(let i=0;i<16;i++)await apiMessage(adminCookie,support,`متابعة دعم ${i+1} — `+'تفاصيل دعم طويلة لاختبار السجل الإداري. '.repeat(10),true);
 await admin.evaluate(()=>window.dispatchEvent(new Event('online')));await expect(admin.locator('.message-bubble')).toHaveCount(18);
 await vendor.evaluate(()=>window.dispatchEvent(new Event('online')));await expect(vendor.locator('.message-bubble')).toHaveCount(18);
 const layoutEvidence=[];
 for(const [width,height] of sizes){
  for(const [label,p] of [['customer',customer],['vendor',vendor],['admin',admin]] as const){
   await p.setViewportSize({width,height});await p.evaluate(()=>window.scrollTo(0,0));layoutEvidence.push({role:label,width,height,...await bounded(p)});await capture(p,`after-${label}-${width}x${height}`);
  }
 }
 await customer.setViewportSize({width:390,height:844});await stream.evaluate(e=>{e.scrollTop=0});
 const touchBox=(await stream.boundingBox())!,touchY=await customer.evaluate(()=>scrollY);
 const cdp=await customer.context().newCDPSession(customer);await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true});
 const touchX=touchBox.x+touchBox.width/2,startY=touchBox.y+touchBox.height*.8;
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touchX,y:startY}]});
 for(let i=1;i<=6;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touchX,y:startY-touchBox.height*.6*i/6}]});await customer.waitForTimeout(20)}
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await expect.poll(()=>stream.evaluate(e=>e.scrollTop)).toBeGreaterThan(20);expect(await customer.evaluate(()=>scrollY)).toBe(touchY);await cdp.detach();
 // Drag the real RTL scrollbar thumb, rather than moving focus to clipped controls.
 await customer.setViewportSize({width:1440,height:900});await bounded(customer);
 expect(await stream.evaluate(e=>(e as HTMLElement).offsetWidth-e.clientWidth),'visible native scrollbar gutter').toBeGreaterThanOrEqual(10);
 const bar=(await stream.boundingBox())!;let dragged=false;
 // Native platforms differ in whether arrow buttons precede the thumb.
 for(const offset of [8,26,18]){
  await stream.evaluate(e=>{e.scrollTop=0});await customer.mouse.move(bar.x+6,bar.y+offset);await customer.mouse.down();
  const afterDown=await stream.evaluate(e=>e.scrollTop);
  await customer.mouse.move(bar.x+6,bar.y+Math.min(bar.height-20,150),{steps:8});await customer.mouse.up();
  if(await stream.evaluate(e=>e.scrollTop)>afterDown+20){dragged=true;break}
 }
 expect(dragged,'dragging the native scrollbar thumb moves history').toBe(true);
 // A reduced visual viewport approximates the space left by a mobile keyboard; real IME testing is manual.
 await customer.setViewportSize({width:390,height:460});await customer.getByLabel('اكتب رسالة',{exact:true}).focus();await bounded(customer);await capture(customer,'after-keyboard-390x460');
 await customer.setViewportSize({width:1440,height:900});await customer.reload({waitUntil:'networkidle'});await expect(customer.locator('.message-bubble')).toHaveCount(54);await expect.poll(()=>stream.evaluate(e=>e.scrollHeight-e.clientHeight-e.scrollTop)).toBeLessThan(3);await bounded(customer);
 await vendor.getByRole('button',{name:'العودة إلى قائمة المحادثات'}).click();await expect(vendor.locator('.message-sidebar')).toBeVisible();
 const otherThread=vendor.locator('.thread-list-item').filter({hasText:'اختبار قائمة 1'}).first();await otherThread.click();await expect(vendor.locator('.message-composer')).toBeVisible();await open(vendor,thread);await expect(vendor.locator('.message-bubble')).toHaveCount(54);await bounded(vendor);
 await fs.writeFile(path.join(evidence,'after-metrics.json'),JSON.stringify({uiSequentialMessages:50,customerVendorMessages:54,vendorAdminMessages:18,layouts:layoutEvidence,javascriptErrors:errors},null,2));
 expect(errors).toEqual([]);
},300000);
