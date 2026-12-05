import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { beforeAll, afterAll, describe, it } from 'vitest';
import { createHarness, type Harness } from '../support/harness.js';
import { bootstrapCatalogWorld, enableVendor, multipartFile, type World } from '../support/fixtures.js';
import { DEFAULT_CUSTOMIZATION, sectionSchema, type CustomizationDocument } from '../../src/modules/customization/document.js';
import { openCatalogFilters } from '../support/catalog-filters.js';

// Run only against a dedicated empty-schema *_test DB; no global migration/restore setup.
let h: Harness, world: World, browser: Browser, vite: ViteDevServer;
let base = '', attributeId = '', colorId = '', imagePath = '', productId = '', sellerCookie = '';
let variants: Array<{id: string; sku: string}> = [];
let fixtureDocument: CustomizationDocument;
const evidence = process.env.UI04_EVIDENCE_DIR ?? process.env.RUNNER_TEMP ?? path.resolve('../Marketplace-INT-03-Support/private/browser');
const widths = [360, 390, 768, 1024, 1440, 1920];
const errors: string[] = [];
async function call(method: 'POST'|'PATCH'|'PUT'|'GET'|'DELETE', url: string, payload?: unknown, status = 200) {
  const res = await h.app.inject({method, url, headers:{cookie:world.adminCookie}, ...(payload === undefined ? {} : {payload:payload as any})});
  expect(res.statusCode, `${method} ${url}: ${res.body}`).toBe(status);
  return res.statusCode === 204 ? null : res.json();
}
async function upload(url: string, png: Buffer, status = 200) {
  const file = multipartFile('file','ui04.png','image/png',png);
  const res = await h.app.inject({method:'POST',url,headers:{cookie:world.adminCookie,...file.headers},payload:file.payload});
  expect(res.statusCode,res.body).toBe(status); return res.json();
}
async function publish() {
  await call('PUT','/api/admin/storefront-customization/draft',fixtureDocument);
  await call('POST','/api/admin/storefront-customization/publish');
}
async function pageAt(width: number, motion: 'reduce'|'no-preference' = 'reduce', admin = false) {
  const context = await browser.newContext({viewport:{width,height:900},locale:'ar-SA',reducedMotion:motion,hasTouch:width<1024});
  if(admin) await context.addCookies(world.adminCookie.split(';').map(p=>{const [name,...v]=p.trim().split('=');return {name:name!,value:v.join('='),url:base}}));
  await context.route('**/*',route=>{
    const host = new URL(route.request().url()).hostname;
    return ['127.0.0.1','localhost','fonts.googleapis.com','fonts.gstatic.com'].includes(host)?route.continue():route.abort();
  });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  page.on('pageerror',error=>errors.push(error.message));
  return page;
}
async function capture(page: Page, name: string) {
  await page.evaluate(()=>document.fonts.ready);
  await page.locator('img').evaluateAll(async imgs=>Promise.all((imgs as HTMLImageElement[]).map(async im=>{im.loading='eager';await im.decode().catch(()=>{})})));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' horizontal bounds').toBe(true);
  expect(await page.locator('img[src*="uploads/"]').evaluateAll(imgs=>(imgs as HTMLImageElement[]).every(im=>im.naturalWidth>0)),name+' images').toBe(true);
  await page.screenshot({path:path.join(evidence,'marketplace-ui04-'+name+'.png'),fullPage:true,animations:'disabled'});
}
beforeAll(async()=>{
  if(!new URL(process.env.MYSQL_DATABASE_URL!).pathname.endsWith('_test')) throw Error('DEDICATED_TEST_DATABASE_REQUIRED');
  h=await createHarness(); await h.reset();
  world=await bootstrapCatalogWorld(h,{availabilityMode:'quantity',commerceMode:'direct_contact',revenueMode:'subscription',shippingEnabled:false,paymentMethods:[],commissionBps:null});
  const vendor=await enableVendor(h,world.adminCookie,'ui04','ui04-fixture',world.cityId);
  sellerCookie=vendor.cookie;
  const png=await fs.readFile('tests/support/browser-pixel.png');
  const roots=[world.categoryId];
  for(let i=1;i<6;i++) roots.push((await call('POST','/api/admin/categories',{name:`تصنيف ${i}`,slug:`ui04-root-${i}`},201)).category.id);
  let parentId=world.categoryId;
  for(let depth=2;depth<=6;depth++) parentId=(await call('POST','/api/admin/categories',{name:`عمق ${depth}`,slug:`ui04-depth-${depth}`,parentId},201)).category.id;
  for(const id of roots) await upload(`/api/admin/categories/${id}/image`,png);
  colorId=(await call('POST','/api/admin/attributes',{name:'اللون',slug:'color',valueType:'select',options:['أحمر','أزرق'],displayType:'color',useInVariants:true,useInFilters:true,categoryIds:[world.categoryId],optionMetadata:{'أحمر':{colorHex:'#D12B32'},'أزرق':{colorHex:'#2255AA'}}},201)).attribute.id;
  attributeId=(await call('POST','/api/admin/attributes',{name:'الخامة',slug:'finish',valueType:'select',options:['مطفي','لامع','غير مستخدم'],displayType:'image',useInVariants:true,useInFilters:true,categoryIds:[world.categoryId]},201)).attribute.id;
  imagePath=(await upload(`/api/admin/attributes/${attributeId}/option-image?value=${encodeURIComponent('مطفي')}`,png)).imagePath;
  const unit=(await call('POST','/api/admin/units',{name:'متر مربع',slug:'ui04-square-metre',symbol:'م²'},201)).unit.id;
  const product=await call('POST','/api/admin/products',{storeId:vendor.storeId,title:'منتج متغير UI04',slug:'ui04-variable',description:'وصف المنتج للاختبار المنفصل',categoryId:world.categoryId,unitId:unit,productType:'variable',showPrice:true,editorialStatus:'published',availabilityState:'available',attributeValues:[],variants:[
    {sku:'UI04-RS',color:'أحمر',size:'S',priceMinor:29,stockOnHand:5,attributeValues:[{attributeId,value:'مطفي'}]},
    {sku:'UI04-RM-OUT',color:'أحمر',size:'M',priceMinor:1999,stockOnHand:0,attributeValues:[{attributeId,value:'لامع'}]},
    {sku:'UI04-BL',color:'أزرق',size:'L',priceMinor:2500,stockOnHand:5,attributeValues:[{attributeId,value:'مطفي'}]},
    {sku:'UI04-BM',color:'أزرق',size:'M',priceMinor:3000,stockOnHand:5,attributeValues:[{attributeId,value:'لامع'}]},
  ]},201);
  productId=product.product.id; variants=product.variants;
  for(const variant of variants) await upload(`/api/admin/products/${productId}/images?variantId=${variant.id}`,png,201);
  await call('POST','/api/admin/products',{storeId:vendor.storeId,title:'منتج بسيط بسعر مخفي',slug:'ui04-hidden',categoryId:world.categoryId,productType:'simple',showPrice:false,editorialStatus:'published',variants:[{sku:'UI04-HIDDEN',priceMinor:234567,stockOnHand:5}]},201);
  const mediaPath=(await upload('/api/admin/storefront-customization/media',png)).imagePath;
  fixtureDocument=structuredClone(DEFAULT_CUSTOMIZATION);
  fixtureDocument.brandIdentity.headerAppearance='glass'; fixtureDocument.brandIdentity.headerPosition='fixed';
  fixtureDocument.sections=[
    sectionSchema.parse({id:crypto.randomUUID(),type:'hero',enabled:true,title:'اختبار UI04',body:'بيانات اختبار منفصلة',actionLabel:'تصفح',actionPath:'/products',image:mediaPath,mediaItems:[{type:'image',path:mediaPath,alt:'صورة الاختبار'}],heroMode:'background',fullScreen:true,width:'full'}),
    sectionSchema.parse({id:crypto.randomUUID(),type:'announcement-ticker',enabled:true,title:'إعلان',body:'إعلان اختبار الحركة المستمرة',speedSeconds:'8',pauseOnHover:true,width:'full'}),
    sectionSchema.parse({id:crypto.randomUUID(),type:'category-carousel',enabled:true,title:'تصنيفات UI04',categoryIds:roots.slice(0,2),itemsPerView:'6',gap:'20',intervalSeconds:3,autoplay:true,width:'custom',customWidth:900}),
    sectionSchema.parse({id:crypto.randomUUID(),type:'banner-carousel',enabled:true,title:'عروض UI04',width:'custom',customWidth:900,itemsPerView:'1',gap:'16',intervalSeconds:3,autoplay:true,slides:[0,1,2].map(i=>({id:crypto.randomUUID(),enabled:true,image:mediaPath,title:`عرض ${i+1}`,body:'اختبار البنر',actionLabel:'تصفح',actionPath:'/products'}))}),
  ]; await publish(); await h.restart();
  const api=await h.app.listen({host:'127.0.0.1',port:0});
  vite=await createServer({configFile:false,root:path.resolve('web'),plugins:[react()],cacheDir:path.resolve('node_modules/.vite-ui04-tests'),server:{host:'127.0.0.1',port:0,proxy:{'/api':{target:api,changeOrigin:true,configure:(proxy:any)=>proxy.on('proxyReq',(request:any)=>request.setHeader('origin',new URL(api).origin))},'/uploads':{target:api,changeOrigin:true}}},logLevel:'error'});
  await vite.listen(); base=`http://127.0.0.1:${(vite.httpServer!.address() as {port:number}).port}`;
  browser=await chromium.launch({headless:true}); await fs.mkdir(evidence,{recursive:true});
},120000);
afterAll(async()=>{await browser?.close();await vite?.close();await h?.close()});

describe('UI04 actual API integration in an isolated fixture database',()=>{
  it('blocks silent removal/rename and deletion of variant-only and legacy color uses; persists safe ordering, HEX, mappings and image',async()=>{
    for(const options of [['لامع','غير مستخدم'],['تم تغيير الاسم','لامع','غير مستخدم']]){
      const res=await call('PATCH',`/api/admin/attributes/${attributeId}`,{options},409);expect(res.error.code).toBe('ATTRIBUTE_OPTION_IN_USE');
    }
    expect((await call('DELETE',`/api/admin/attributes/${attributeId}`,undefined,409)).error.code).toBe('ATTRIBUTE_IN_USE');
    expect((await call('PATCH',`/api/admin/attributes/${attributeId}`,{slug:'changed'},409)).error.code).toBe('ATTRIBUTE_IN_USE');
    expect((await call('PATCH',`/api/admin/attributes/${colorId}`,{options:['أزرق']},409)).error.code).toBe('ATTRIBUTE_OPTION_IN_USE');
    expect((await call('DELETE',`/api/admin/attributes/${colorId}`,undefined,409)).error.code).toBe('ATTRIBUTE_IN_USE');
    const normalizedImage = '/'+imagePath.replace(/^\/+/, '');
    await call('PATCH',`/api/admin/attributes/${attributeId}`,{options:['لامع','مطفي'],optionMetadata:{'مطفي':{imagePath:normalizedImage,colorHex:'#AABBCC'}},categoryIds:[world.categoryId]});
    // A real application restart, not a mocked response; the same pool state is reopened.
    const port=(h.app.server.address() as {port:number}).port; await h.restart();await h.app.listen({host:'127.0.0.1',port});
    const result=await call('GET','/api/admin/attributes'); const attr=result.attributes.find((a:any)=>a.id===attributeId);
    expect(attr.options).toEqual(['لامع','مطفي']);expect(attr.categoryIds).toEqual([world.categoryId]);expect(attr.optionMetadata['مطفي']).toEqual({imagePath:normalizedImage,colorHex:'#AABBCC'});
    expect((await h.app.inject({method:'GET',url:'/'+imagePath})).statusCode).toBe(200);
    const config=await call('GET','/api/storefront/customization');expect(config.customization.sections).toEqual(fixtureDocument.sections);
  });
  it('creates, types, reorders, colors, maps and uploads attribute options through the real admin editor',async()=>{
    const page=await pageAt(1440,'reduce',true);
    try{
      await page.goto(base+'/admin/attributes',{waitUntil:'networkidle'});
      const form=page.locator('.admin-resource-form');
      await form.getByLabel('الاسم',{exact:true}).fill('سمة محرر UI04');await form.getByLabel('المعرّف اللاتيني',{exact:false}).fill('ui04-editor');
      await form.getByPlaceholder('اسم القيمة الجديدة (مثال: زمردي، مقاس 60، صوف)').fill('قيمة أولى');
      await form.getByLabel('لون العينة الجديدة').evaluate((el: HTMLInputElement)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(el,'#123456');el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))});
      await form.getByRole('button',{name:'+ إضافة قيمة',exact:true}).click();
      await form.getByPlaceholder('اسم القيمة الجديدة (مثال: زمردي، مقاس 60، صوف)').fill('قيمة ثانية');await form.getByRole('button',{name:'+ إضافة قيمة',exact:true}).click();
      await form.getByRole('button',{name:'تحريك قيمة ثانية لأعلى',exact:true}).click();
      await form.getByRole('checkbox',{name:'إلكترونيات',exact:true}).check();
      await form.getByRole('button',{name:'إضافة سمة',exact:true}).click();await expect(page.locator('.success')).toBeVisible();
      const rows=(await call('GET','/api/admin/attributes')).attributes;const saved=rows.find((a:any)=>a.slug==='ui04-editor');
      expect(saved.options).toEqual(['قيمة ثانية','قيمة أولى']);expect(saved.optionMetadata['قيمة أولى'].colorHex).toBe('#123456');expect(saved.categoryIds).toContain(world.categoryId);
      const row=page.locator('tr').filter({has:page.getByText('سمة محرر UI04',{exact:true})});await row.getByRole('button',{name:'تعديل وإدارة القيم'}).click();
      const value=form.getByLabel('اسم القيمة 1',{exact:true});await value.fill('');await value.pressSequentially('قيمة معدلة');await expect(value).toBeFocused();await expect(value).toHaveValue('قيمة معدلة');
      await form.getByLabel('طريقة العرض').selectOption('image');
      const savedType=page.waitForResponse(r=>r.url().endsWith(`/api/admin/attributes/${saved.id}`)&&r.request().method()==='PATCH');
      await form.getByRole('button',{name:'حفظ التعديلات'}).click();expect((await savedType).status()).toBe(200);
      await expect(page.locator('.success')).toContainText('تم حفظ');
      await expect(row).toContainText('عينات صور وخامات');
      await row.getByRole('button',{name:'تعديل وإدارة القيم'}).click();
      await expect(form.getByLabel('طريقة العرض')).toHaveValue('image');
      await form.locator('input[type="file"]').first().setInputFiles('tests/support/browser-pixel.png');await expect(page.locator('.success')).toContainText('تم رفع الصورة');
      const savedImage=page.waitForResponse(r=>r.url().endsWith(`/api/admin/attributes/${saved.id}`)&&r.request().method()==='PATCH');
      await form.getByRole('button',{name:'حفظ التعديلات'}).click();expect((await savedImage).status()).toBe(200);
      await expect(page.locator('.success')).toContainText('تم حفظ');
      await page.reload({waitUntil:'networkidle'});await expect(row.locator('img')).toHaveCount(1);
      await capture(page,'admin-attributes-1440');await page.setViewportSize({width:360,height:900});await capture(page,'admin-attributes-360');
      expect((await form.locator('input[type="checkbox"]').first().boundingBox())!.width).toBe(18);
    }finally{await page.context().close()}
  },60000);
  for(const width of widths) it(`supports PDP, gallery, six category levels, filters and layout at ${width}px`,async()=>{
    const page=await pageAt(width);
    try{
      // Product state below establishes readiness; external font traffic must not block navigation.
      await page.goto(base+'/products/ui04-variable',{waitUntil:'domcontentloaded'});
      await expect(page.locator('.pdp-sku-code')).toHaveText('SKU: UI04-RS');
      await expect(page.getByRole('group',{name:'المقاس',exact:true}).getByRole('button',{name:'M',exact:true})).toBeDisabled();
      const oldImage=await page.locator('.pdp-stage-media').getAttribute('src');
      await page.getByRole('group',{name:'اللون',exact:true}).getByRole('button',{name:'أزرق',exact:true}).click();
      await expect(page.locator('.pdp-sku-code')).toHaveText('SKU: UI04-BL');
      await expect(page.locator('.pdp-stage-media')).not.toHaveAttribute('src', oldImage!);
      const linkedImages=(await h.app.inject({method:'GET',url:'/api/products/ui04-variable'})).json().images;
      const blueImage=linkedImages.find((image:{variantId:string})=>image.variantId===variants.find(v=>v.sku==='UI04-BL')!.id);
      await expect(page.locator('.pdp-stage-media')).toHaveAttribute('src', '/'+blueImage.path.replace(/^\/+/, ''));
      const imageBounds=(await page.locator('.pdp-stage-media').boundingBox())!;
      const stageBounds=(await page.locator('.pdp-stage').boundingBox())!;
      expect(imageBounds.height).toBeLessThanOrEqual(stageBounds.height);expect(imageBounds.width).toBeLessThanOrEqual(stageBounds.width);
      await page.getByRole('group',{name:'المقاس',exact:true}).getByRole('button',{name:'M',exact:true}).click();
      await expect(page.locator('.pdp-sku-code')).toHaveText('SKU: UI04-BM');
      const icon=await page.locator('.pdp-primary-cta .inquiry-wa-icon').boundingBox(); expect(icon?.width).toBe(19);expect(icon?.height).toBe(19);
      await page.locator('.pdp-stage-trigger').click();await expect(page.locator('.pdp-lightbox')).toBeVisible();
      await page.keyboard.press('Tab'); expect(await page.locator('.pdp-lightbox').evaluate(el=>el.contains(document.activeElement))).toBe(true);
      await page.keyboard.press('Escape');await expect(page.locator('.pdp-lightbox')).not.toBeVisible();await expect(page.locator('.pdp-stage-trigger')).toBeFocused();
      await capture(page,`pdp-${width}`);
      await page.locator('.pdp-primary-cta').click();await expect(page.locator('.inquiry-dialog')).toBeVisible();await page.getByRole('button',{name:'إغلاق نافذة الاستفسار'}).click();
      await page.goto(base+'/products/ui04-hidden',{waitUntil:'networkidle'});await expect(page.locator('.pdp-price-request')).toHaveText('السعر عند الاستفسار');
      expect(await page.locator('.pdp-price-bar').innerText()).not.toContain('2,345');
      await page.goto(base+'/',{waitUntil:'networkidle'});
      const ticker=await page.locator('.site-top-ticker-slot').boundingBox();
      const header=await page.locator('.site-header').boundingBox();
      const hero=await page.locator('.custom-home-hero').boundingBox();
      const categories=await page.locator('.hero-floating-categories').boundingBox();
      const filters=await page.locator('.home-immediate-filters').boundingBox();
      expect(ticker!.y).toBe(0);expect(header!.y).toBeCloseTo(ticker!.height,0);
      expect(hero!.y).toBeCloseTo(ticker!.height,0);expect(hero!.height+ticker!.height).toBeCloseTo(900,0);
      // R12 moves the same carousel into the hero; filters still follow the full hero.
      expect(categories!.y).toBeGreaterThanOrEqual(hero!.y);
      expect(categories!.y+categories!.height).toBeLessThanOrEqual(hero!.y+hero!.height);
      expect(filters!.y).toBeGreaterThanOrEqual(hero!.y+hero!.height);
      await expect(page.locator('.home-immediate-categories')).toHaveCount(0);
      expect(await page.locator('.is-lead-hero-cluster').evaluate(el=>el.nextElementSibling?.classList.contains('home-immediate-filters'))).toBe(true);
      await expect(page.locator('.custom-announcement-ticker')).toHaveCount(1);
      await expect(page.locator('.ticker-sep').first()).toBeVisible();
      if(width<=768){
        // R09 replaces the stacked toolbar with an RTL drawer; hidden grid tracks have no visual meaning.
        await expect(page.locator('.unified-filters-form')).toBeHidden();
        await expect(page.getByRole('button',{name:/^فتح فلاتر البحث/})).toBeVisible();
      }else{
        const toolbar=page.locator('.unified-filters-form .discovery-toolbar');
        await expect(toolbar).toBeVisible();
        const filterColumns=await toolbar.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
        expect(filterColumns).toBe(width<=1023?3:width<=1240?5:6);
        await expect(toolbar).toHaveCSS('border-top-width','0px');
        await expect(toolbar).toHaveCSS('box-shadow','none');
      }
      await capture(page,`home-${width}`);
      if(width<1024) await page.getByRole('button',{name:/فتح القائمة/}).click(); else await page.locator('.site-navigation-inline .category-menu > summary').click();
      const menu=width<1024?page.locator('.mobile-dropdown-drawer'):page.getByRole('region',{name:'قائمة التصنيفات البصرية'});
      await expect(menu).toBeVisible();
      const root = menu.locator(width<1024?'.mega-mobile-root-tab':'.mega-root-btn').filter({hasText:'إلكترونيات'});
      if(width<1024) await root.tap(); else {await root.focus();await page.keyboard.press('Enter');}
      await expect(menu.getByRole('link',{name:'عمق 6',exact:true})).toBeVisible();
      if(width<1024) expect((await menu.getByRole('link',{name:'عمق 6',exact:true}).boundingBox())!.width).toBeGreaterThanOrEqual(70);
      await capture(page,`mega-${width}`);
      await menu.getByRole('link',{name:'عمق 6',exact:true}).click();await expect(page).toHaveURL(/category=ui04-depth-6/);
      await openCatalogFilters(page);
      await capture(page,`filters-${width}`);
      expect(errors).toEqual([]);
    }finally{await page.context().close()}
  },60000);
  it('uses exact minor units on live filter requests and records the selected inquiry before external navigation',async()=>{
    const page=await pageAt(1440);
    try{
      const requests:string[]=[];page.on('request',r=>{if(r.url().includes('/api/products?'))requests.push(r.url())});
      await page.goto(base+'/products?min=0.29&max=25.00',{waitUntil:'networkidle'});
      expect(requests.some(url=>new URL(url).searchParams.get('priceMin')==='29'&&new URL(url).searchParams.get('priceMax')==='2500')).toBe(true);
      await page.goto(base+'/products/ui04-variable',{waitUntil:'networkidle'});await page.locator('.pdp-primary-cta').click();
      const logged=page.waitForResponse(r=>r.url().includes('/api/inquiries/started')&&r.request().method()==='POST');
      await page.locator('.inquiry-actions a').click();const recorded=await logged;expect(recorded.status()).toBe(201);
      expect(recorded.request().postDataJSON()).toMatchObject({productId,variantId:variants[0]!.id,channelType:'whatsapp'});
      const sellerEvents=await h.app.inject({method:'GET',url:'/api/vendor/inquiries',headers:{cookie:sellerCookie}});expect(sellerEvents.statusCode).toBe(200);expect(sellerEvents.json().inquiries).toHaveLength(1);

    }finally{await page.context().close()}
  });
  it('covers a complete continuous category wrap, banner last-to-first cycle, pause/resume, drag and reduced motion',async()=>{
    const page=await pageAt(390,'no-preference');
    try{
      await page.goto(base+'/',{waitUntil:'networkidle'});
      const ticker=page.locator('.custom-announcement-ticker'),tickerTrack=page.locator('.custom-announcement-ticker-track');
      // UI-05 puts the ticker under Chromium's initial (0,0) pointer; leave it before testing autoplay.
      await page.mouse.move(1,200);await expect(tickerTrack).toHaveCSS('animation-play-state','running');
      const tickerStart=await tickerTrack.evaluate(el=>getComputedStyle(el).transform);await page.waitForTimeout(250);expect(await tickerTrack.evaluate(el=>getComputedStyle(el).transform)).not.toBe(tickerStart);
      await ticker.hover();expect(await tickerTrack.evaluate(el=>getComputedStyle(el).animationPlayState)).toBe('paused');
      const track=page.locator('.cinematic-cat-track');await page.locator('.cinematic-cat-viewport').scrollIntoViewIfNeeded();
      // Categories now float inside the visible hero; (0,0) can still hover the ticker.
      await page.mouse.move(1,200);const y=await page.evaluate(()=>scrollY);
      expect(await tickerTrack.evaluate(el=>getComputedStyle(el).animationPlayState)).toBe('running');
      const cycle=await track.evaluate(async(el)=>{
        const x=()=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m41;
        const viewport=el.parentElement!.getBoundingClientRect();let previous=x(),wraps=0,gaps=0,samples=0,maxStep=0,tickerWraps=0;
        const ticker=document.querySelector('.custom-announcement-ticker-track')!;
        let previousTicker=new DOMMatrixReadOnly(getComputedStyle(ticker).transform).m41;
        const began=performance.now();
        while(performance.now()-began<18000){await new Promise(requestAnimationFrame);const next=x();if(next<previous-100)wraps++;else maxStep=Math.max(maxStep,Math.abs(next-previous));previous=next;
          const currentTicker=new DOMMatrixReadOnly(getComputedStyle(ticker).transform).m41;if(currentTicker<previousTicker-100)tickerWraps++;previousTicker=currentTicker;
          const rects=[...el.children].map(child=>child.getBoundingClientRect());if(Math.min(...rects.map(r=>r.left))>viewport.left+21||Math.max(...rects.map(r=>r.right))<viewport.right-21)gaps++;samples++;
        }return {wraps,gaps,samples,maxStep,tickerWraps};
      });
      await fs.writeFile(path.join(evidence,'motion-cycle.json'),JSON.stringify(cycle,null,2));
      expect(cycle.wraps).toBeGreaterThan(0);expect(cycle.tickerWraps).toBeGreaterThan(0);expect(cycle.maxStep).toBeLessThan(15);expect(cycle.gaps).toBe(0);expect(await page.evaluate(()=>scrollY)).toBe(y);
      const matrix=()=>track.evaluate(el=>getComputedStyle(el).transform);
      await page.locator('.cinematic-cat-viewport').hover();const paused=await matrix();await page.waitForTimeout(350);expect(await matrix()).toBe(paused);
      await page.mouse.move(0,0);await page.waitForTimeout(350);expect(await matrix()).not.toBe(paused);
      const box=(await page.locator('.cinematic-cat-viewport').boundingBox())!;await page.mouse.move(box.x+150,box.y+40);await page.mouse.down();await page.mouse.move(box.x+220,box.y+40,{steps:6});await page.mouse.up();
      const afterDrag=await matrix();await page.locator('.cinematic-cat-arrow').last().click();expect(await matrix()).not.toBe(afterDrag);expect(await page.evaluate(()=>scrollY)).toBe(y);
      const promo=page.locator('.cinematic-promo-slider');await promo.scrollIntoViewIfNeeded();await page.mouse.move(0,0);
      const promoCycle=await promo.evaluate(async el=>{const seen:number[]=[];const started=performance.now();while(performance.now()-started<10500){const i=Number((el as HTMLElement).style.getPropertyValue('--promo-offset-index'));if(seen.at(-1)!==i)seen.push(i);await new Promise(r=>setTimeout(r,100))}return seen});
      expect(promoCycle.some((n,i)=>n===0&&promoCycle[i-1]===2)).toBe(true);
      await promo.locator('.cinematic-promo-nav.is-next').click();await expect(promo.locator('.cinematic-promo-slide[inert]')).toHaveCount(2);
      await page.emulateMedia({reducedMotion:'reduce'});await expect(track).toHaveClass(/is-reduced-motion/);await expect(track).toHaveCSS('transform','none');
      await page.waitForTimeout(250);await expect(track).toHaveCSS('transform','none');
      await page.goto(base+'/stores',{waitUntil:'networkidle'});expect(errors).toEqual([]);
    }finally{await page.context().close()}
  },60000);
  it('supports touch pointer swipes on both cinematic carousels in RTL without moving the page',async()=>{
    const page=await pageAt(390,'no-preference');
    try {
      await page.goto(base+'/',{waitUntil:'networkidle'});
      const session=await page.context().newCDPSession(page);
      const swipe=async(x:number,y:number)=>{
        await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
        for(let step=1;step<=6;step++) await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+step*12,y}]});
        await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      };
      const viewport=page.locator('.cinematic-cat-viewport'),track=page.locator('.cinematic-cat-track');
      await viewport.scrollIntoViewIfNeeded();await viewport.hover();
      const box=(await viewport.boundingBox())!,y=await page.evaluate(()=>scrollY);
      const offset=()=>track.evaluate(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);
      const before=await offset();await swipe(box.x+100,box.y+35);expect(Math.abs(await offset()-before)).toBeGreaterThan(40);expect(await page.evaluate(()=>scrollY)).toBe(y);
      await expect(page).toHaveURL(base+'/');
      const promo=page.locator('.cinematic-promo-slider');await promo.scrollIntoViewIfNeeded();await promo.hover();
      const promoBox=(await promo.boundingBox())!,promoY=await page.evaluate(()=>scrollY);
      const active=()=>promo.evaluate(el=>Number((el as HTMLElement).style.getPropertyValue('--promo-offset-index')));
      const first=await active();await swipe(promoBox.x+100,promoBox.y+80);await expect.poll(active).toBe((first+1)%3);expect(await page.evaluate(()=>scrollY)).toBe(promoY);
      await session.detach();expect(errors).toEqual([]);
    } finally {await page.context().close()}
  });
  it('applies saved width, density, gap, hero heights, ticker speed and autoplay switches without overriding published real data',async()=>{
    const category=fixtureDocument.sections.find(s=>s.type==='category-carousel')!;
    const banner=fixtureDocument.sections.find(s=>s.type==='banner-carousel')!;
    const ticker=fixtureDocument.sections.find(s=>s.type==='announcement-ticker')!;
    const hero=fixtureDocument.sections.find(s=>s.type==='hero')!;
    if(category.type!=='category-carousel'||banner.type!=='banner-carousel'||ticker.type!=='announcement-ticker'||hero.type!=='hero')throw Error('FIXTURE');
    category.itemsPerView='2';category.gap='8';category.autoplay=false;category.customWidth=800;category.intervalSeconds=6;
    banner.itemsPerView='2';banner.gap='24';banner.autoplay=false;banner.customWidth=800;banner.intervalSeconds=6;
    ticker.speedSeconds='30';ticker.pauseOnHover=false;hero.fullScreen=false;hero.heightDesktop=620;hero.heightTablet=480;hero.heightMobile=380;
    await publish();const page=await pageAt(1440,'no-preference');
    try{
      await page.goto(base+'/',{waitUntil:'networkidle'});
      const config=await call('GET','/api/storefront/customization');expect(config.customization.sections).toEqual(fixtureDocument.sections);
      const track=page.locator('.cinematic-cat-track');expect(await track.locator('.cinematic-cat-item').count()).toBe(2);
      const viewport=page.locator('.cinematic-cat-viewport');const viewportWidth=(await viewport.boundingBox())!.width;expect(viewportWidth).toBeLessThanOrEqual(800);expect((await track.locator('.cinematic-cat-item').first().boundingBox())!.width).toBeCloseTo((viewportWidth-8)/2,0);
      expect(await track.evaluate(el=>getComputedStyle(el).gap)).toBe('8px');
      const start=await track.evaluate(el=>getComputedStyle(el).transform);await page.waitForTimeout(400);expect(await track.evaluate(el=>getComputedStyle(el).transform)).toBe(start);
      const promo=page.locator('.cinematic-promo-slider');expect(await promo.evaluate(el=>(el as HTMLElement).style.getPropertyValue('--promo-per-view'))).toBe('2');expect(await promo.evaluate(el=>(el as HTMLElement).style.getPropertyValue('--promo-gap'))).toBe('24px');
      const promoStart=await promo.evaluate(el=>(el as HTMLElement).style.getPropertyValue('--promo-offset-index'));await page.waitForTimeout(3100);expect(await promo.evaluate(el=>(el as HTMLElement).style.getPropertyValue('--promo-offset-index'))).toBe(promoStart);
      const tickerTrack=page.locator('.custom-announcement-ticker-track');expect(await tickerTrack.evaluate(el=>getComputedStyle(el).animationDuration)).toBe('30s');await page.locator('.custom-announcement-ticker').hover();expect(await tickerTrack.evaluate(el=>getComputedStyle(el).animationPlayState)).toBe('running');
      for(const [width,height]of [[1440,620],[768,480],[390,380]]){
        await page.setViewportSize({width:width!,height:900});
        const heroElement=page.locator('.custom-home-hero');
        await expect(heroElement).not.toHaveClass(/is-fullscreen/);
        // Height is the existing minimum; R12's added content must remain inside it without clipping.
        await expect(heroElement).toHaveCSS('min-height',`${height}px`);
        const bounds=(await heroElement.boundingBox())!;
        expect(bounds.height).toBeGreaterThanOrEqual(height!);
        const copy=(await heroElement.locator('.custom-home-copy').boundingBox())!;
        const categories=(await heroElement.locator('.hero-floating-categories').boundingBox())!;
        expect(copy.y+copy.height).toBeLessThanOrEqual(categories.y);
        expect(categories.y+categories.height).toBeLessThanOrEqual(bounds.y+bounds.height);
      }
      expect(errors).toEqual([]);
    }finally{await page.context().close()}
  },60000);
});
