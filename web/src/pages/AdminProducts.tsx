import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { api, RequestError } from '../api';
import { majorToMinor, minorToMajor, slugFromTitle } from '../lib/product-input';
import { formatNumber } from '../lib/catalog';
import { namedColorSwatch } from '../lib/color-swatch';

const mediaSrc = (p?: string | null) => (!p ? '' : p.startsWith('/') || p.startsWith('http://') || p.startsWith('https://') ? p : `/${p}`);

interface Lookup { id: string; name: string; slug: string; imagePath?: string | null; logoPath?: string | null; symbol?: string }
interface AttributeLookup extends Lookup { valueType: 'text' | 'number' | 'boolean' | 'select'; options: string[]; displayType: 'select' | 'buttons' | 'color' | 'image'; showOnProduct: boolean; useInFilters: boolean; useInVariants: boolean; swatchSize: string; optionMetadata: Record<string, { colorHex?: string; imagePath?: string }>; categoryIds: string[] }
interface StoreLookup { id: string; name: string; slug: string; status: string }
interface VariantForm { id?: string; sku: string; color: string; size: string; priceMajor: string; stockOnHand: string; attributeValues: Record<string, string> }
type ImageRecord = { id: string; path: string; position: number; colorValue?: string | null; variantId?: string | null };
interface ProductForm {
  storeId: string; title: string; slug: string; description: string; categoryId: string; brandId: string; unitId: string;
  productType: 'simple' | 'variable'; showPrice: boolean; availabilityState: 'available' | 'unavailable_hidden' | 'coming_soon';
  editorialStatus: 'draft' | 'published' | 'archived'; variants: VariantForm[]; attributeValues: Record<string, string[]>; images: ImageRecord[];
}
type AdminProduct = Omit<ProductForm, 'variants'> & {
  id: string; updatedAt: string; store: StoreLookup; categoryName: string | null; brandName: string | null;
  variants: Array<{ id: string; sku: string; color: string | null; size: string | null; priceMinor: number; stockOnHand: number | null; attributeValues?: Array<{ attributeId: string; value: string }> }>;
};

const newVariant = (): VariantForm => ({ sku: '', color: '', size: '', priceMajor: '0.00', stockOnHand: '', attributeValues: {} });

const newProduct = (): ProductForm => ({
  storeId: '', title: '', slug: '', description: '', categoryId: '', brandId: '', unitId: '',
  productType: 'simple', showPrice: true, availabilityState: 'available', editorialStatus: 'draft',
  variants: [newVariant()], attributeValues: {}, images: [],
});

async function uploadFile(url: string, file: File) {
  const formData = new FormData();
  formData.append('file', file);
  const response = await fetch(url, { method: 'POST', credentials: 'same-origin', body: formData });
  const result = await response.json().catch(() => null) as { error?: { message?: string } } | null;
  if (!response.ok) throw new Error(result?.error?.message ?? `تعذر رفع الملف (${response.status}).`);
}

export default function AdminProducts() {
  const [rows, setRows] = useState<AdminProduct[]>([]);
  const [categories, setCategories] = useState<Lookup[]>([]);
  const [brands, setBrands] = useState<Lookup[]>([]);
  const [units, setUnits] = useState<Lookup[]>([]);
  const [stores, setStores] = useState<StoreLookup[]>([]);
  const [attributes, setAttributes] = useState<AttributeLookup[]>([]);
  const [availabilityMode, setAvailabilityMode] = useState('catalog');
  const [currency, setCurrency] = useState('SAR');
  const [bulkPriceMajor, setBulkPriceMajor] = useState('');
  const [bulkStockOnHand, setBulkStockOnHand] = useState('');
  const [form, setForm] = useState<ProductForm>(newProduct());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'details' | 'options' | 'media'>('details');
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageColorValue, setImageColorValue] = useState('');
  const [imageVariantId, setImageVariantId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  const params = useMemo(() => {
    const search = new URLSearchParams();
    if (appliedQuery) search.set('q', appliedQuery);
    if (statusFilter) search.set('editorialStatus', statusFilter);
    if (brandFilter) search.set('brand', brandFilter);
    return search.toString();
  }, [appliedQuery, statusFilter, brandFilter]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      api<{ products: AdminProduct[] }>('GET', `/api/admin/products${params ? `?${params}` : ''}`),
      api<{ categories: Lookup[] }>('GET', '/api/admin/categories'),
      api<{ brands: Lookup[] }>('GET', '/api/admin/brands'),
      api<{ units: Lookup[] }>('GET', '/api/admin/units'),
      api<{ stores: StoreLookup[] }>('GET', '/api/admin/stores'),
      api<{ attributes: AttributeLookup[] }>('GET', '/api/admin/attributes'),
      api<{ profile: { availabilityMode: string; currency: string } }>('GET', '/api/profile'),
    ]).then(([productResult, categoryResult, brandResult, unitResult, storeResult, attributeResult, profileResult]) => {
      if (!active) return;
      setRows(productResult.products);
      setCategories(categoryResult.categories);
      setBrands(brandResult.brands);
      setUnits(unitResult.units);
      setStores(storeResult.stores);
      setAttributes(attributeResult.attributes);
      setAvailabilityMode(profileResult.profile.availabilityMode);
      setCurrency(profileResult.profile.currency);
      setError(null);
    }).catch((cause: Error) => active && setError(cause.message || 'تعذر تحميل الكتالوج الإداري.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [params, reload]);

  const loadProduct = useCallback(async (id: string) => {
    setError(null);
    setNotice(null);
    try {
      const result = await api<{ product: AdminProduct & { attributeValues: Array<{ attributeId: string; value: string }> } }>('GET', `/api/admin/products/${id}`);
      const product = result.product;
      const values = product.attributeValues.reduce<Record<string, string[]>>((result, item) => { (result[item.attributeId] ??= []).push(item.value); return result; }, {});
      setSelectedId(id);
      setImageColorValue('');
      setActiveTab('details');
      setForm({
        storeId: product.storeId, title: product.title, slug: product.slug, description: product.description,
        categoryId: product.categoryId ?? '', brandId: product.brandId ?? '', unitId: product.unitId ?? '',
        productType: product.productType, showPrice: product.showPrice, availabilityState: product.availabilityState,
        editorialStatus: product.editorialStatus, variants: product.variants.map((variant) => ({
          id: variant.id, sku: variant.sku, color: variant.color ?? '', size: variant.size ?? '', priceMajor: minorToMajor(variant.priceMinor),
          stockOnHand: variant.stockOnHand === null ? '' : String(variant.stockOnHand),
          attributeValues: Object.fromEntries((variant.attributeValues ?? []).map((item) => [item.attributeId, item.value])),
        })), attributeValues: values, images: product.images,
      });
    } catch (cause) { setError((cause as Error).message || 'تعذر تحميل المنتج.'); }
  }, []);

  function updateForm<K extends keyof ProductForm>(key: K, value: ProductForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function generateVariantCombinations() {
    const dimensions = attributes.filter((attribute) => attribute.useInVariants && (form.attributeValues[attribute.id]?.length ?? 0) > 0);
    if (!dimensions.length) { setError('اختر قيماً لسمة واحدة على الأقل، وفعّل استخدامها في المتغيرات.'); return; }
    const combinations = dimensions.reduce<Array<Record<string, string>>>((all, attribute) => all.flatMap((current) => (form.attributeValues[attribute.id] ?? []).map((value) => ({ ...current, [attribute.id]: value }))), [{}]);
    if (combinations.length < 2) { setError('يلزم توليد تركيبتين مختلفتين على الأقل للمنتج المتغير.'); return; }
    if (combinations.length > 20) { setError(`تنتج السمات ${combinations.length} تركيبة. قلّل القيم إلى 20 تركيبة أو أقل.`); return; }
    const base = form.variants[0] ?? newVariant();
    const prefix = slugFromTitle(form.title) || 'variant';
    const generated = combinations.map((combination, index) => {
      const colorEntry = dimensions.find((attribute) => attribute.slug === 'color');
      const sizeEntry = dimensions.find((attribute) => attribute.slug === 'size');
      return { ...newVariant(), sku: `${prefix}-${index + 1}`.slice(0, 64), color: colorEntry ? combination[colorEntry.id] ?? '' : '', size: sizeEntry ? combination[sizeEntry.id] ?? '' : '', priceMajor: base.priceMajor, stockOnHand: base.stockOnHand, attributeValues: combination };
    });
    updateForm('productType', 'variable');
    updateForm('variants', generated);
    setError(null); setNotice(`وُلّدت ${generated.length} تركيبة من القيم المختارة. احذف أي تركيبة غير مطلوبة أو عدّلها قبل الحفظ.`);
  }
  function applyBulkVariantEdit() {
    if (!bulkPriceMajor && !(availabilityMode === 'quantity' && bulkStockOnHand !== '')) { setError('أدخل سعراً أو كمية لتطبيق التعديل الجماعي.'); return; }
    setForm((current) => ({ ...current, variants: current.variants.map((variant) => ({ ...variant, ...(bulkPriceMajor ? { priceMajor: bulkPriceMajor } : {}), ...(availabilityMode === 'quantity' && bulkStockOnHand !== '' ? { stockOnHand: bulkStockOnHand } : {}) })) }));
    setNotice('طُبّق التعديل الجماعي على المتغيرات الظاهرة.'); setError(null);
  }

  function changeType(type: 'simple' | 'variable') {
    setForm((current) => ({
      ...current,
      productType: type,
      variants: type === 'simple' ? [current.variants[0] ?? newVariant()] : current.variants.length >= 2 ? current.variants : [...current.variants, newVariant()],
    }));
  }

  function updateVariant(index: number, key: keyof VariantForm, value: string) {
    setForm((current) => ({ ...current, variants: current.variants.map((variant, i) => i === index ? { ...variant, [key]: value } : variant) }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(null); setNotice(null);
    try {
      const payload = {
        storeId: form.storeId, title: form.title.trim(), slug: form.slug.trim() || slugFromTitle(form.title) || undefined,
        description: form.description, categoryId: form.categoryId || null, brandId: form.brandId || null, unitId: form.unitId || null,
        productType: form.productType, showPrice: form.showPrice, availabilityState: form.availabilityState,
        ...(!selectedId ? { editorialStatus: 'draft' as const } : {}),
        variants: form.variants.map((variant) => ({ ...(variant.id ? { id: variant.id } : {}), sku: variant.sku.trim(), color: variant.color || null, size: variant.size || null,
          priceMinor: majorToMinor(variant.priceMajor), attributeValues: Object.entries(variant.attributeValues).filter(([, value]) => value).map(([attributeId, value]) => ({ attributeId, value })), ...(availabilityMode === 'quantity' ? { stockOnHand: Number(variant.stockOnHand) } : {}) })),
        attributeValues: Object.entries(form.attributeValues).flatMap(([attributeId, values]) => values.filter(Boolean).map((value) => ({ attributeId, value }))),
      };
      const result = await api<{ product: { id: string } }>(selectedId ? 'PATCH' : 'POST', selectedId ? `/api/admin/products/${selectedId}` : '/api/admin/products', payload);
      const id = selectedId ?? result.product.id;
      await loadProduct(id);
      setNotice('تم حفظ بيانات المنتج والخيارات بنجاح.');
      setReload((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : (cause as Error).message || 'تعذر حفظ المنتج.');
    } finally { setSaving(false); }
  }

  async function setEditorialStatus(status: ProductForm['editorialStatus']) {
    if (!selectedId) return;
    setError(null); setNotice(null);
    try {
      await api('PATCH', `/api/admin/products/${selectedId}`, { editorialStatus: status });
      updateForm('editorialStatus', status);
      setNotice(status === 'published' ? 'تم نشر المنتج.' : status === 'archived' ? 'تمت أرشفة المنتج وإخفاؤه من الكتالوج العام.' : 'أُعيد المنتج إلى المسودات.');
      setReload((value) => value + 1);
    } catch (cause) { setError((cause as Error).message || 'تعذر تغيير حالة المنتج.'); }
  }

  async function deleteProduct() {
    if (!selectedId || !window.confirm('سيتم الحذف نهائياً بعد الأرشفة. هل تريد المتابعة؟')) return;
    try {
      await api<void>('DELETE', `/api/admin/products/${selectedId}`);
      setSelectedId(null); setForm(newProduct()); setNotice('تم حذف المنتج المؤرشف.'); setReload((value) => value + 1);
    } catch (cause) { setError((cause as Error).message || 'تعذر حذف المنتج.'); }
  }

  async function uploadProductImage(file?: File) {
    if (!selectedId || !file) return;
    setUploadingImage(true);
    setError(null);
    setNotice(null);
    try {
      const params = new URLSearchParams();
      if (imageColorValue) params.set('colorValue', imageColorValue);
      if (imageVariantId) params.set('variantId', imageVariantId);
      const imageQuery = params.size ? `?${params.toString()}` : '';
      await uploadFile(`/api/admin/products/${selectedId}/images${imageQuery}`, file);
      await loadProduct(selectedId);
      setActiveTab('media');
      setNotice('تمت إضافة الصورة إلى المعرض.');
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'تعذر رفع الصورة. تحقق من نوع الملف وحجمه ثم حاول مرة أخرى.');
    } finally {
      setUploadingImage(false);
    }
  }

  async function deleteImage(imageId: string) {
    if (!selectedId || !window.confirm('حذف هذه الصورة من المعرض؟')) return;
    try {
      await api<void>('DELETE', `/api/admin/images/${imageId}`);
      await loadProduct(selectedId);
      setActiveTab('media');
      setNotice('حُذفت الصورة.');
    } catch (cause) { setError((cause as Error).message || 'تعذر حذف الصورة.'); }
  }

  return (
    <div className="admin-products-page">
      <div className="admin-page-intro"><div><span className="eyebrow">إدارة الكتالوج</span><h1>المنتجات</h1><p>إدارة المنتجات والخيارات والصور وحالات النشر من مكان واحد.</p></div><Link className="button button-outline" to="/products">عرض السوق</Link></div>
      {error && <p className="error" role="alert">{error}</p>}{notice && <p className="success" role="status">{notice}</p>}
      <div className="admin-product-workspace">
        <section className="admin-product-list" aria-label="قائمة المنتجات">
          <div className="admin-list-heading"><div><span className="eyebrow">كتالوج السوق</span><h2>قائمة المنتجات</h2><p>اختر منتجاً لعرض بياناته وتحديثها.</p></div><span className="admin-count-pill">{loading ? '…' : `${formatNumber(rows.length)} منتج`}</span></div>
          <div className="admin-product-toolbar">
            <form className="admin-search" onSubmit={(event) => { event.preventDefault(); setAppliedQuery(query.trim()); }}>
              <label className="sr-only" htmlFor="admin-product-search">ابحث عن منتج</label><input id="admin-product-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="بحث بالاسم أو الرابط" />
              <button className="button button-outline" type="submit">بحث</button>
            </form>
            <select aria-label="فلترة الحالة التحريرية" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">كل الحالات</option><option value="draft">مسودة</option><option value="published">منشور</option><option value="archived">مؤرشف</option></select>
            <select aria-label="فلترة العلامة التجارية" value={brandFilter} onChange={(event) => setBrandFilter(event.target.value)}><option value="">كل العلامات</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select>
            <button className="button" type="button" onClick={() => { setSelectedId(null); setForm(newProduct()); setActiveTab('details'); setError(null); setNotice(null); }}>منتج جديد</button>
          </div>
          {loading ? <div className="admin-list-skeleton" role="status" aria-label="جارٍ تحميل المنتجات"><span /><span /><span /><span /></div> : rows.length === 0 ? <div className="empty-state compact-empty"><strong>لا توجد منتجات مطابقة</strong><p>غيّر البحث أو أضف منتجاً جديداً.</p></div> : <div className="admin-product-table-wrap"><table className="table admin-product-table"><thead><tr><th>المنتج</th><th>النوع</th><th>التصنيف / العلامة</th><th>الحالة</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id} className={selectedId === row.id ? 'selected' : ''}><td><button className="admin-product-select" type="button" onClick={() => void loadProduct(row.id)}><strong>{row.title}</strong><small dir="ltr">{row.slug}</small></button></td><td>{row.productType === 'variable' ? 'متغير' : 'بسيط'}</td><td>{row.categoryName ?? '—'}{row.brandName ? ` · ${row.brandName}` : ''}</td><td>{row.editorialStatus === 'published' ? 'منشور' : row.editorialStatus === 'archived' ? 'مؤرشف' : 'مسودة'}</td></tr>)}</tbody></table></div>}
        </section>

        <form className="admin-product-form" onSubmit={(event) => void save(event)}>
          <div className="admin-form-heading"><div><span className="eyebrow">{selectedId ? 'تحديث بيانات المنتج' : 'إنشاء سجل جديد'}</span><h2>{selectedId ? form.title || 'تعديل المنتج' : 'منتج جديد'}</h2></div>{selectedId && form.slug && form.editorialStatus === 'published' && <Link className="text-button" to={`/products/${form.slug}`} target="_blank">فتح الصفحة العامة ↗</Link>}</div>
          <div className="admin-form-tabs" role="tablist" aria-label="أقسام بيانات المنتج">
            {[['details', 'البيانات الأساسية', '◇'], ['options', 'المتغيرات والسمات', '⌘'], ['media', 'الصور', '▧']].map(([tab, label, icon]) => <button id={`admin-product-tab-${tab}`} key={tab} type="button" role="tab" aria-selected={activeTab === tab} tabIndex={activeTab === tab ? 0 : -1} className={activeTab === tab ? 'is-active' : ''} onKeyDown={(event) => { const tabs = ['details', 'options', 'media'] as const; const currentIndex = tabs.indexOf(tab as typeof tabs[number]); const direction = document.documentElement.dir === 'rtl' ? -1 : 1; const nextIndex = event.key === 'ArrowRight' ? (currentIndex + direction + tabs.length) % tabs.length : event.key === 'ArrowLeft' ? (currentIndex - direction + tabs.length) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1; if (nextIndex >= 0) { const nextTab = tabs[nextIndex]!; event.preventDefault(); setActiveTab(nextTab); document.getElementById(`admin-product-tab-${nextTab}`)?.focus(); } }} onClick={() => setActiveTab(tab as 'details' | 'options' | 'media')}><span className="admin-tab-icon" aria-hidden="true">{icon}</span><span>{label}</span></button>)}
          </div>
          {activeTab === 'details' && <div id="admin-product-panel-details" role="tabpanel" aria-labelledby="admin-product-tab-details" tabIndex={0}>
            <div className="admin-form-grid">
              <label>اسم المنتج<input required minLength={2} maxLength={160} value={form.title} onChange={(event) => updateForm('title', event.target.value)} /></label>
              <label>الرابط اللاتيني (اختياري)<input dir="ltr" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={form.slug} onChange={(event) => updateForm('slug', event.target.value)} placeholder={form.title ? slugFromTitle(form.title) || 'ينشأ تلقائياً عند الحفظ' : 'ينشأ تلقائياً عند الحفظ'} /><small>يُنشأ من اسم المنتج عند تركه فارغاً؛ يمكن تعديله قبل الحفظ.</small></label>
              <label>متجر مؤهّل للنشر<select required value={form.storeId} onChange={(event) => updateForm('storeId', event.target.value)}><option value="">اختر متجراً مفعّلاً</option>{stores.filter((store) => store.status === 'selling_enabled' || store.id === form.storeId).map((store) => <option key={store.id} value={store.id}>{store.name} · {store.status === 'selling_enabled' ? 'مفعّل' : store.status}</option>)}</select><small>{stores.some((store) => store.status === 'selling_enabled') ? 'تظهر هنا المتاجر المعتمدة والمفعّلة فقط.' : 'لا يوجد متجر مفعّل. أضف بائعاً واعتمد متجره من إدارة البائعين والمتاجر.'}</small></label>
              <label>التصنيف<select value={form.categoryId} onChange={(event) => updateForm('categoryId', event.target.value)}><option value="">دون تصنيف</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
              <label>العلامة التجارية<select value={form.brandId} onChange={(event) => updateForm('brandId', event.target.value)}><option value="">دون علامة</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>
              <label>وحدة القياس<select value={form.unitId} onChange={(event) => updateForm('unitId', event.target.value)}><option value="">غير محددة</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} ({unit.symbol})</option>)}</select></label>
              <label>التوفر<select value={form.availabilityState} onChange={(event) => updateForm('availabilityState', event.target.value as ProductForm['availabilityState'])}><option value="available">متاح</option><option value="coming_soon">قادم قريباً</option><option value="unavailable_hidden">غير متاح ومخفي</option></select></label>
              <div className="admin-status-summary"><span>حالة النشر</span><strong>{form.editorialStatus === 'published' ? 'منشور' : form.editorialStatus === 'archived' ? 'مؤرشف' : 'مسودة'}</strong></div>
            </div>
            <label>الوصف<textarea rows={4} maxLength={5000} value={form.description} onChange={(event) => updateForm('description', event.target.value)} /></label>
            <label className="admin-checkbox"><input type="checkbox" checked={form.showPrice} onChange={(event) => updateForm('showPrice', event.target.checked)} /> إظهار الأسعار في السوق العام</label>
          </div>}
          {activeTab === 'options' && <div id="admin-product-panel-options" role="tabpanel" aria-labelledby="admin-product-tab-options" tabIndex={0}>
            <div className="admin-product-switches"><fieldset><legend>نوع المنتج</legend><label><input type="radio" checked={form.productType === 'simple'} onChange={() => changeType('simple')} /> بسيط (خيار واحد)</label><label><input type="radio" checked={form.productType === 'variable'} onChange={() => changeType('variable')} /> متغير (خياران أو أكثر)</label></fieldset></div>
            <section className="admin-variant-editor"><div className="section-heading"><h3>{form.productType === 'variable' ? 'خيارات المنتج وأسعارها' : 'سعر المنتج ورمزه'}</h3><div className="button-row">{form.productType === 'variable' && <><button className="button button-outline" type="button" onClick={generateVariantCombinations}>توليد التركيبات من السمات</button><button className="button button-outline" type="button" onClick={() => updateForm('variants', [...form.variants, newVariant()])}>إضافة متغير</button></>}</div></div>
              {form.productType === 'variable' && <div className="admin-form-grid"><label>تعديل جماعي للسعر ({currency})<input type="text" inputMode="decimal" value={bulkPriceMajor} onChange={(event) => setBulkPriceMajor(event.target.value)} placeholder="اتركه فارغاً لعدم التغيير" /></label>{availabilityMode === 'quantity' && <label>تعديل جماعي للمخزون<input type="number" min="0" step="1" value={bulkStockOnHand} onChange={(event) => setBulkStockOnHand(event.target.value)} placeholder="اتركه فارغاً لعدم التغيير" /></label>}<button className="button button-outline" type="button" onClick={applyBulkVariantEdit}>تطبيق على جميع التركيبات</button></div>}
              {form.variants.map((variant, index) => <div className="admin-variant-row" key={index}>
                <label>رمز SKU<input required maxLength={64} dir="ltr" value={variant.sku} onChange={(event) => updateVariant(index, 'sku', event.target.value)} /></label>
                {form.productType === 'variable' && <>
                  <label>اللون (اختياري)<input value={variant.color} onChange={(event) => updateVariant(index, 'color', event.target.value)} /></label>
                  <label>المقاس (اختياري)<input value={variant.size} onChange={(event) => updateVariant(index, 'size', event.target.value)} /></label>
                  {attributes.filter((attribute) => attribute.useInVariants && (!form.categoryId || !attribute.categoryIds.length || attribute.categoryIds.includes(form.categoryId))).map((attribute) => <label key={attribute.id}>{attribute.name}<select value={variant.attributeValues[attribute.id] ?? ''} onChange={(event) => setForm((current) => ({ ...current, variants: current.variants.map((item, itemIndex) => itemIndex === index ? { ...item, attributeValues: { ...item.attributeValues, [attribute.id]: event.target.value } } : item) }))}><option value="">اختر {attribute.name}</option>{(form.attributeValues[attribute.id] ?? []).map((value) => <option key={value} value={value}>{value}</option>)}</select></label>)}
                </>}
                <label>السعر ({currency})<input required type="text" inputMode="decimal" pattern="[0-9]+(?:\.[0-9]{1,2})?" dir="ltr" placeholder="125.50" value={variant.priceMajor} onChange={(event) => updateVariant(index, 'priceMajor', event.target.value)} /><small>أدخل المبلغ الرئيسي؛ يُحوّل بدقة إلى أصغر وحدة دون حساب عشري عائم.</small></label>
                {availabilityMode === 'quantity' && <label>المخزون الأولي<input required type="number" min="0" step="1" value={variant.stockOnHand} onChange={(event) => updateVariant(index, 'stockOnHand', event.target.value)} /></label>}
                {form.productType === 'variable' && form.variants.length > 2 && <button className="button button-danger" type="button" onClick={() => updateForm('variants', form.variants.filter((_, i) => i !== index))}>حذف المتغير</button>}
              </div>)}
              <p className="muted small">يُعرض السعر بنطاق المتغيرات عند إظهاره. إخفاء السعر يغيّر طريقة عرضه للمتسوقين فقط.</p>
            </section>
            {attributes.length > 0 ? <section className="admin-attribute-editor"><h3>السمات والقيم</h3><p className="muted small">اختر عدة قيم عند الحاجة؛ السمات المخصصة لهذا التصنيف فقط ظاهرة هنا.</p><div className="admin-form-grid">{attributes.filter((attribute) => !form.categoryId || !attribute.categoryIds.length || attribute.categoryIds.includes(form.categoryId)).map((attribute) => {
              const selectedValues = form.attributeValues[attribute.id] ?? [];
              const selectMany = (value: string, checked: boolean) => updateForm('attributeValues', { ...form.attributeValues, [attribute.id]: checked ? [...new Set([...selectedValues, value])] : selectedValues.filter((item) => item !== value) });
              return <fieldset className="admin-attribute-values" key={attribute.id}><legend>{attribute.name}{attribute.useInVariants ? ' · يُستخدم في المتغيرات' : ''}{attribute.useInFilters ? ' · قابل للفلترة' : ''}</legend>
                {attribute.valueType === 'select' && (attribute.displayType === 'buttons' || attribute.displayType === 'color' || attribute.displayType === 'image') ? <div className={`attribute-option-picker swatch-${attribute.swatchSize}`}>{attribute.options.map((value) => <label className={`attribute-option${selectedValues.includes(value) ? ' is-selected' : ''}`} key={value}><input type="checkbox" checked={selectedValues.includes(value)} onChange={(event) => selectMany(value, event.target.checked)} />{attribute.displayType === 'color' && <i className="attribute-color-swatch" style={{ backgroundColor: attribute.optionMetadata[value]?.colorHex ?? namedColorSwatch(value) ?? '#dddddd' }} />}{attribute.displayType === 'image' && attribute.optionMetadata[value]?.imagePath && <img src={mediaSrc(attribute.optionMetadata[value]!.imagePath)} alt="" />}{value}</label>)}</div>
                  : attribute.valueType === 'select' ? <select multiple value={selectedValues} aria-label={`${attribute.name} — اختر عدة قيم`} onChange={(event) => updateForm('attributeValues', { ...form.attributeValues, [attribute.id]: Array.from(event.currentTarget.selectedOptions, (option) => option.value) })}>{attribute.options.map((value) => <option key={value} value={value}>{value}</option>)}</select>
                    : attribute.valueType === 'boolean' ? <select value={selectedValues[0] ?? ''} onChange={(event) => updateForm('attributeValues', { ...form.attributeValues, [attribute.id]: event.target.value ? [event.target.value] : [] })}><option value="">—</option><option value="true">نعم</option><option value="false">لا</option></select>
                      : <input type={attribute.valueType === 'number' ? 'number' : 'text'} value={selectedValues.join(', ')} onChange={(event) => updateForm('attributeValues', { ...form.attributeValues, [attribute.id]: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) })} placeholder="اكتب القيم وافصل بينها بفاصلة" />}
              </fieldset>;
            })}</div></section> : <p className="muted">أنشئ سمات من صفحة إدارة السمات لتظهر هنا.</p>}
          </div>}
          {activeTab === 'media' && <div id="admin-product-panel-media" role="tabpanel" aria-labelledby="admin-product-tab-media" tabIndex={0}>{selectedId ? <section className="admin-media-editor"><div className="section-heading"><div><h3>معرض صور المنتج</h3><p className="muted small">حتى 8 صور بصيغ PNG أو JPEG أو WebP، بحد أقصى 5 ميغابايت للصورة.</p></div><span className="media-count">{formatNumber(form.images.length)} / 8 صور</span></div>
            {attributes.find((attribute) => attribute.slug === 'color' && attribute.useInVariants) && <label className="form-field">ربط الصورة باللون<select value={imageColorValue} onChange={(event) => setImageColorValue(event.target.value)}><option value="">صورة عامة لكل الألوان</option>{(form.attributeValues[attributes.find((attribute) => attribute.slug === 'color')!.id] ?? []).map((color) => <option key={color} value={color}>{color}</option>)}{form.variants.map((variant) => variant.color).filter((color): color is string => Boolean(color) && !form.attributeValues[attributes.find((attribute) => attribute.slug === 'color')!.id]?.includes(color!)).map((color) => <option key={color} value={color}>{color}</option>)}</select><small>تُعرض الصور المرتبطة باللون عند اختياره.</small></label>}
            {form.productType === 'variable' && <label className="form-field">ربط الصورة بتركيبة محددة<select value={imageVariantId} onChange={(event) => setImageVariantId(event.target.value)}><option value="">لا تربطها بتركيبة</option>{form.variants.filter((variant) => variant.id).map((variant) => <option key={variant.id} value={variant.id}>{variant.sku} · {[variant.color, variant.size].filter(Boolean).join(' / ')}</option>)}</select><small>عند توفر صور للتركيبة المختارة، تعرضها صفحة المنتج أولاً.</small></label>}
            <label className={`media-upload-zone${uploadingImage || form.images.length >= 8 ? ' is-disabled' : ''}`}>
              <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploadingImage || form.images.length >= 8} onChange={(event) => { void uploadProductImage(event.target.files?.[0]); event.currentTarget.value = ''; }} />
              <span className="media-upload-icon" aria-hidden="true">↑</span>
              <strong>{uploadingImage ? 'جارٍ رفع الصورة…' : form.images.length >= 8 ? 'اكتمل عدد الصور المسموح' : 'اختر صورة لإضافتها إلى المعرض'}</strong>
              <small>{uploadingImage ? 'يرجى الانتظار حتى يكتمل الرفع.' : 'اضغط هنا لاختيار صورة من جهازك'}</small>
            </label>
            <div className="admin-media-grid">{form.images.map((image, index) => <figure key={image.id}><img src={`/${image.path}`} alt={`صورة المنتج ${formatNumber(index + 1)}`} /><figcaption>الصورة {formatNumber(index + 1)}{image.colorValue ? ` · ${image.colorValue}` : ' · عامة'}</figcaption><button className="button button-danger" type="button" onClick={() => void deleteImage(image.id)}>حذف الصورة</button></figure>)}</div>
            {form.images.length === 0 && <p className="muted media-empty-note">لم تُضف صور بعد. ابدأ برفع الصورة الرئيسية للمنتج.</p>}
          </section> : <div className="empty-state"><strong>احفظ المنتج أولاً</strong><p>بعد إنشاء المنتج، يمكنك إضافة صورته الرئيسية وبقية صور المعرض هنا.</p><button className="button button-outline" type="button" onClick={() => setActiveTab('details')}>إكمال البيانات الأساسية</button></div>}</div>}
          <div className="btn-row admin-product-actions"><button className="button" type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ…' : 'حفظ المنتج'}</button>{selectedId && form.editorialStatus === 'draft' && <button className="button button-outline" type="button" onClick={() => void setEditorialStatus('published')}>نشر</button>}{selectedId && form.editorialStatus === 'published' && <button className="button button-outline" type="button" onClick={() => void setEditorialStatus('archived')}>أرشفة</button>}{selectedId && form.editorialStatus === 'archived' && <><button className="button button-outline" type="button" onClick={() => void setEditorialStatus('published')}>استعادة ونشر</button><button className="button button-danger" type="button" onClick={() => void deleteProduct()}>حذف نهائي</button></>}</div>
          {selectedId && <p className="muted small">النشر والأرشفة يغيّران الحالة فقط ولا يحفظان تعديلات النموذج؛ اضغط «حفظ المنتج» أولاً. الأرشفة لا تتطلب استبدال المتغيرات.</p>}
        </form>
      </div>
    </div>
  );
}
