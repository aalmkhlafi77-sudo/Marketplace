import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { api, RequestError } from '../api';
import { descendantCategoryIds, flattenCategoryTree } from '../lib/category-tree';
import { formatNumber } from '../lib/catalog';

type CatalogKind = 'categories' | 'brands' | 'attributes' | 'units';
type SharedRow = { id: string; name: string; slug: string };
type CategoryRow = SharedRow & { parentId: string | null; icon: string | null; imagePath: string | null; position: number };
type BrandRow = SharedRow & { logoPath: string | null };
type AttributeRow = SharedRow & { valueType: 'text' | 'number' | 'boolean' | 'select'; options: string[]; displayType: 'select' | 'buttons' | 'color' | 'image'; showOnProduct: boolean; useInFilters: boolean; useInVariants: boolean; swatchSize: 'small' | 'medium' | 'large'; optionMetadata: Record<string, { colorHex?: string; imagePath?: string }>; categoryIds: string[] };
type UnitRow = SharedRow & { symbol: string };
type ResourceRow = CategoryRow | BrandRow | AttributeRow | UnitRow;

const config: Record<CatalogKind, { label: string; endpoint: string; singular: string }> = {
  categories: { label: 'التصنيفات', endpoint: '/api/admin/categories', singular: 'تصنيف' },
  brands: { label: 'العلامات التجارية', endpoint: '/api/admin/brands', singular: 'علامة تجارية' },
  attributes: { label: 'السمات', endpoint: '/api/admin/attributes', singular: 'سمة' },
  units: { label: 'وحدات القياس', endpoint: '/api/admin/units', singular: 'وحدة قياس' },
};

function emptyForm(kind: CatalogKind): Record<string, string> {
  if (kind === 'categories') return { name: '', slug: '', parentId: '', icon: '', position: '0' };
  if (kind === 'brands') return { name: '', slug: '' };
  if (kind === 'attributes') return { name: '', slug: '', valueType: 'select', options: '', displayType: 'select', showOnProduct: 'true', useInFilters: 'true', useInVariants: 'false', swatchSize: 'medium', categoryIds: '', optionMetadata: '' };
  return { name: '', slug: '', symbol: '' };
}

function rowForm(kind: CatalogKind, row: ResourceRow): Record<string, string> {
  if (kind === 'categories') {
    const category = row as CategoryRow;
    return { name: category.name, slug: category.slug, parentId: category.parentId ?? '', icon: category.icon ?? '', position: String(category.position ?? 0) };
  }
  if (kind === 'brands') return { name: row.name, slug: row.slug };
  if (kind === 'attributes') {
    const attribute = row as AttributeRow;
    return { name: attribute.name, slug: attribute.slug, valueType: attribute.valueType, options: attribute.options.join('\n'), displayType: attribute.displayType, showOnProduct: String(attribute.showOnProduct), useInFilters: String(attribute.useInFilters), useInVariants: String(attribute.useInVariants), swatchSize: attribute.swatchSize, categoryIds: attribute.categoryIds.join('\n'), optionMetadata: Object.entries(attribute.optionMetadata ?? {}).map(([value, meta]) => `${value}|${meta.colorHex ?? ''}|${meta.imagePath ?? ''}`).join('\n') };
  }
  const unit = row as UnitRow;
  return { name: unit.name, slug: unit.slug, symbol: unit.symbol };
}

function field(form: Record<string, string>, key: string): string {
  return form[key] ?? '';
}

function toPayload(kind: CatalogKind, form: Record<string, string>) {
  if (kind === 'categories') return {
    name: field(form, 'name').trim(), slug: field(form, 'slug').trim(), parentId: field(form, 'parentId') || null,
    icon: field(form, 'icon').trim() || null, position: Number(field(form, 'position') || 0),
  };
  if (kind === 'brands') return { name: field(form, 'name').trim(), slug: field(form, 'slug').trim() };
  if (kind === 'attributes') return {
    name: field(form, 'name').trim(), slug: field(form, 'slug').trim(), valueType: field(form, 'valueType'),
    options: field(form, 'valueType') === 'select' ? field(form, 'options').split('\n').map((item) => item.trim()).filter(Boolean) : [],
    displayType: field(form, 'displayType'), showOnProduct: field(form, 'showOnProduct') === 'true', useInFilters: field(form, 'useInFilters') === 'true', useInVariants: field(form, 'useInVariants') === 'true', swatchSize: field(form, 'swatchSize'),
    categoryIds: field(form, 'categoryIds').split('\n').map((item) => item.trim()).filter(Boolean),
    optionMetadata: Object.fromEntries(field(form, 'optionMetadata').split('\n').map((line) => line.split('|')).filter((parts) => parts[0]?.trim()).map(([value, colorHex, imagePath]) => [value!.trim(), { ...(colorHex?.trim() ? { colorHex: colorHex.trim() } : {}), ...(imagePath?.trim() ? { imagePath: imagePath.trim() } : {}) }])),
  };
  return { name: field(form, 'name').trim(), slug: field(form, 'slug').trim(), symbol: field(form, 'symbol').trim() };
}

async function uploadImage(url: string, file: File) {
  const body = new FormData();
  body.append('file', file);
  const response = await fetch(url, { method: 'POST', credentials: 'same-origin', body });
  const result = await response.json().catch(() => null) as { error?: { message?: string }; imagePath?: string; logoPath?: string } | null;
  if (!response.ok) throw new Error(result?.error?.message ?? `تعذر رفع الملف (${response.status}).`);
  return result?.imagePath ?? result?.logoPath;
}

export default function AdminCatalogResources({ kind }: { kind: CatalogKind }) {
  const current = config[kind];
  const [rows, setRows] = useState<ResourceRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [form, setForm] = useState(() => emptyForm(kind));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [resourceQuery, setResourceQuery] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    const data = kind === 'categories'
      ? api<{ categories: CategoryRow[] }>('GET', current.endpoint).then((result) => ({ rows: result.categories, categories: result.categories }))
      : kind === 'brands'
        ? api<{ brands: BrandRow[] }>('GET', current.endpoint).then((result) => ({ rows: result.brands, categories: [] as CategoryRow[] }))
        : kind === 'attributes'
          ? Promise.all([api<{ attributes: AttributeRow[] }>('GET', current.endpoint), api<{ categories: CategoryRow[] }>('GET', '/api/admin/categories')]).then(([result, categoryResult]) => ({ rows: result.attributes, categories: categoryResult.categories }))
          : api<{ units: UnitRow[] }>('GET', current.endpoint).then((result) => ({ rows: result.units, categories: [] as CategoryRow[] }));
    data.then((result) => {
      if (!active) return;
      setRows(result.rows);
      setCategories(result.categories);
      setError(null);
    }).catch((cause: Error) => active && setError(cause.message || 'تعذر تحميل بيانات الكتالوج.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [kind, current.endpoint, reload]);

  function beginEdit(row: ResourceRow) {
    setEditingId(row.id);
    setForm(rowForm(kind, row));
    setNotice(null);
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm(kind));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const method = editingId ? 'PATCH' : 'POST';
      await api(method, editingId ? `${current.endpoint}/${editingId}` : current.endpoint, toPayload(kind, form));
      resetForm();
      setNotice(`تم حفظ ${current.singular} بنجاح.`);
      setReload((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : (cause as Error).message || 'تعذر حفظ التغييرات.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(row: ResourceRow) {
    if (!window.confirm(`هل تريد حذف «${row.name}»؟`)) return;
    setError(null);
    setNotice(null);
    try {
      await api<void>('DELETE', `${current.endpoint}/${row.id}`);
      if (editingId === row.id) resetForm();
      setNotice('تم الحذف.');
      setReload((value) => value + 1);
    } catch (cause) {
      setError((cause as Error).message || 'تعذر حذف العنصر.');
    }
  }

  async function onUpload(row: ResourceRow, file?: File, optionValue?: string) {
    if (!file) return;
    const suffix = kind === 'categories' ? 'image' : 'logo';
    try {
      const url = kind === 'attributes' && optionValue
        ? `${current.endpoint}/${row.id}/option-image?value=${encodeURIComponent(optionValue)}`
        : `${current.endpoint}/${row.id}/${suffix}`;
      const managedPath = await uploadImage(url, file);
      if (kind === 'attributes' && optionValue && managedPath) {
        const metadata = field(form, 'optionMetadata').split('\n').filter(Boolean).map((line) => line.split('|'));
        const previous = metadata.filter((parts) => parts[0]?.trim() !== optionValue).map((parts) => parts.join('|'));
        const existing = metadata.find((parts) => parts[0]?.trim() === optionValue);
        previous.push(`${optionValue}|${existing?.[1] ?? ''}|${managedPath}`);
        setForm((currentForm) => ({ ...currentForm, optionMetadata: previous.join('\n') }));
      }
      setNotice('تم رفع الصورة وربطها بنجاح.');
      setReload((value) => value + 1);
    } catch (cause) {
      setError((cause as Error).message || 'تعذر رفع الصورة.');
    }
  }

  async function removeImage(row: ResourceRow) {
    const suffix = kind === 'categories' ? 'image' : 'logo';
    if (!window.confirm('هل تريد حذف الصورة المرتبطة؟')) return;
    try {
      await api<void>('DELETE', `${current.endpoint}/${row.id}/${suffix}`);
      setNotice('تم حذف الصورة.');
      setReload((value) => value + 1);
    } catch (cause) {
      setError((cause as Error).message || 'تعذر حذف الصورة.');
    }
  }

  const categoryOptions = flattenCategoryTree(categories);
  const blockedParentIds = editingId ? descendantCategoryIds(categories, editingId) : new Set<string>();
  const displayedRows = (kind === 'categories'
    ? flattenCategoryTree(rows as CategoryRow[])
    : rows).filter((row) => [row.name, row.slug, kind === 'units' ? (row as UnitRow).symbol : '', kind === 'attributes' ? (row as AttributeRow).valueType : ''].some((value) => value.toLocaleLowerCase().includes(resourceQuery.trim().toLocaleLowerCase())));

  return (
    <div className="admin-catalog-page">
      <div className="admin-page-intro">
        <div><span className="eyebrow">إدارة الكتالوج</span><h1>{current.label}</h1><p>تظهر التغييرات مباشرة في السوق ونماذج إدارة المنتجات.</p></div>
        <Link className="button button-outline" to="/admin/products">إدارة المنتجات</Link>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      <div className="admin-resource-layout">
        <form className="admin-resource-form" onSubmit={(event) => void save(event)}>
          <h2>{editingId ? `تعديل ${current.singular}` : `إضافة ${current.singular}`}</h2>
          <label>الاسم<input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>المعرّف اللاتيني<input required minLength={2} maxLength={60} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" dir="ltr" value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value })} /><small>أحرف لاتينية صغيرة وأرقام وشرطات فقط.</small></label>
          {kind === 'categories' && <>
            <label>التصنيف الأب<select value={form.parentId} onChange={(event) => setForm({ ...form, parentId: event.target.value })}><option value="">تصنيف رئيسي</option>{categoryOptions.filter((item) => !blockedParentIds.has(item.id)).map((item) => <option key={item.id} value={item.id}>{'  '.repeat(item.depth)}{item.depth > 0 ? '— ' : ''}{item.name}</option>)}</select></label>
            <label>رمز أو أيقونة قصيرة<input maxLength={80} value={form.icon} onChange={(event) => setForm({ ...form, icon: event.target.value })} placeholder="✦ أو رمز نصي" /></label>
            <label>الترتيب<input type="number" min="0" max="10000" value={form.position} onChange={(event) => setForm({ ...form, position: event.target.value })} /></label>
          </>}
          {kind === 'attributes' && <>
            <label>نوع القيمة<select value={form.valueType} onChange={(event) => setForm({ ...form, valueType: event.target.value })}><option value="text">نص</option><option value="number">رقم</option><option value="boolean">نعم / لا</option><option value="select">قائمة قيم مركزية</option></select></label>
            {form.valueType === 'select' && <><label>القيم المعتمدة (قيمة لكل سطر)<textarea required rows={5} value={form.options} onChange={(event) => setForm({ ...form, options: event.target.value })} /></label>{form.displayType === 'image' && <fieldset><legend>صور الخامات والقيم</legend>{field(form, 'options').split('\n').map((value) => value.trim()).filter(Boolean).map((value) => <label className="admin-option-image-upload" key={value}>{value}{editingId ? <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const row = rows.find((item) => item.id === editingId); if (row) void onUpload(row, event.target.files?.[0], value); event.currentTarget.value = ''; }} /> : <small>احفظ السمة أولاً لرفع صورة العينة.</small>}</label>)}</fieldset>}</>}
            <label>طريقة العرض<select value={form.displayType} onChange={(event) => setForm({ ...form, displayType: event.target.value })}><option value="select">قائمة</option><option value="buttons">أزرار</option><option value="color">عينات ألوان</option><option value="image">عينات صور وخامات</option></select></label>
            <label>حجم العينة<select value={form.swatchSize} onChange={(event) => setForm({ ...form, swatchSize: event.target.value })}><option value="small">صغير</option><option value="medium">متوسط</option><option value="large">كبير</option></select></label>
            {form.displayType === 'color' && <label>قيم HEX لكل قيمة (الصيغة: القيمة|#RRGGBB، سطر لكل عينة)<textarea rows={4} value={form.optionMetadata} onChange={(event) => setForm({ ...form, optionMetadata: event.target.value })} /></label>}
            {form.displayType === 'image' && <label>مسارات عينات الصور (الصيغة: القيمة||/uploads/attributes/filename.webp)<textarea rows={4} value={form.optionMetadata} onChange={(event) => setForm({ ...form, optionMetadata: event.target.value })} /><small>ارفع صورة لكل قيمة من أدوات «صور الخامات والقيم» أعلاه؛ تُحفظ الصور في مساحة الوسائط المدارة.</small></label>}
            <div className="admin-form-grid"><label><input type="checkbox" checked={form.showOnProduct === 'true'} onChange={(event) => setForm({ ...form, showOnProduct: String(event.target.checked) })} /> عرض في مواصفات المنتج</label><label><input type="checkbox" checked={form.useInFilters === 'true'} onChange={(event) => setForm({ ...form, useInFilters: String(event.target.checked) })} /> إظهار في الفلاتر</label><label><input type="checkbox" checked={form.useInVariants === 'true'} onChange={(event) => setForm({ ...form, useInVariants: String(event.target.checked) })} /> تستخدم لتكوين المتغيرات</label></div>
            <fieldset><legend>ربط السمة بالتصنيفات</legend><div className="admin-form-grid">{flattenCategoryTree(categories).map((category) => <label key={category.id}><input type="checkbox" checked={field(form, 'categoryIds').split('\n').includes(category.id)} onChange={(event) => { const ids = new Set(field(form, 'categoryIds').split('\n').filter(Boolean)); if (event.target.checked) ids.add(category.id); else ids.delete(category.id); setForm({ ...form, categoryIds: [...ids].join('\n') }); }} />{'  '.repeat(category.depth)}{category.name}</label>)}</div><small>اترك التصنيفات بلا اختيار للسمة العامة.</small></fieldset>
          </>}
          {kind === 'units' && <label>الرمز<input required maxLength={24} value={form.symbol} onChange={(event) => setForm({ ...form, symbol: event.target.value })} placeholder="مثال: م²" /></label>}
          <div className="btn-row"><button className="button" type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ…' : editingId ? 'حفظ التعديل' : 'إضافة'}</button>{editingId && <button className="button button-outline" type="button" onClick={resetForm}>إلغاء</button>}</div>
        </form>
        <section className="admin-resource-list" aria-label={`قائمة ${current.label}`}>
          <div className="section-heading"><h2>{current.label}</h2><span className="admin-count-pill">{loading ? '…' : `${formatNumber(displayedRows.length)} من ${formatNumber(rows.length)}`}</span></div>
          {rows.length > 0 && <label className="admin-list-filter"><span className="sr-only">ابحث في {current.label}</span><span aria-hidden="true">⌕</span><input type="search" value={resourceQuery} onChange={(event) => setResourceQuery(event.target.value)} placeholder={`ابحث في ${current.label}`} /></label>}
          {loading ? <div className="admin-list-skeleton" role="status" aria-label="جارٍ تحميل البيانات"><span /><span /><span /></div> : rows.length === 0 ? <div className="empty-state compact-empty"><strong>لا توجد عناصر بعد</strong><p>أضف أول عنصر من النموذج.</p></div> : displayedRows.length === 0 ? <div className="empty-state compact-empty"><strong>لا توجد نتائج مطابقة</strong><p>جرّب كلمة أخرى.</p></div> : displayedRows.map((row) => (
            <article className="admin-resource-row" key={row.id}>
              <div className="admin-resource-primary">
                {kind === 'categories' && (row as CategoryRow).imagePath ? <img className="admin-resource-thumb" src={`/${(row as CategoryRow).imagePath}`} alt="" /> : kind === 'brands' && (row as BrandRow).logoPath ? <img className="admin-resource-thumb" src={`/${(row as BrandRow).logoPath}`} alt="" /> : <span className="admin-resource-symbol" aria-hidden="true">{kind === 'categories' ? ((row as CategoryRow).icon || '◇') : row.name.slice(0, 1)}</span>}
                <span><strong>{row.name}</strong><small dir="ltr">{row.slug}</small>{kind === 'categories' && (row as CategoryRow).parentId && <small>فرعي من {categories.find((item) => item.id === (row as CategoryRow).parentId)?.name ?? 'تصنيف غير متاح'}</small>}{kind === 'attributes' && <small>{(row as AttributeRow).valueType}</small>}{kind === 'units' && <small>{(row as UnitRow).symbol}</small>}</span>
              </div>
              <div className="admin-resource-actions">
                {(kind === 'categories' || kind === 'brands') && <>
                  <label className="button button-outline file-button">{kind === 'categories' ? 'صورة' : 'شعار'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { void onUpload(row, event.target.files?.[0]); event.currentTarget.value = ''; }} /></label>
                  {((kind === 'categories' && Boolean((row as CategoryRow).imagePath)) || (kind === 'brands' && Boolean((row as BrandRow).logoPath))) && <button className="button button-danger" type="button" onClick={() => void removeImage(row)}>حذف الصورة</button>}
                </>}
                <button className="button button-outline" type="button" onClick={() => beginEdit(row)}>تعديل</button>
                <button className="button button-danger" type="button" onClick={() => void remove(row)}>حذف</button>
              </div>
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}
