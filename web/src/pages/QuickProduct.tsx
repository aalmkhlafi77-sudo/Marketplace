import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { User } from '../App';
import { api, RequestError } from '../api';
import { majorStringToMinorInt } from '../lib/catalog';
import { flattenCategoryTree } from '../lib/category-tree';
import type { EditorOptions, ProductDetail, VendorProduct } from '../lib/vendor-product-model';
import { newQuickDraft, quickDraftStorage, type QuickDraft } from '../lib/quick-product-draft';
import { useVendorUnsaved } from '../lib/use-vendor-unsaved';

const steps = [
  ['اسم المنتج', 'اكتب اسماً واضحاً يسهل على المشتري التعرف عليه. الخطوة التالية: اختيار التصنيف.'],
  ['التصنيف', 'اختر التصنيف المناسب، أو التصنيف الفرعي إن وُجد. الخطوة التالية: إدخال السعر.'],
  ['السعر', 'اكتب السعر بالعملة الموضحة. أدخل الكمية إذا طلبها النظام. الخطوة التالية: الوصف المختصر.'],
  ['وصف مختصر', 'اذكر أهم ما يميز المنتج بلغة بسيطة. الخطوة التالية: اختيار الصورة الرئيسية.'],
  ['الصورة الرئيسية', 'اختر صورة واضحة من المعرض أو التقطها بالكاميرا إذا كان جهازك يدعم ذلك. الخطوة التالية: صور إضافية اختيارية.'],
  ['صور إضافية', 'يمكنك إضافة صور من زوايا مختلفة، أو تخطي هذه الخطوة. الخطوة التالية: مراجعة المنتج وحفظه.'],
  ['مراجعة وحفظ', 'راجع الاسم والسعر والصور. سيُحفظ المنتج كمسودة في قائمة منتجاتك، ويمكنك إرساله للمراجعة من المحرر الكامل.'],
] as const;

function Preview({ file, label }: { file: File; label: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => { const next = URL.createObjectURL(file); setUrl(next); return () => URL.revokeObjectURL(next); }, [file]);
  return <img src={url || undefined} alt={label} />;
}

export default function QuickProduct({ user }: { user: User }) {
  const [data, setData] = useState<QuickDraft>(newQuickDraft), [options, setOptions] = useState<EditorOptions | null>(null);
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [progress, setProgress] = useState(0);
  const [saved, setSaved] = useState<VendorProduct | null>(null);
  const flight = useRef(false), heading = useRef<HTMLHeadingElement>(null);
  const guard = useVendorUnsaved(dirty, busy);
  useEffect(() => {
    let alive = true;
    Promise.all([api<EditorOptions>('GET', '/api/vendor/product-editor-options'), quickDraftStorage(user.id, 'read')])
      .then(([metadata, draft]) => { if (!alive) return; setOptions(metadata); if (draft) { setData(draft); setNotice('تم استكمال مسودتك المحفوظة على هذا الجهاز، بما فيها الصور.'); } setReady(true); })
      .catch(cause => { if (alive) setError(cause.message); });
    return () => { alive = false; };
  }, [user.id]);
  useEffect(() => { if (ready) heading.current?.focus(); }, [data.step, ready]);
  function change(patch: Partial<QuickDraft>) { setData(current => ({ ...current, ...patch })); setDirty(true); setNotice(''); setError(''); }
  function invalid(step: number): string {
    if (!options) return 'تعذر تحميل خيارات المنتج.';
    if (step === 0 && data.title.trim().length < 2) return 'اكتب اسم المنتج من حرفين على الأقل.';
    if (step === 1 && !options.categories.some(item => item.id === data.categoryId)) return 'اختر تصنيفاً من القائمة.';
    if (step === 2) {
      const minor = majorStringToMinorInt(data.price, options.currency);
      if (!data.price.trim() || minor === null || Number(minor) > 9_000_000_000) return 'أدخل سعراً صحيحاً ضمن الحد المسموح.';
      if (options.availabilityMode === 'quantity' && (!/^\d+$/.test(data.stock) || Number(data.stock) > 1_000_000_000)) return 'أدخل كمية صحيحة غير سالبة.';
    }
    if (step === 3 && !data.description.trim()) return 'اكتب وصفاً مختصراً للمنتج.';
    if (step === 4 && !data.main) return 'اختر الصورة الرئيسية للمنتج.';
    return '';
  }
  function next() { const message = invalid(data.step); if (message) { setError(message); return; } change({ step: data.step + 1 }); }
  function choose(files: FileList | null, main: boolean, index?: number) {
    if (!files?.length || !options) return;
    const selected = Array.from(files);
    if (selected.some(file => !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > options.limits.imageBytes)) { setError('اختر صور PNG أو JPEG أو WebP ضمن حد الحجم الموضح.'); return; }
    const gallery = index !== undefined ? data.gallery.map((file, position) => position === index ? selected[0]! : file) : [...data.gallery, ...selected];
    if (!main && gallery.length + 1 > options.limits.images) { setError(`الحد الأقصى ${options.limits.images} صور مع الصورة الرئيسية.`); return; }
    change(main ? { main: selected[0]! } : { gallery });
  }
  async function saveDraft() {
    if (flight.current) return;
    flight.current = true; setBusy(true); setError('');
    try { await quickDraftStorage(user.id, 'write', data); setDirty(false); setNotice('حُفظت المسودة والصور على هذا الجهاز لحسابك. يمكنك العودة لاحقاً لاستكمالها.'); }
    catch (cause) { setError((cause as Error).message); }
    finally { flight.current = false; setBusy(false); }
  }
  async function save() {
    if (flight.current || !options) return;
    for (let index = 0; index < 5; index++) { const message = invalid(index); if (message) { setError(message); setData(current => ({ ...current, step: index })); return; } }
    flight.current = true; setBusy(true); setError(''); setNotice(''); setProgress(0);
    try {
      const pending = { ...data, attempted: true };
      await quickDraftStorage(user.id, 'write', pending);
      setData(pending); setDirty(false);
      const body = new FormData();
      body.append('product', JSON.stringify({ title: data.title.trim(), categoryId: data.categoryId, unitId: data.unitId || null,
        shortDescription: data.description.trim(), productType: 'simple',
        variants: [{ sku: `quick-${data.requestId}`, priceMinor: Number(majorStringToMinorInt(data.price, options.currency)), stockOnHand: options.availabilityMode === 'quantity' ? Number(data.stock) : null }] }));
      for (const file of [data.main!, ...data.gallery]) body.append('images', file);
      const result = await api<{ product: VendorProduct }>('POST', '/api/vendor/products', body, data.requestId, setProgress);
      const verified = await api<ProductDetail>('GET', `/api/vendor/products/${result.product.id}`);
      if (verified.images.length !== data.gallery.length + 1) throw new Error('تعذر تأكيد اكتمال صور المنتج؛ أعد المحاولة للتحقق من الحفظ.');
      setSaved(verified.product); setDirty(false); guard.current = { busy: false, dirty: false };
      try { await quickDraftStorage(user.id, 'delete'); } catch { setNotice('حُفظ المنتج، لكن تعذر مسح المسودة المحلية. إعادة المحاولة لن تنشئ نسخة أخرى.'); }
    } catch (cause) {
      setError((cause as Error).message);
      // An uncertain response must retry the same persisted request before edits are allowed.
      if (cause instanceof RequestError && cause.status >= 400 && cause.status < 500 && cause.code !== 'IDEMPOTENCY_KEY_REUSED') {
        const retry = { ...data, attempted: false };
        setData(retry); await quickDraftStorage(user.id, 'write', retry).catch(() => {});
      }
    } finally { flight.current = false; setBusy(false); }
  }
  if (!ready || !options) return <section className="quick-product site-container page-content"><h1>منتج سريع</h1>{error ? <p role="alert">{error}</p> : <p role="status">جارٍ تحميل خيارات المنتج والمسودة…</p>}<Link to="/seller/products">العودة للمنتجات</Link></section>;
  const allowed = ['approved', 'selling_enabled'].includes(options.storeStatus) && options.subscription?.canCreateProducts === true;
  if (saved) return <section className="quick-product site-container page-content"><div className="quick-card"><span className="eyebrow">اكتمل الحفظ</span><h1>حُفظ منتجك كمسودة</h1><p>{saved.title}</p><p>المنتج والصور محفوظة في متجرك. افتح المحرر لإرساله للمراجعة وفق إجراءات المتجر.</p>{notice && <p>{notice}</p>}<div className="btn-row"><Link className="button" to={`/seller/products/${saved.id}/edit`}>فتح المحرر الكامل</Link><Link to="/seller/products">قائمة منتجاتي</Link></div></div></section>;
  return <section className="quick-product site-container page-content" dir="rtl">
    <header><span className="eyebrow">خطوة بخطوة</span><h1>إضافة منتج سريع</h1><p>منتج بسيط، بخطوات واضحة. <Link to="/seller/products/new">للمنتجات المتغيرة: افتح النموذج الكامل</Link></p></header>
    {!allowed && <p className="error" role="alert">{options.subscription?.blockReason || 'هذه الميزة متاحة للبائع المعتمد صاحب صلاحية الإضافة.'} <Link to="/seller/subscription">حالة الاشتراك</Link></p>}
    <div className="quick-card"><p className="quick-step-count">الخطوة {data.step + 1} من 7</p><progress max="7" value={data.step + 1} aria-label="تقدم إضافة المنتج" />
      <h2 ref={heading} tabIndex={-1}>{steps[data.step]![0]}</h2><p className="quick-guidance" id="quick-guidance">{steps[data.step]![1]}</p>
      {error && <p role="alert" className="error">{error}</p>}{notice && <p role="status">{notice}</p>}
      {data.attempted && !busy && <p role="status">جارٍ التحقق من محاولة الحفظ السابقة. اضغط «إعادة محاولة الحفظ» بالبيانات نفسها لتجنب التكرار.</p>}
      <fieldset disabled={busy || !allowed || data.attempted} aria-describedby="quick-guidance"><legend className="sr-only">بيانات الخطوة الحالية</legend>
      {data.step === 0 && <label>اسم المنتج<input autoComplete="off" maxLength={160} value={data.title} onChange={event => change({ title: event.target.value })} /></label>}
      {data.step === 1 && <label>التصنيف<select aria-label="التصنيف" value={data.categoryId} onChange={event => change({ categoryId: event.target.value })}><option value="">اختر التصنيف</option>{flattenCategoryTree(options.categories).map(category => <option key={category.id} value={category.id}>{'— '.repeat(category.depth)}{category.name}</option>)}</select></label>}
      {data.step === 2 && <><label>السعر ({options.currency})<input aria-label="السعر" inputMode="decimal" dir="ltr" value={data.price} onChange={event => change({ price: event.target.value })} /></label>{options.availabilityMode === 'quantity' && <label>الكمية المتاحة<input type="number" min="0" max="1000000000" value={data.stock} onChange={event => change({ stock: event.target.value })} /></label>}{options.units.length > 0 && <details><summary>وحدة القياس (اختياري)</summary><label>وحدة القياس<select aria-label="وحدة القياس" value={data.unitId} onChange={event => change({ unitId: event.target.value })}><option value="">دون وحدة</option>{options.units.map(unit => <option value={unit.id} key={unit.id}>{unit.name}</option>)}</select></label></details>}</>}
      {data.step === 3 && <label>الوصف المختصر<textarea rows={5} maxLength={1000} value={data.description} onChange={event => change({ description: event.target.value })} /></label>}
      {data.step === 4 && <><div className="quick-photo-actions"><label>اختيار الصورة الرئيسية من المعرض<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => { choose(event.target.files, true); event.target.value = ''; }} /></label><label>التقاط صورة بالكاميرا<input type="file" accept="image/*" capture="environment" onChange={event => { choose(event.target.files, true); event.target.value = ''; }} /></label></div><small>PNG أو JPEG أو WebP؛ بحد أقصى {Math.floor(options.limits.imageBytes / 1024 / 1024)} ميجابايت للصورة. اختيار صورة أخرى يستبدل الحالية.</small>{data.main && <div className="quick-photo"><Preview file={data.main} label="معاينة الصورة الرئيسية" /><button type="button" onClick={() => change({ main: null })}>حذف الصورة الرئيسية</button></div>}</>}
      {data.step === 5 && <><label>صور إضافية (اختياري)<input multiple type="file" accept="image/png,image/jpeg,image/webp" onChange={event => { choose(event.target.files, false); event.target.value = ''; }} /></label><div className="quick-gallery">{data.gallery.map((file, index) => <div className="quick-photo" key={index}><Preview file={file} label={`الصورة الإضافية ${index + 1}`} /><label>استبدال الصورة {index + 1}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => { choose(event.target.files, false, index); event.target.value = ''; }} /></label><button type="button" onClick={() => change({ gallery: data.gallery.filter((_, position) => position !== index) })}>حذف الصورة {index + 1}</button></div>)}</div></>}
      {data.step === 6 && <><dl className="quick-review"><dt>اسم المنتج</dt><dd>{data.title}</dd><dt>التصنيف</dt><dd>{options.categories.find(category => category.id === data.categoryId)?.name}</dd><dt>السعر</dt><dd>{data.price} {options.currency}</dd><dt>الوصف</dt><dd>{data.description}</dd></dl><div className="quick-gallery">{[data.main, ...data.gallery].filter((file): file is File => Boolean(file)).map((file, index) => <div className="quick-photo" key={index}><Preview file={file} label={index === 0 ? 'الصورة الرئيسية' : `صورة ${index + 1}`} /></div>)}</div></>}
      </fieldset>
      {busy && <div role="status"><progress max="100" value={progress} aria-label="تقدم رفع الصور" /><p>{progress < 100 ? `جارٍ رفع الصور والبيانات… ${progress}%` : 'اكتمل الرفع؛ جارٍ تأكيد حفظ المنتج والصور…'}</p></div>}
      <div className="quick-actions"><button className="button button-outline" type="button" disabled={busy || data.attempted || data.step === 0} onClick={() => change({ step: data.step - 1 })}>السابق</button>{data.step < 6 && !data.attempted ? <button className="button" type="button" disabled={busy || !allowed} onClick={next}>{data.step === 5 && !data.gallery.length ? 'تخطي إلى المراجعة' : `التالي: ${steps[data.step + 1]![0]}`}</button> : <button className="button" type="button" disabled={busy || (!allowed && !data.attempted)} onClick={() => void save()}>{data.attempted ? 'إعادة محاولة الحفظ' : 'حفظ المنتج'}</button>}</div>
      <div className="quick-secondary"><button type="button" disabled={busy || data.attempted} onClick={() => void saveDraft()}>حفظ مسودة واستكمال لاحقاً</button><Link to="/seller/products">إلغاء والعودة</Link></div><small>المسودة المحلية مرتبطة بحسابك ومتصفحك على هذا الجهاز، ولا تنشئ منتجاً أو ترفع صوراً حتى الحفظ النهائي.</small>
    </div>
  </section>;
}
