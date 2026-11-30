import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api';
import type { User } from '../App';
import './seller-dashboard.css';

type StoreStatus = 'registered' | 'pending_review' | 'approved' | 'selling_enabled' | 'on_hold' | 'disabled';
interface City { id: string; name: string; slug: string }
interface Store {
  id: string; name: string; slug: string; description: string; status: StoreStatus; cityId: string | null;
  logoPath: string | null; coverPath: string | null; contactChannels: Array<{ type: string; value: string }>;
  reviewNote: string | null; holdReason: string | null;
}
interface Variant { id?: string; sku: string; color: string; size: string; priceMinor: number; stockOnHand: number | null; stockReserved?: number | null; attributeValues?: Array<{ attributeId: string; value: string }> }
interface Product {
  id: string; title: string; slug: string; description: string; editorialStatus: string; reviewNote: string | null;
  productType: 'simple' | 'variable'; showPrice: boolean; categoryId: string | null; brandId: string | null; unitId: string | null;
  cityId: string | null; availabilityState: string; variants: Variant[]; images?: Array<{ id: string; path: string; colorValue?: string | null; variantId?: string | null }>;
  attributeValues?: Array<{ attributeId: string; value: string }>;
}
interface Attribute { id: string; name: string; slug: string; valueType: string; options: string[]; useInVariants: boolean }
interface ProductImageUpload { file: File; variantSku: string }
interface DashboardData {
  store: Store;
  operatingProfile: { availabilityMode: 'quantity' | 'catalog'; currency: string } | null;
  subscription: { available: boolean; status: string | null };
  metrics: Record<string, number>;
}
interface ProductForm {
  title: string; slug: string; description: string; categoryId: string; brandId: string; unitId: string; cityId: string;
  productType: 'simple' | 'variable'; showPrice: boolean; availabilityState: string;
  variants: Variant[]; attributeValues: Array<{ attributeId: string; value: string }>;
}
const EMPTY_FORM: ProductForm = {
  title: '', slug: '', description: '', categoryId: '', brandId: '', unitId: '', cityId: '', productType: 'simple',
  showPrice: true, availabilityState: 'available', variants: [{ sku: '', color: '', size: '', priceMinor: 0, stockOnHand: null }], attributeValues: [],
};
const STATUS_LABELS: Record<string, string> = {
  registered: 'مسجّل — أكمل الملف وقدّم الطلب', pending_review: 'طلب المتجر قيد مراجعة الإدارة', approved: 'معتمد — بانتظار تفعيل البيع',
  selling_enabled: 'المتجر مفعّل', on_hold: 'المتجر معلّق مؤقتاً', disabled: 'المتجر معطّل من الإدارة',
};
const PRODUCT_STATUS_LABELS: Record<string, string> = {
  draft: 'مسودة', pending_review: 'قيد مراجعة المنتج', published: 'منشور', rejected: 'مرفوض', archived: 'مؤرشف',
};
const CHANNEL_LABELS: Record<string, string> = { whatsapp: 'واتساب', phone: 'هاتف', email: 'بريد إلكتروني', url: 'موقع خارجي' };

function channelValue(store: Store, type: string): string { return store.contactChannels.find((channel) => channel.type === type)?.value ?? ''; }
function errorMessage(cause: unknown): string { return cause instanceof Error ? cause.message : 'تعذر تنفيذ العملية. حاول مرة أخرى.'; }

export default function SellerDashboard({ user, onLogout }: { user: User; onLogout: () => void }) {
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [cities, setCities] = useState<City[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [brands, setBrands] = useState<Array<{ id: string; name: string }>>([]);
  const [units, setUnits] = useState<Array<{ id: string; name: string; symbol: string }>>([]);
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productTotal, setProductTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [productForm, setProductForm] = useState<ProductForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [productImages, setProductImages] = useState<ProductImageUpload[]>([]);
  const [storeForm, setStoreForm] = useState({ name: '', description: '', cityId: '', whatsapp: '', phone: '', email: '', url: '' });
  const [storeLogo, setStoreLogo] = useState<File | null>(null);
  const [storeCover, setStoreCover] = useState<File | null>(null);
  const [storeFormOpen, setStoreFormOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (statusFilter) params.set('editorialStatus', statusFilter);
      const [dashboardResult, productResult, cityResult, categoryResult, brandResult, unitResult, attributeResult] = await Promise.all([
        api<DashboardData>('GET', '/api/vendor/dashboard'),
        api<{ products: Product[]; total: number }>('GET', `/api/vendor/products?${params.toString()}`),
        api<{ cities: City[] }>('GET', '/api/cities'),
        api<{ categories: Array<{ id: string; name: string }> }>('GET', '/api/categories'),
        api<{ brands: Array<{ id: string; name: string }> }>('GET', '/api/brands'),
        api<{ units: Array<{ id: string; name: string; symbol: string }> }>('GET', '/api/units'),
        api<{ attributes: Attribute[] }>('GET', '/api/attributes'),
      ]);
      setDashboard(dashboardResult); setProducts(productResult.products); setProductTotal(productResult.total);
      setCities(cityResult.cities); setCategories(categoryResult.categories); setBrands(brandResult.brands);
      setUnits(unitResult.units); setAttributes(attributeResult.attributes);
      const store = dashboardResult.store;
      setStoreForm({ name: store.name, description: store.description, cityId: store.cityId ?? '', whatsapp: channelValue(store, 'whatsapp'), phone: channelValue(store, 'phone'), email: channelValue(store, 'email'), url: channelValue(store, 'url') });
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setLoading(false); }
  }, [query, statusFilter, reload]);

  useEffect(() => { void load(); }, [load]);

  const productStats = useMemo(() => dashboard?.metrics ?? {}, [dashboard]);
  function updateVariant(index: number, patch: Partial<Variant>) {
    setProductForm((current) => ({ ...current, variants: current.variants.map((variant, item) => item === index ? { ...variant, ...patch } : variant) }));
  }
  function updateAttribute(index: number, patch: Partial<{ attributeId: string; value: string }>) {
    setProductForm((current) => ({ ...current, attributeValues: current.attributeValues.map((value, item) => item === index ? { ...value, ...patch } : value) }));
  }
  function resetProductForm() { setEditingId(null); setProductForm(EMPTY_FORM); setProductImages([]); }

  async function uploadStoreMedia(kind: 'logo' | 'cover', file: File) {
    const body = new FormData(); body.append('file', file);
    const response = await fetch(`/api/vendor/store/media?kind=${kind}`, { method: 'POST', credentials: 'same-origin', body });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { error?: { message?: string } } | null;
      throw new Error(payload?.error?.message ?? 'تعذر رفع الصورة.');
    }
  }
  async function saveStore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!dashboard) return; setBusy(true); setError(''); setNotice('');
    try {
      const contactChannels = [
        ...(storeForm.whatsapp.trim() ? [{ type: 'whatsapp', value: storeForm.whatsapp.trim() }] : []),
        ...(storeForm.phone.trim() ? [{ type: 'phone', value: storeForm.phone.trim() }] : []),
        ...(storeForm.email.trim() ? [{ type: 'email', value: storeForm.email.trim() }] : []),
        ...(storeForm.url.trim() ? [{ type: 'url', value: storeForm.url.trim() }] : []),
      ];
      await api('PATCH', '/api/vendor/store', { name: storeForm.name.trim(), description: storeForm.description, cityId: storeForm.cityId || null, contactChannels });
      if (storeLogo) await uploadStoreMedia('logo', storeLogo);
      if (storeCover) await uploadStoreMedia('cover', storeCover);
      setStoreLogo(null); setStoreCover(null); setNotice('حُفظ ملف المتجر وقنوات التواصل.'); setReload((v) => v + 1);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  async function submitStore() {
    setBusy(true); setError(''); setNotice('');
    try { await api('POST', '/api/vendor/store/submit'); setNotice('أُرسل طلب المتجر إلى إدارة المنصة. لا يمكن تفعيل البيع قبل الاعتماد الإداري.'); setReload((v) => v + 1); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  async function uploadProductFiles(productId: string) {
    const detail = await api<{ variants: Variant[] }>('GET', `/api/vendor/products/${productId}`);
    for (const image of productImages) {
      const variant = image.variantSku ? detail.variants.find((candidate) => candidate.sku === image.variantSku) : undefined;
      if (image.variantSku && !variant) throw new Error(`تعذر العثور على متغير الصورة ${image.variantSku}`);
      const query = variant ? `?variantId=${encodeURIComponent(variant.id!)}` : '';
      const form = new FormData(); form.append('file', image.file);
      const response = await fetch(`/api/vendor/products/${productId}/images${query}`, { method: 'POST', credentials: 'same-origin', body: form });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(payload?.error?.message ?? `تعذر رفع ${image.file.name}`);
      }
    }
  }
  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const variants = productForm.variants.map((variant, position) => ({
      ...(variant.id ? { id: variant.id } : {}), sku: variant.sku.trim(), color: variant.color.trim() || null, size: variant.size.trim() || null,
      priceMinor: Math.round(Number(variant.priceMinor)), stockOnHand: dashboard?.operatingProfile?.availabilityMode === 'quantity' ? Number(variant.stockOnHand ?? 0) : null,
      position, attributeValues: variant.attributeValues ?? [],
    }));
    const payload = {
      title: productForm.title.trim(), ...(productForm.slug.trim() ? { slug: productForm.slug.trim().toLowerCase() } : {}),
      description: productForm.description, categoryId: productForm.categoryId || null, brandId: productForm.brandId || null,
      unitId: productForm.unitId || null, cityId: productForm.cityId || null, productType: productForm.productType,
      showPrice: productForm.showPrice, availabilityState: productForm.availabilityState,
      attributeValues: productForm.attributeValues.filter((item) => item.attributeId && item.value.trim()).map((item) => ({ ...item, value: item.value.trim() })), variants,
    };
    try {
      let productId = editingId;
      if (editingId) {
        await api('PATCH', `/api/vendor/products/${editingId}`, {
          title: payload.title, description: payload.description, categoryId: payload.categoryId, brandId: payload.brandId,
          unitId: payload.unitId, cityId: payload.cityId, showPrice: payload.showPrice, availabilityState: payload.availabilityState,
          attributeValues: payload.attributeValues,
        });
        const existing = productForm.variants.filter((variant) => variant.id);
        for (const variant of existing) await api('PATCH', `/api/vendor/variants/${variant.id}`, {
          sku: variant.sku, priceMinor: variant.priceMinor, color: variant.color || null, size: variant.size || null,
          ...(dashboard?.operatingProfile?.availabilityMode === 'quantity' && variant.stockOnHand !== null ? { stockOnHand: variant.stockOnHand } : {}),
        });
        for (const variant of productForm.variants.filter((item) => !item.id)) await api('POST', `/api/vendor/products/${editingId}/variants`, {
          sku: variant.sku, priceMinor: variant.priceMinor, color: variant.color || null, size: variant.size || null,
          stockOnHand: dashboard?.operatingProfile?.availabilityMode === 'quantity' ? Number(variant.stockOnHand ?? 0) : null,
        });
      } else {
        const result = await api<{ product: { id: string } }>('POST', '/api/vendor/products', payload);
        productId = result.product.id;
      }
      if (productId && productImages.length) await uploadProductFiles(productId);
      resetProductForm(); setNotice(editingId ? 'حُفظت تعديلات المنتج؛ أعد إرساله للمراجعة إذا كان قد نُشر سابقاً.' : 'أُنشئ المنتج كمسودة ضمن متجرك فقط. راجع البيانات ثم أرسله للمراجعة.'); setReload((v) => v + 1);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  async function editProduct(product: Product) {
    setError(''); setNotice('');
    try {
      const detail = await api<{ product: Product; variants: Variant[]; images: Product['images']; attributeValues: ProductForm['attributeValues'] }>('GET', `/api/vendor/products/${product.id}`);
      setEditingId(product.id); setProductImages([]);
      setProductForm({ title: detail.product.title, slug: detail.product.slug, description: detail.product.description,
        categoryId: detail.product.categoryId ?? '', brandId: detail.product.brandId ?? '', unitId: detail.product.unitId ?? '',
        cityId: detail.product.cityId ?? '', productType: detail.product.productType, showPrice: detail.product.showPrice,
        availabilityState: detail.product.availabilityState,
        variants: detail.variants.map((variant) => ({ ...variant, color: variant.color ?? '', size: variant.size ?? '' })),
        attributeValues: detail.attributeValues,
      });
      document.getElementById('seller-product-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (cause) { setError(errorMessage(cause)); }
  }
  async function productAction(product: Product, action: 'publish' | 'archive') {
    setBusy(true); setError(''); setNotice('');
    try {
      await api('POST', `/api/vendor/products/${product.id}/${action}`);
      setNotice(action === 'publish' ? 'أُرسل المنتج لمراجعة الإدارة؛ لن يظهر للعامة حتى اعتماده.' : 'أُرشف المنتج وأُخفي من واجهة المتجر.');
      setReload((v) => v + 1);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    try { await api<void>('POST', '/api/auth/logout'); onLogout(); navigate('/'); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  function addVariant() { setProductForm((form) => ({ ...form, variants: [...form.variants, { sku: '', color: '', size: '', priceMinor: 0, stockOnHand: dashboard?.operatingProfile?.availabilityMode === 'quantity' ? 0 : null }] })); }
  function addAttribute() { setProductForm((form) => ({ ...form, attributeValues: [...form.attributeValues, { attributeId: '', value: '' }] })); }

  return <main className="seller-dashboard" dir="rtl">
    <header className="seller-dashboard-head"><div><span className="eyebrow">مساحة البائع</span><h1>لوحة المتجر</h1><p>مرحباً {user.displayName}؛ تدير هنا بيانات متجرك ومنتجاتك فقط.</p></div><div className="seller-head-actions"><Link className="button button-outline" to="/account">حسابي</Link><button className="button button-outline" type="button" onClick={() => void logout()} disabled={busy}>تسجيل الخروج</button></div></header>
    {error && <p className="error" role="alert">{error}</p>}{notice && <p className="success" role="status">{notice}</p>}
    {loading || !dashboard ? <section className="seller-panel" role="status">جارٍ تحميل بيانات المتجر…</section> : <>
      <section className="seller-store-summary"><div className="seller-store-identity">{dashboard.store.logoPath ? <img src={`/${dashboard.store.logoPath}`} alt="شعار المتجر" /> : <span aria-hidden="true">{dashboard.store.name.slice(0, 1)}</span>}<div><h2>{dashboard.store.name}</h2><p dir="ltr">/{dashboard.store.slug}</p></div></div><div className="seller-store-status"><span className={`seller-status-badge status-${dashboard.store.status}`}>{STATUS_LABELS[dashboard.store.status] ?? dashboard.store.status}</span>{dashboard.store.cityId && <small>{cities.find((city) => city.id === dashboard.store.cityId)?.name ?? 'مدينة مختارة'}</small>}</div><div className="seller-store-buttons"><button type="button" className="button button-outline" onClick={() => setStoreFormOpen((open) => !open)}>{storeFormOpen ? 'إغلاق ملف المتجر' : 'إدارة بيانات المتجر'}</button>{['approved', 'selling_enabled', 'on_hold'].includes(dashboard.store.status) && <Link className="button" to={`/stores/${dashboard.store.slug}`} target="_blank">معاينة المتجر</Link>}</div></section>
      {dashboard.store.reviewNote && <p className="seller-review-note"><strong>ملاحظة الإدارة:</strong> {dashboard.store.reviewNote}</p>}{dashboard.store.holdReason && <p className="seller-review-note"><strong>سبب التعليق:</strong> {dashboard.store.holdReason}</p>}
      <section className="seller-metrics" aria-label="مؤشرات المتجر">
        {[
          ['إجمالي المنتجات', productStats.totalProducts ?? 0], ['منشور', productStats.publishedProducts ?? 0], ['مسودات', productStats.unpublishedProducts ?? 0],
          ['قيد المراجعة', productStats.pendingReviewProducts ?? 0], ['مرفوض', productStats.rejectedProducts ?? 0], ['غير متاح', productStats.unavailableProducts ?? 0],
          ['بدء تواصل مسجل', productStats.contactStartsRecorded ?? 0], ['بدء تواصل آخر 30 يوماً', productStats.contactStartsLast30Days ?? 0],
        ].map(([label, value]) => <article className="seller-metric" key={label}><span>{label}</span><strong>{Number(value).toLocaleString('ar-SA-u-nu-latn')}</strong></article>)}
      </section>
      {dashboard.subscription.available ? <p className="seller-subscription">حالة الاشتراك: {dashboard.subscription.status ?? 'غير محدد'}</p> : <p className="seller-subscription">إدارة الاشتراكات غير متاحة بعد ضمن المحرك الحالي.</p>}
      {storeFormOpen && <section className="seller-panel"><div className="seller-section-head"><div><span className="eyebrow">واجهة المتجر</span><h2>بيانات المتجر وقنوات التواصل</h2></div></div><form className="seller-form" onSubmit={(event) => void saveStore(event)}>
        <label>اسم المتجر<input required minLength={2} maxLength={120} value={storeForm.name} onChange={(event) => setStoreForm({ ...storeForm, name: event.target.value })} /></label>
        <label>وصف المتجر<textarea maxLength={2000} rows={4} value={storeForm.description} onChange={(event) => setStoreForm({ ...storeForm, description: event.target.value })} /></label>
        <label>المدينة<select value={storeForm.cityId} onChange={(event) => setStoreForm({ ...storeForm, cityId: event.target.value })}><option value="">دون مدينة</option>{cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}</select></label>
        <label>واتساب<input type="tel" dir="ltr" value={storeForm.whatsapp} onChange={(event) => setStoreForm({ ...storeForm, whatsapp: event.target.value })} placeholder="+966..." /></label>
        <label>الهاتف<input type="tel" dir="ltr" value={storeForm.phone} onChange={(event) => setStoreForm({ ...storeForm, phone: event.target.value })} /></label>
        <label>البريد<input type="email" dir="ltr" value={storeForm.email} onChange={(event) => setStoreForm({ ...storeForm, email: event.target.value })} /></label>
        <label>موقع خارجي آمن HTTPS<input type="url" dir="ltr" value={storeForm.url} onChange={(event) => setStoreForm({ ...storeForm, url: event.target.value })} /></label>
        <label>شعار المتجر<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setStoreLogo(event.target.files?.[0] ?? null)} />{dashboard.store.logoPath && <small>الشعار الحالي محفوظ.</small>}</label>
        <label>صورة الغلاف<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setStoreCover(event.target.files?.[0] ?? null)} />{dashboard.store.coverPath && <small>صورة الغلاف الحالية محفوظة.</small>}</label>
        <div className="seller-form-actions"><button className="button" type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ بيانات المتجر'}</button>{dashboard.store.status === 'registered' && <button className="button button-outline" type="button" disabled={busy} onClick={() => void submitStore()}>إرسال طلب الاعتماد</button>}</div>
      </form></section>}

      <section className="seller-panel" id="seller-product-editor"><div className="seller-section-head"><div><span className="eyebrow">كتالوج المتجر</span><h2>{editingId ? 'تعديل منتج' : 'إضافة منتج'}</h2></div>{editingId && <button type="button" className="button button-outline" onClick={resetProductForm}>منتج جديد</button>}</div>
        <form className="seller-form" onSubmit={(event) => void saveProduct(event)}>
          <label>نوع المنتج<select value={productForm.productType} onChange={(event) => { const productType = event.target.value as ProductForm['productType']; setProductForm((form) => ({ ...form, productType, variants: productType === 'simple' ? form.variants.slice(0, 1) : form.variants.length > 1 ? form.variants : [...form.variants, { sku: '', color: '', size: '', priceMinor: 0, stockOnHand: dashboard.operatingProfile?.availabilityMode === 'quantity' ? 0 : null }] })); }} disabled={Boolean(editingId)}><option value="simple">بسيط — سعر مشترك</option><option value="variable">متغير — خيارات وأسعار لكل متغير</option></select></label>
          <label>اسم المنتج<input required minLength={2} maxLength={160} value={productForm.title} onChange={(event) => setProductForm({ ...productForm, title: event.target.value })} /></label>
          <label>رابط المنتج اللاتيني (اختياري)<input dir="ltr" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={productForm.slug} onChange={(event) => setProductForm({ ...productForm, slug: event.target.value })} /></label>
          <label>التصنيف<select value={productForm.categoryId} onChange={(event) => setProductForm({ ...productForm, categoryId: event.target.value })}><option value="">دون تصنيف</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label>العلامة التجارية<select value={productForm.brandId} onChange={(event) => setProductForm({ ...productForm, brandId: event.target.value })}><option value="">دون علامة</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>
          <label>وحدة القياس<select value={productForm.unitId} onChange={(event) => setProductForm({ ...productForm, unitId: event.target.value })}><option value="">دون وحدة</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} ({unit.symbol})</option>)}</select></label>
          <label>مدينة المنتج (اختياري)<select value={productForm.cityId} onChange={(event) => setProductForm({ ...productForm, cityId: event.target.value })}><option value="">مدينة المتجر</option>{cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}</select></label>
          <label>حالة التوفر<select value={productForm.availabilityState} onChange={(event) => setProductForm({ ...productForm, availabilityState: event.target.value })}><option value="available">متاح</option>{dashboard.operatingProfile?.availabilityMode === 'catalog' && <><option value="coming_soon">قريباً</option><option value="unavailable_hidden">غير متاح — مخفي</option></>}</select></label>
          <label className="seller-checkbox"><input type="checkbox" checked={productForm.showPrice} onChange={(event) => setProductForm({ ...productForm, showPrice: event.target.checked })} />إظهار السعر</label>
          <label className="seller-wide">وصف المنتج<textarea rows={4} maxLength={5000} value={productForm.description} onChange={(event) => setProductForm({ ...productForm, description: event.target.value })} /></label>
          <div className="seller-variants seller-wide"><div className="seller-inline-head"><h3>الأسعار والمتغيرات</h3>{productForm.productType === 'variable' && <button type="button" className="text-button" onClick={addVariant}>إضافة متغير</button>}</div>{productForm.variants.map((variant, index) => <fieldset className="seller-variant-row" key={variant.id ?? index}><legend>{productForm.productType === 'simple' ? 'السعر والتوفر' : `المتغير ${index + 1}`}</legend><label>رمز الصنف<input required maxLength={64} dir="ltr" value={variant.sku} onChange={(event) => updateVariant(index, { sku: event.target.value })} /></label>{productForm.productType === 'variable' && <><label>اللون<input maxLength={60} value={variant.color} onChange={(event) => updateVariant(index, { color: event.target.value })} /></label><label>المقاس<input maxLength={60} value={variant.size} onChange={(event) => updateVariant(index, { size: event.target.value })} /></label></>}<label>السعر بأصغر وحدة للعملة<input required type="number" min="0" step="1" value={variant.priceMinor} onChange={(event) => updateVariant(index, { priceMinor: Number(event.target.value) })} /><small>العملة: {dashboard.operatingProfile?.currency ?? 'غير محددة'}</small></label>{dashboard.operatingProfile?.availabilityMode === 'quantity' && <label>الكمية<input required type="number" min="0" step="1" value={variant.stockOnHand ?? 0} onChange={(event) => updateVariant(index, { stockOnHand: Number(event.target.value) })} /></label>}</fieldset>)}</div>
          <div className="seller-attributes seller-wide"><div className="seller-inline-head"><h3>سمات المنتج الإضافية</h3><button type="button" className="text-button" onClick={addAttribute}>إضافة قيمة سمة</button></div>{productForm.attributeValues.map((item, index) => { const attribute = attributes.find((candidate) => candidate.id === item.attributeId); return <div className="seller-attribute-row" key={index}><label>السمة<select value={item.attributeId} onChange={(event) => updateAttribute(index, { attributeId: event.target.value, value: '' })}><option value="">اختر سمة</option>{attributes.filter((candidate) => !candidate.useInVariants).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}</select></label><label>القيمة{attribute?.valueType === 'select' ? <select value={item.value} onChange={(event) => updateAttribute(index, { value: event.target.value })}><option value="">اختر قيمة</option>{attribute.options.map((value) => <option key={value} value={value}>{value}</option>)}</select> : <input value={item.value} onChange={(event) => updateAttribute(index, { value: event.target.value })} />}</label><button type="button" className="text-button danger-text" onClick={() => setProductForm((form) => ({ ...form, attributeValues: form.attributeValues.filter((_, itemIndex) => itemIndex !== index) }))}>إزالة</button></div>; })}</div>
          <div className="seller-image-uploads seller-wide"><label>صور المنتج (PNG/JPEG/WebP، حتى ٨ صور لكل منتج)<input aria-label="صور المنتج" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(event) => { const incoming = Array.from(event.target.files ?? []).map((file) => ({ file, variantSku: '' })); setProductImages((current) => [...current, ...incoming].slice(0, 8)); event.currentTarget.value = ''; }} /></label>{productImages.length > 0 && <div className="seller-image-upload-list">{productImages.map((image, index) => <div className="seller-image-upload-row" key={`${image.file.name}-${index}`}><span>{image.file.name}</span>{productForm.productType === 'variable' && <label>ربط الصورة بمتغير<select aria-label={`متغير الصورة ${index + 1}`} value={image.variantSku} onChange={(event) => setProductImages((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, variantSku: event.target.value } : item))}><option value="">صورة عامة للمنتج</option>{productForm.variants.filter((variant) => variant.sku.trim()).map((variant, variantIndex) => <option key={variant.id ?? variantIndex} value={variant.sku}>متغير · {variant.sku}</option>)}</select></label>}<button type="button" className="text-button danger-text" aria-label={`إزالة الصورة ${image.file.name}`} onClick={() => setProductImages((current) => current.filter((_, itemIndex) => itemIndex !== index))}>إزالة</button></div>)}</div>}</div>
          <div className="seller-form-actions seller-wide"><button className="button" disabled={busy}>{busy ? 'جارٍ الحفظ…' : editingId ? 'حفظ التعديلات' : 'حفظ كمسودة'}</button></div>
        </form>
      </section>

      <section className="seller-panel"><div className="seller-section-head"><div><span className="eyebrow">منتجات المتجر</span><h2>المنتجات ({productTotal})</h2></div></div><div className="seller-product-filters"><label>بحث<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="اسم المنتج أو رابطه" /></label><label>الحالة<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">كل الحالات</option>{Object.entries(PRODUCT_STATUS_LABELS).map(([status, label]) => <option key={status} value={status}>{label}</option>)}</select></label></div>
        {products.length === 0 ? <div className="seller-empty"><strong>لا توجد منتجات مطابقة</strong><p>أنشئ مسودة منتج، ثم أرسلها للمراجعة الإدارية قبل النشر.</p></div> : <div className="seller-products-list">{products.map((product) => <article className="seller-product-row" key={product.id}><div className="seller-product-image">{product.images?.[0]?.path ? <img src={`/${product.images[0].path}`} alt="" /> : <span aria-hidden="true">M</span>}</div><div className="seller-product-info"><h3>{product.title}</h3><p dir="ltr">{product.slug} · {product.productType === 'variable' ? 'متغير' : 'بسيط'} · {product.variants.length} خيار</p><span className={`seller-status-badge product-${product.editorialStatus}`}>{PRODUCT_STATUS_LABELS[product.editorialStatus] ?? product.editorialStatus}</span>{product.reviewNote && <small className="seller-rejection-note">سبب الرفض: {product.reviewNote}</small>}</div><div className="seller-product-actions"><button className="button button-outline" type="button" onClick={() => void editProduct(product)}>تعديل</button>{['draft', 'rejected', 'archived'].includes(product.editorialStatus) && <button className="button" type="button" disabled={busy || !['approved', 'selling_enabled', 'on_hold'].includes(dashboard.store.status)} onClick={() => void productAction(product, 'publish')}>إرسال للمراجعة</button>}{product.editorialStatus !== 'archived' && <button className="button button-outline" type="button" disabled={busy} onClick={() => void productAction(product, 'archive')}>أرشفة</button>}</div></article>)}</div>}
      </section>
      <section className="seller-panel seller-inquiries"><div className="seller-section-head"><div><span className="eyebrow">تواصل مباشر</span><h2>سجل بدء التواصل</h2></div></div><VendorInquiries /></section>
    </>}
  </main>;
}

function VendorInquiries() {
  const [rows, setRows] = useState<Array<{ id: string; product: { title: string; slug: string }; channelType: string; createdAt: string; deliveryStatus: 'unknown' }>>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { let active = true; api<{ inquiries: typeof rows }>('GET', '/api/vendor/inquiries?limit=20').then((result) => active && setRows(result.inquiries)).catch(() => active && setRows([])).finally(() => active && setLoading(false)); return () => { active = false; }; }, []);
  if (loading) return <p role="status">جارٍ تحميل سجلات التواصل…</p>;
  if (!rows.length) return <p className="muted">لا توجد أحداث بدء تواصل مسجلة بعد.</p>;
  return <><p className="muted small">سجلات النقر لفتح قناة خارجية فقط؛ لا تثبت إرسال الرسالة أو وصولها أو إتمام بيع.</p><div className="seller-inquiry-list">{rows.map((row) => <article key={row.id}><Link to={`/products/${row.product.slug}`}>{row.product.title}</Link><span>{CHANNEL_LABELS[row.channelType] ?? row.channelType}</span><time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString('ar-SA')}</time><small>الإرسال غير معلوم</small></article>)}</div></>;
}
