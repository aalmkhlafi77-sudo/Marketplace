import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api';
import CityPicker from '../components/CityPicker';
import VendorAttributeChooser from '../components/VendorAttributeChooser';
import VendorCategoryTree from '../components/VendorCategoryTree';
import { majorStringToMinorInt, minorIntToMajorString } from '../lib/catalog';
import { useVendorUnsaved } from '../lib/use-vendor-unsaved';
import { categoryAncestors, combinationKey, isAttributeInScope, productListReturnTo, PRODUCT_STATUS_LABELS, AVAILABILITY_LABELS, variantCombinations, type AttributeSelections, type AttributeValue, type EditorOptions, type ProductDetail, type ProductImage, type VariantDraft, type VendorProduct } from '../lib/vendor-product-model';

type BasicForm = { title: string; slug: string; description: string; shortDescription: string; productType: 'simple' | 'variable'; categoryId: string; brandId: string; unitId: string; cityId: string; availabilityState: string; showPrice: boolean };
type EditorImage = { key: string; id?: string; path?: string; file?: File; preview?: string; variantKey: string; colorValue: string };
const initialForm = (): BasicForm => ({ title: '', slug: '', description: '', shortDescription: '', productType: 'simple', categoryId: '', brandId: '', unitId: '', cityId: '', availabilityState: 'available', showPrice: true });
const blankVariant = (): VariantDraft => ({ key: crypto.randomUUID(), sku: '', regularPrice: '', salePrice: '', color: null, size: null, stockOnHand: '0', stockReserved: null, attributeValues: [] });
const tabs = [['basic', 'المعلومات الأساسية'], ['pricing', 'الأسعار'], ['media', 'الصور والوسائط'], ['category', 'التصنيف'], ['attributes', 'السمات والمواصفات'], ['variants', 'المتغيرات']] as const;
type Tab = typeof tabs[number][0];
function fingerprint(form: BasicForm, variants: VariantDraft[], attributes: AttributeSelections, images: EditorImage[], removed: string[]) {
  return JSON.stringify({ form, variants, attributes, images: images.map(image => ({ key: image.key, id: image.id, path: image.path, variantKey: image.variantKey, colorValue: image.colorValue, file: image.file ? [image.file.name, image.file.size, image.file.lastModified] : null })), removed });
}
export default function SellerProductEditor({ onSaved }: { onSaved: () => void }) {
  const { id } = useParams(); const [params] = useSearchParams(); const navigate = useNavigate();
  const back = productListReturnTo(params.get('returnTo'));
  const [options, setOptions] = useState<EditorOptions | null>(null), [record, setRecord] = useState<VendorProduct | null>(null);
  const [form, setForm] = useState<BasicForm>(initialForm), [variants, setVariants] = useState<VariantDraft[]>(() => [blankVariant()]);
  const [attributes, setAttributes] = useState<AttributeSelections>({}), [images, setImages] = useState<EditorImage[]>([]), [removedImages, setRemovedImages] = useState<string[]>([]);
  const [baseline, setBaseline] = useState(''), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [progress, setProgress] = useState(''), [tab, setTab] = useState<Tab>('basic');
  const [excluded, setExcluded] = useState<Set<string>>(new Set()), [uploadStates, setUploadStates] = useState<Record<string, string>>({});
  const inFlight = useRef(false), persistedId = useRef<string | null>(id ?? null), completedUploads = useRef(new Map<string, ProductImage>()), objectUrls = useRef(new Set<string>());
  const guard = useVendorUnsaved(!loading && Boolean(baseline) && fingerprint(form, variants, attributes, images, removedImages) !== baseline, busy);
  function releasePreviews() { for (const url of objectUrls.current) URL.revokeObjectURL(url); objectUrls.current.clear(); }
  function applyDetail(detail: ProductDetail, metadata: EditorOptions) {
    const product = detail.product;
    const nextForm: BasicForm = { title: product.title, slug: product.slug, description: product.description, shortDescription: product.shortDescription, productType: product.productType, categoryId: product.categoryId ?? '', brandId: product.brandId ?? '', unitId: product.unitId ?? '', cityId: product.cityId ?? '', availabilityState: product.availabilityState, showPrice: product.showPrice };
    const nextVariants = detail.variants.map(variant => ({ key: variant.id, id: variant.id, sku: variant.sku, regularPrice: minorIntToMajorString(String(variant.compareAtPriceMinor ?? variant.priceMinor), metadata.currency), salePrice: variant.compareAtPriceMinor !== null ? minorIntToMajorString(String(variant.priceMinor), metadata.currency) : '', color: variant.color, size: variant.size, stockOnHand: String(variant.stockOnHand ?? 0), stockReserved: variant.stockReserved, attributeValues: variant.attributeValues }));
    const nextAttributes: AttributeSelections = {};
    for (const attribute of metadata.attributes) {
      const setting = product.attributeSettings?.find(item => item.attributeId === attribute.id);
      const values = [...new Set(detail.attributeValues.filter(item => item.attributeId === attribute.id).map(item => item.value))];
      // Legacy color/size dimensions retain their values and identities.
      if (!values.length && attribute.useInVariants && ['color', 'size'].includes(attribute.slug)) for (const variant of detail.variants) {
        const value = attribute.slug === 'color' ? variant.color : variant.size;
        if (value && (!attribute.options.length || attribute.options.includes(value)) && !values.includes(value)) values.push(value);
      }
      if (values.length || setting) nextAttributes[attribute.id] = { enabled: values.length > 0, values, showOnProduct: attribute.showOnProduct && (setting?.showOnProduct ?? true), useInVariants: attribute.useInVariants && (setting?.useInVariants ?? detail.variants.some(variant => variant.attributeValues.some(item => item.attributeId === attribute.id))) };
    }
    const nextImages = detail.images.map(image => ({ key: image.id, id: image.id, path: image.path, variantKey: image.variantId ?? '', colorValue: image.colorValue ?? '' }));
    releasePreviews(); completedUploads.current.clear(); persistedId.current = product.id;
    setRecord(product); setForm(nextForm); setVariants(nextVariants); setAttributes(nextAttributes); setImages(nextImages); setRemovedImages([]); setUploadStates({});
    setBaseline(fingerprint(nextForm, nextVariants, nextAttributes, nextImages, [])); guard.current = { dirty: false, busy: false };
  }
  useEffect(() => {
    let alive = true; setLoading(true); setError(''); persistedId.current = id ?? null;
    Promise.all([api<EditorOptions>('GET', '/api/vendor/product-editor-options'), id ? api<ProductDetail>('GET', `/api/vendor/products/${id}`) : Promise.resolve(null)])
      .then(([metadata, detail]) => {
        if (!alive) return;
        setOptions(metadata);
        if (detail) applyDetail(detail, metadata);
        else { const nextForm = initialForm(), nextVariants = [blankVariant()]; setForm(nextForm); setVariants(nextVariants); setAttributes({}); setImages([]); setRemovedImages([]); setRecord(null); setBaseline(fingerprint(nextForm, nextVariants, {}, [], [])); }
      }).catch(cause => { if (alive) setError(cause instanceof Error ? cause.message : 'تعذر تحميل محرر المنتج.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id]);
  useEffect(() => () => releasePreviews(), []);
  const ancestors = useMemo(() => categoryAncestors(options?.categories ?? [], form.categoryId), [options?.categories, form.categoryId]);
  const allowedIds = useMemo(() => new Set((options?.attributes ?? []).filter(attribute => isAttributeInScope(attribute, ancestors)).map(attribute => attribute.id)), [options?.attributes, ancestors]);
  const axes = useMemo(() => (options?.attributes ?? []).filter(attribute => attributes[attribute.id]?.enabled && attributes[attribute.id]?.useInVariants && attribute.useInVariants).map(attribute => ({ attributeId: attribute.id, values: attributes[attribute.id]!.values })), [attributes, options?.attributes]);
  const generated = useMemo(() => variantCombinations(axes, options?.limits.variants ?? 0), [axes, options?.limits.variants]);
  const axesKey = JSON.stringify(axes);
  useEffect(() => { setExcluded(new Set()); }, [axesKey]);
  const colors = (options?.attributes ?? []).find(attribute => attribute.slug === 'color');
  const selectedColors = colors && attributes[colors.id]?.enabled ? attributes[colors.id]!.values : [];
  function variantValues(variant: VariantDraft) {
    const values = [...variant.attributeValues];
    for (const attribute of options?.attributes ?? []) {
      const legacy = attribute.slug === 'color' ? variant.color : attribute.slug === 'size' ? variant.size : null;
      if (legacy && !values.some(item => item.attributeId === attribute.id)) values.push({ attributeId: attribute.id, value: legacy });
    }
    return values;
  }
  function updateVariant(index: number, patch: Partial<VariantDraft>) { setVariants(previous => previous.map((variant, position) => position === index ? { ...variant, ...patch } : variant)); }
  function setDimension(index: number, attributeId: string, value: string) {
    const attribute = options!.attributes.find(item => item.id === attributeId)!;
    const variant = variants[index]!;
    updateVariant(index, { attributeValues: [...variant.attributeValues.filter(item => item.attributeId !== attributeId), ...(value ? [{ attributeId, value }] : [])], ...(attribute.slug === 'color' ? { color: value || null } : attribute.slug === 'size' ? { size: value || null } : {}) });
  }
  function changeType(value: 'simple' | 'variable') {
    if (value === 'simple' && variants.length > 1) {
      if (!window.confirm('سيبقى المتغير الأول فقط. لن يُسمح بإزالة متغير مرتبط بطلبات أو منتج منشور؛ أرشفه أولاً عند الحاجة. هل تريد المتابعة؟')) return;
      setVariants([{ ...variants[0]!, attributeValues: [], color: null, size: null }]);
    }
    if (value === 'simple') setAttributes(previous => Object.fromEntries(Object.entries(previous).map(([key, selection]) => [key, { ...selection, useInVariants: false }])));
    setForm(previous => ({ ...previous, productType: value }));
  }
  function generateVariants() {
    if (!options || !generated.combinations) return;
    setError('');
    const selected = generated.combinations.filter(values => !excluded.has(combinationKey(values)));
    const placeholder = variants.length === 1 && !variants[0]!.id && !variants[0]!.attributeValues.length && !variants[0]!.color && !variants[0]!.size;
    const next = placeholder ? [] : [...variants];
    for (const values of selected) {
      if (next.some(variant => combinationKey(variantValues(variant)) === combinationKey(values))) continue;
      const source = variants[0]!;
      const color = values.find(item => options.attributes.find(attribute => attribute.id === item.attributeId)?.slug === 'color')?.value ?? null;
      const size = values.find(item => options.attributes.find(attribute => attribute.id === item.attributeId)?.slug === 'size')?.value ?? null;
      const suffix = String(next.length + 1).padStart(2, '0');
      const sku = placeholder && !next.length ? source.sku : `${source.sku.slice(0, 60)}-${suffix}`;
      next.push({ ...blankVariant(), sku, regularPrice: source.regularPrice, salePrice: source.salePrice, stockOnHand: '0', color, size, attributeValues: values });
    }
    if (next.length > options.limits.variants) { setError(`سيصبح عدد المتغيرات ${next.length} مع الاحتفاظ بالمتغيرات الحالية؛ الحد ${options.limits.variants}. استبعد التركيبات غير المطلوبة أولاً.`); return; }
    if (!next.length) { setError('اختر تركيبة واحدة على الأقل.'); return; }
    setVariants(next); setNotice('أُضيفت التركيبات إلى جدول التحرير. احفظ المنتج لتثبيتها؛ لم تُحذف المتغيرات القائمة.');
  }
  function addImages(files: FileList | null, replacementKey?: string) {
    if (!files || !options) return;
    const chosen = Array.from(files); setError('');
    if (!replacementKey && images.length + chosen.length > options.limits.images) { setError(`الحد الأقصى ${options.limits.images} صور للمنتج.`); return; }
    if (chosen.some(file => !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > options.limits.imageBytes)) { setError('اختر صور PNG أو JPEG أو WebP بحجم لا يتجاوز 5 ميجابايت للصورة.'); return; }
    const previews = chosen.map(file => { const preview = URL.createObjectURL(file); objectUrls.current.add(preview); return { file, preview }; });
    if (replacementKey) {
      completedUploads.current.delete(replacementKey);
      setImages(previous => previous.map(image => image.key === replacementKey ? { ...image, ...previews[0] } : image));
      setUploadStates(previous => ({ ...previous, [replacementKey]: 'بانتظار الحفظ' }));
    } else setImages(previous => [...previous, ...previews.map(preview => ({ key: crypto.randomUUID(), ...preview, variantKey: '', colorValue: '' }))]);
  }
  function moveImage(index: number, target: number) { if (target < 0 || target >= images.length) return; setImages(previous => { const next = [...previous]; const [image] = next.splice(index, 1); next.splice(target, 0, image!); return next; }); }
  function removeImage(index: number) {
    const image = images[index]!;
    if (image.id) setRemovedImages(previous => [...new Set([...previous, image.id!])]);
    if (image.preview) { URL.revokeObjectURL(image.preview); objectUrls.current.delete(image.preview); }
    completedUploads.current.delete(image.key); setImages(previous => previous.filter((_, position) => position !== index));
  }
  function validationError(message: string, target: Tab): never { setTab(target); throw new Error(message); }
  async function save(submit: boolean) {
    if (inFlight.current || !options) return;
    setError(''); setNotice(''); setProgress('');
    try {
      if (form.title.trim().length < 2) validationError('أدخل اسم منتج من حرفين على الأقل.', 'basic');
      if (variants.length < (form.productType === 'variable' ? 2 : 1) || (form.productType === 'simple' && variants.length !== 1)) validationError('المنتج البسيط يحتاج متغيراً واحداً، والمتغير يحتاج تركيبتين على الأقل.', 'variants');
      const attributeValues: AttributeValue[] = [];
      for (const [attributeId, selection] of Object.entries(attributes)) if (selection.enabled) {
        if (!allowedIds.has(attributeId)) validationError('عطّل السمات غير المناسبة للتصنيف الحالي أو غيّر التصنيف.', 'attributes');
        if (!selection.values.length) validationError('اختر قيمة لكل سمة مفعّلة أو عطّلها.', 'attributes');
        for (const value of selection.values) attributeValues.push({ attributeId, value });
      }
      const preparedVariants = variants.map(variant => {
        if (!variant.sku.trim()) validationError('أدخل رمز SKU لكل متغير.', 'variants');
        const regular = majorStringToMinorInt(variant.regularPrice, options.currency), sale = variant.salePrice.trim() ? majorStringToMinorInt(variant.salePrice, options.currency) : null;
        if (regular === null || Number(regular) > 9_000_000_000 || (variant.salePrice.trim() && (sale === null || Number(sale) >= Number(regular)))) validationError('أدخل أسعاراً صحيحة بالعملة الرئيسية، دون كسور هللات؛ يجب أن يقل سعر التخفيض عن السعر الأساسي.', 'pricing');
        if (options.availabilityMode === 'quantity' && (!/^\d+$/.test(variant.stockOnHand) || Number(variant.stockOnHand) > 1_000_000_000)) validationError('أدخل كمية صحيحة غير سالبة.', 'variants');
        return { ...(variant.id ? { id: variant.id } : {}), sku: variant.sku.trim(), color: variant.color, size: variant.size, priceMinor: Number(sale ?? regular), compareAtPriceMinor: sale === null ? null : Number(regular), stockOnHand: options.availabilityMode === 'quantity' ? Number(variant.stockOnHand) : null, attributeValues: variant.attributeValues };
      });
      if (new Set(preparedVariants.map(variant => variant.sku)).size !== variants.length) validationError('رموز SKU يجب أن تكون فريدة داخل المنتج.', 'variants');
      if (images.some(image => image.variantKey && !variants.some(variant => variant.key === image.variantKey))) validationError('أعد ربط صور المتغيرات المستبعدة قبل الحفظ.', 'media');
      const payload = { ...form, slug: form.slug.trim() || undefined, categoryId: form.categoryId || null, brandId: form.brandId || null, unitId: form.unitId || null, cityId: form.cityId || null, variants: preparedVariants, attributeValues,
        attributeSettings: Object.entries(attributes).filter(([, selection]) => selection.enabled).map(([attributeId, selection]) => ({ attributeId, showOnProduct: selection.showOnProduct && Boolean(options.attributes.find(attribute => attribute.id === attributeId)?.showOnProduct), useInVariants: form.productType === 'variable' && selection.useInVariants })) };
      inFlight.current = true; setBusy(true); guard.current.busy = true;
      setProgress('جارٍ حفظ بيانات المنتج والمتغيرات…');
      const saved = await api<{ product: VendorProduct }>(persistedId.current ? 'PATCH' : 'POST', `/api/vendor/products${persistedId.current ? `/${persistedId.current}` : ''}`, payload);
      persistedId.current = saved.product.id; setRecord(saved.product);
      const detail = await api<ProductDetail>('GET', `/api/vendor/products/${saved.product.id}`);
      const savedIds = new Map(variants.map(variant => [variant.key, detail.variants.find(item => item.sku === variant.sku.trim())?.id]));
      setVariants(previous => previous.map(variant => ({ ...variant, id: savedIds.get(variant.key) ?? variant.id })));
      for (const imageId of removedImages) if (detail.images.some(image => image.id === imageId)) await api('DELETE', `/api/vendor/images/${imageId}`);
      const uploads = images.filter(image => image.file && !completedUploads.current.has(image.key));
      for (const [index, image] of uploads.entries()) {
        setProgress(`جارٍ رفع الصورة ${index + 1} من ${uploads.length}…`); setUploadStates(previous => ({ ...previous, [image.key]: 'جارٍ الرفع…' }));
        const data = new FormData(); data.append('file', image.file!);
        const variantId = image.variantKey ? savedIds.get(image.variantKey) : undefined;
        const result = await api<{ image: ProductImage }>(image.id ? 'PUT' : 'POST', image.id ? `/api/vendor/images/${image.id}` : `/api/vendor/products/${saved.product.id}/images${variantId ? `?variantId=${encodeURIComponent(variantId)}` : ''}`, data);
        completedUploads.current.set(image.key, result.image); setUploadStates(previous => ({ ...previous, [image.key]: 'اكتمل الرفع' }));
        setImages(previous => previous.map(item => item.key === image.key ? { ...item, id: result.image.id, path: result.image.path } : item));
      }
      setProgress('جارٍ حفظ ترتيب الصور وروابط المتغيرات…');
      await api('PATCH', `/api/vendor/products/${saved.product.id}/media`, { images: images.map(image => ({ id: completedUploads.current.get(image.key)?.id ?? image.id, variantId: image.variantKey ? savedIds.get(image.variantKey) ?? null : null, colorValue: image.colorValue || null })) });
      if (submit) { setProgress('جارٍ الإرسال للمراجعة…'); await api('POST', `/api/vendor/products/${saved.product.id}/publish`); }
      const verified = await api<ProductDetail>('GET', `/api/vendor/products/${saved.product.id}`);
      applyDetail(verified, options); onSaved();
      setNotice(submit ? 'حُفظ المنتج وأُرسل للمراجعة الإدارية.' : verified.product.editorialStatus === 'archived' ? 'حُفظت تعديلات المنتج المؤرشف.' : 'حُفظ المنتج كمسودة.'); setProgress('');
      if (!id) navigate(`/seller/products/${saved.product.id}/edit?returnTo=${encodeURIComponent(back)}`, { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ المنتج.');
      if (inFlight.current && persistedId.current) setNotice('حُفظت بيانات المنتج الأساسية، لكن العملية لم تكتمل. بقيت المدخلات والصور غير المكتملة لإعادة المحاولة دون إنشاء منتج آخر.');
      setProgress('');
    } finally { inFlight.current = false; setBusy(false); guard.current.busy = false; }
  }
  function formSubmit(event: FormEvent) { event.preventDefault(); void save(false); }
  if (loading) return <p role="status">جارٍ تحميل محرر المنتج…</p>;
  if (!options) return <section className="vendor-panel"><p role="alert" className="error">{error || 'تعذر تحميل خيارات المنتج.'}</p><Link to={back}>العودة للمنتجات</Link></section>;
  const sub = options.subscription;
  const subscriptionBlocked = Boolean(
    sub && (!record ? !sub.canCreateProducts : !sub.canMutateCatalog),
  );
  const locked = options.storeStatus === 'disabled' || subscriptionBlocked;
  const first = variants[0] ?? blankVariant();
  return <section className="vendor-page vendor-product-editor"><header className="vendor-page-heading"><div><span className="eyebrow">محرر المنتج</span><h1>{record ? 'تعديل المنتج' : 'إضافة منتج جديد'}</h1><p>{record ? `${record.title} · ${PRODUCT_STATUS_LABELS[record.editorialStatus]}` : 'أضف منتجاً حقيقياً واحفظه كمسودة قبل المراجعة.'}</p></div><div className="vendor-button-row"><Link to={back}>العودة للمنتجات</Link>{record && <Link to={`/seller/products/${record.id}/preview?returnTo=${encodeURIComponent(back)}`}>معاينة المحفوظ</Link>}</div></header>
    {error && <p role="alert" className="error">{error}</p>}{notice && <p role="status" className="vendor-notice">{notice}</p>}{record?.reviewNote && <p className="vendor-notice">ملاحظة الإدارة: {record.reviewNote}</p>}
    {options.storeStatus === 'disabled' && <p role="alert">المتجر معطّل؛ يمكنك مراجعة البيانات دون تعديلها.</p>}
    {subscriptionBlocked && sub?.blockReason && (
      <div className="m08-alert is-danger" role="alert">
        <strong>{sub.blockReason}</strong>
        <span>
          يمكنك استعراض بيانات المنتج فقط. لمتابعة التعديل أو الإضافة، انتقل إلى{' '}
          <Link to="/seller/subscription">الاشتراك والتوثيق</Link>.
        </span>
      </div>
    )}
    <form onSubmit={formSubmit} noValidate className="seller-product-form"><div className="vendor-editor-tabs" role="tablist" aria-label="أقسام محرر المنتج">{tabs.map(([value, label], index) => <button key={value} type="button" role="tab" id={`product-tab-${value}`} aria-controls={`product-panel-${value}`} aria-selected={tab === value} tabIndex={tab === value ? 0 : -1} onClick={() => setTab(value)} onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); const next = tabs[(index + (event.key === 'ArrowLeft' ? 1 : -1) + tabs.length) % tabs.length]![0]; setTab(next); document.getElementById(`product-tab-${next}`)?.focus(); } }}>{label}</button>)}</div>
      <fieldset disabled={busy || locked} className="vendor-editor-fields"><legend className="sr-only">حقول المنتج</legend>
        <section className="vendor-panel" role="tabpanel" hidden={tab !== 'basic'} id="product-panel-basic" aria-labelledby="product-tab-basic"><h2>المعلومات الأساسية</h2><div className="vendor-form-grid">
          <label>نوع المنتج<select aria-label="نوع المنتج" value={form.productType} onChange={(event) => changeType(event.target.value as 'simple' | 'variable')}><option value="simple">بسيط</option><option value="variable">متغير</option></select></label>
          <label>اسم المنتج<input required minLength={2} maxLength={160} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
          <label>{form.productType === 'simple' ? 'رمز المنتج SKU' : 'رمز المتغير الأول SKU'}<input required dir="ltr" maxLength={64} value={first.sku} onChange={(event) => updateVariant(0, { sku: event.target.value })} /></label>
          <label>رابط المنتج (اختياري)<input dir="ltr" maxLength={60} value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value })} /></label>
          <label>العلامة التجارية<select aria-label="العلامة التجارية" value={form.brandId} onChange={(event) => setForm({ ...form, brandId: event.target.value })}><option value="">دون علامة</option>{options.brands.map(brand => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>
          <label>وحدة القياس<select aria-label="وحدة القياس" value={form.unitId} onChange={(event) => setForm({ ...form, unitId: event.target.value })}><option value="">دون وحدة</option>{options.units.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>
          <CityPicker label="مدينة المنتج (اختياري)" emptyLabel="مدينة المتجر" value={form.cityId} onChange={(cityId) => setForm({ ...form, cityId })} />
          <label>حالة التوفر<select aria-label="حالة التوفر" value={form.availabilityState} onChange={(event) => setForm({ ...form, availabilityState: event.target.value })}>{Object.entries(AVAILABILITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="vendor-full-field">الوصف المختصر<textarea aria-label="الوصف المختصر" maxLength={1000} rows={3} value={form.shortDescription} onChange={(event) => setForm({ ...form, shortDescription: event.target.value })} /></label>
          <label className="vendor-full-field">الوصف التفصيلي<textarea aria-label="الوصف التفصيلي" maxLength={5000} rows={7} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
        </div></section>
        <section className="vendor-panel" role="tabpanel" hidden={tab !== 'pricing'} id="product-panel-pricing" aria-labelledby="product-tab-pricing"><h2>الأسعار</h2><p>أدخل المبالغ بـ{options.currency}، مع الحفاظ على دقة الأجزاء العشرية. {form.productType === 'variable' && 'هذه أسعار المتغير الأول، وتستخدم افتراضياً للتركيبات الجديدة؛ يمكنك تخصيص كل متغير من جدوله.'}</p><div className="vendor-form-grid">
          <label>السعر الأساسي<input inputMode="decimal" dir="ltr" required value={first.regularPrice} onChange={(event) => updateVariant(0, { regularPrice: event.target.value })} /></label>
          <label>سعر التخفيض (اختياري)<input inputMode="decimal" dir="ltr" value={first.salePrice} onChange={(event) => updateVariant(0, { salePrice: event.target.value })} /></label>
          <label className="vendor-check"><input type="checkbox" checked={form.showPrice} onChange={(event) => setForm({ ...form, showPrice: event.target.checked })} />إظهار السعر في الموقع</label>
          {options.availabilityMode === 'quantity' && <label>الكمية المتاحة<input type="number" min={0} max={1000000000} disabled={record?.editorialStatus === 'published'} value={first.stockOnHand} onChange={(event) => updateVariant(0, { stockOnHand: event.target.value })} />{record?.editorialStatus === 'published' && <small>تعديل مخزون المنتج المنشور متاح عبر إجراء الإدارة المعتمد.</small>}</label>}
        </div></section>
        <section className="vendor-panel" role="tabpanel" hidden={tab !== 'media'} id="product-panel-media" aria-labelledby="product-tab-media"><h2>الصور والوسائط</h2><p>الصورة الأولى هي الرئيسية. الحد {options.limits.images} صور؛ يمكنك الترتيب والاستبدال وربط الصور بالمتغيرات قبل الحفظ.</p><label>إضافة صور المنتج<input type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={(event) => { addImages(event.target.files); event.target.value = ''; }} /></label>
          <div className="vendor-media-grid">{images.map((image, index) => <article key={image.key} className="vendor-media-card"><img src={image.preview ?? `/${image.path?.replace(/^\/+/, '')}`} alt={`صورة المنتج ${index + 1}`} /><strong>{index === 0 ? 'الصورة الرئيسية' : `صورة ${index + 1}`}</strong>
            <div className="vendor-button-row"><button type="button" disabled={index === 0} onClick={() => moveImage(index, index - 1)} aria-label={`تقديم الصورة ${index + 1}`}>↑</button><button type="button" disabled={index === images.length - 1} onClick={() => moveImage(index, index + 1)} aria-label={`تأخير الصورة ${index + 1}`}>↓</button><button type="button" disabled={index === 0} onClick={() => moveImage(index, 0)}>اجعلها الرئيسية</button><button type="button" onClick={() => removeImage(index)}>حذف الصورة</button></div>
            <label>استبدال الصورة {index + 1}<input aria-label={`استبدال الصورة ${index + 1}`} type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { addImages(event.target.files, image.key); event.target.value = ''; }} /></label>
            <label>متغير الصورة {index + 1}<select aria-label={`متغير الصورة ${index + 1}`} value={image.variantKey} onChange={(event) => setImages(previous => previous.map(item => item.key === image.key ? { ...item, variantKey: event.target.value } : item))}><option value="">صورة عامة</option>{image.variantKey && !variants.some(variant => variant.key === image.variantKey) && <option value={image.variantKey}>متغير مستبعد — اختر ربطاً جديداً</option>}{variants.map((variant, position) => <option key={variant.key} value={variant.key}>{variant.sku || `متغير ${position + 1}`}</option>)}</select></label>
            <label>لون الصورة {index + 1}<select aria-label={`لون الصورة ${index + 1}`} value={image.colorValue} onChange={(event) => setImages(previous => previous.map(item => item.key === image.key ? { ...item, colorValue: event.target.value } : item))}><option value="">دون ربط لون</option>{[...new Set([...selectedColors, ...variants.flatMap(variant => variant.color ? [variant.color] : []), ...(image.colorValue ? [image.colorValue] : [])])].map(color => <option key={color} value={color}>{color}</option>)}</select></label>
            {image.file && <small role="status">{uploadStates[image.key] ?? 'بانتظار الحفظ والرفع'}</small>}
          </article>)}</div>{!images.length && <p>لم تضف صوراً بعد.</p>}
        </section>
        <section className="vendor-panel" role="tabpanel" hidden={tab !== 'category'} id="product-panel-category" aria-labelledby="product-tab-category"><h2>تصنيف المنتج</h2><p>اختر تصنيفاً واحداً من الشجرة. تتبع السمات التصنيف المختار وتصنيفاته الرئيسية.</p><VendorCategoryTree categories={options.categories} value={form.categoryId} onChange={categoryId => setForm({ ...form, categoryId })} /></section>
        <section className="vendor-panel" role="tabpanel" hidden={tab !== 'attributes'} id="product-panel-attributes" aria-labelledby="product-tab-attributes"><h2>السمات والمواصفات</h2><p>فعّل السمات المطلوبة، واختر قيم الإدارة. إظهار المواصفات منفصل عن تفعيلها للفلاتر العامة.</p><VendorAttributeChooser attributes={options.attributes} selections={attributes} onChange={setAttributes} variable={form.productType === 'variable'} allowedIds={allowedIds} /></section>
        <section className="vendor-panel" role="tabpanel" hidden={tab !== 'variants'} id="product-panel-variants" aria-labelledby="product-tab-variants"><h2>المتغيرات</h2>{form.productType === 'simple' ? <p>للمنتج البسيط متغير واحد؛ عدّل رمزه وأسعاره من الأقسام السابقة.</p> : <><p>اختر السمات المستخدمة في المتغيرات أولاً. لن تُحذف المتغيرات القائمة عند إنشاء التركيبات؛ استبعدها صراحةً عند الحاجة.</p>
          {!generated.combinations ? <p role="alert">عدد التركيبات يتجاوز الحد {options.limits.variants}. قلّل القيم أو المحاور قبل الإنشاء.</p> : <div className="vendor-combination-preview"><strong>معاينة {generated.count} تركيبة ممكنة</strong>{generated.combinations.map(values => { const key = combinationKey(values), existing = variants.some(variant => combinationKey(variantValues(variant)) === key); return <label className="vendor-check" key={key}><input type="checkbox" disabled={existing} checked={existing || !excluded.has(key)} onChange={(event) => setExcluded(previous => { const next = new Set(previous); if (event.target.checked) next.delete(key); else next.add(key); return next; })} />{values.map(item => item.value).join(' / ')}{existing && <small>موجودة</small>}</label>; })}</div>}
          <button type="button" className="button" disabled={!generated.combinations?.length} onClick={generateVariants}>إضافة التركيبات المختارة</button>
        </>}
          <div className="vendor-variants-table-scroll" role="region" aria-label="جدول متغيرات المنتج" tabIndex={0}><table className="vendor-variants-table"><thead><tr><th>التركيبة</th><th>SKU</th><th>السعر الأساسي</th><th>سعر التخفيض</th>{options.availabilityMode === 'quantity' && <th>الكمية</th>}<th>استبعاد</th></tr></thead><tbody>{variants.map((variant, index) => <tr key={variant.key}>
            <td>{axes.map(axis => <label key={axis.attributeId}>{options.attributes.find(attribute => attribute.id === axis.attributeId)?.name}<select aria-label={`${options.attributes.find(attribute => attribute.id === axis.attributeId)?.name} للمتغير ${index + 1}`} value={variantValues(variant).find(item => item.attributeId === axis.attributeId)?.value ?? ''} onChange={(event) => setDimension(index, axis.attributeId, event.target.value)}><option value="">دون قيمة</option>{axis.values.map(value => <option key={value} value={value}>{value}</option>)}</select></label>)}{!axes.length && <span>{[variant.color, variant.size, ...variant.attributeValues.map(item => item.value)].filter(Boolean).join(' / ') || 'المتغير الأساسي'}</span>}</td>
            <td><label><span className="sr-only">SKU المتغير {index + 1}</span><input dir="ltr" maxLength={64} value={variant.sku} onChange={(event) => updateVariant(index, { sku: event.target.value })} /></label></td><td><label><span className="sr-only">السعر الأساسي للمتغير {index + 1}</span><input dir="ltr" inputMode="decimal" value={variant.regularPrice} onChange={(event) => updateVariant(index, { regularPrice: event.target.value })} /></label></td><td><label><span className="sr-only">سعر التخفيض للمتغير {index + 1}</span><input dir="ltr" inputMode="decimal" value={variant.salePrice} onChange={(event) => updateVariant(index, { salePrice: event.target.value })} /></label></td>
            {options.availabilityMode === 'quantity' && <td><label><span className="sr-only">كمية المتغير {index + 1}</span><input type="number" min={0} disabled={Boolean(variant.id) && record?.editorialStatus === 'published'} value={variant.stockOnHand} onChange={(event) => updateVariant(index, { stockOnHand: event.target.value })} /></label>{variant.stockReserved !== null && variant.stockReserved > 0 && <small>المحجوز: {variant.stockReserved}</small>}</td>}
            <td><button type="button" disabled={form.productType === 'simple' || variants.length <= 1} onClick={() => { if (!variant.id || window.confirm(`استبعاد المتغير ${variant.sku} عند الحفظ؟ لن يُحذف إذا ارتبط بسجل طلبات.`)) setVariants(previous => previous.filter((_, position) => position !== index)); }}>استبعاد</button></td>
          </tr>)}</tbody></table></div>
        </section>
      </fieldset>
      <footer className="vendor-editor-savebar"><div><strong>{busy ? progress || 'جارٍ الحفظ…' : guard.current.dirty ? 'تغييرات غير محفوظة' : record ? PRODUCT_STATUS_LABELS[record.editorialStatus] : 'مسودة جديدة'}</strong><span role="status" aria-live="polite">{busy ? 'انتظر تأكيد الحفظ من الخادم.' : 'الحفظ لا ينشر المنتج تلقائياً.'}</span></div><div className="vendor-button-row"><button className="button" type="submit" disabled={busy || locked}>{busy ? 'جارٍ الحفظ…' : record?.editorialStatus === 'archived' ? 'حفظ التعديلات' : 'حفظ كمسودة'}</button><button type="button" className="button button-outline" disabled={busy || locked || Boolean(sub?.isOverLimitBlocked) || record?.editorialStatus === 'archived' || !['approved', 'selling_enabled'].includes(options.storeStatus)} onClick={() => void save(true)}>حفظ وإرسال للمراجعة</button></div></footer>
    </form>
  </section>;
}
