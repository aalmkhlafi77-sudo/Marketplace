import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { api, RequestError } from '../api';
import { flattenCategoryTree, descendantCategoryIds } from '../lib/category-tree';
import { formatNumber } from '../lib/catalog';
import { namedColorSwatch } from '../lib/color-swatch';

type CatalogKind = 'categories' | 'brands' | 'attributes' | 'units';
type SharedRow = { id: string; name: string; slug: string };
type CategoryRow = SharedRow & { parentId: string | null; icon: string | null; imagePath: string | null; position: number };
type BrandRow = SharedRow & { logoPath: string | null };
type AttributeRow = SharedRow & {
  valueType: 'text' | 'number' | 'boolean' | 'select';
  options: string[];
  displayType: 'select' | 'buttons' | 'color' | 'image';
  showOnProduct: boolean;
  useInFilters: boolean;
  useInVariants: boolean;
  swatchSize: 'small' | 'medium' | 'large';
  optionMetadata: Record<string, { colorHex?: string; imagePath?: string }>;
  categoryIds: string[];
};
type UnitRow = SharedRow & { symbol: string };
type ResourceRow = CategoryRow | BrandRow | AttributeRow | UnitRow;

interface AttributeOptionItem {
  value: string;
  colorHex: string;
  imagePath: string;
}

const config: Record<CatalogKind, { label: string; endpoint: string; singular: string }> = {
  categories: { label: 'التصنيفات', endpoint: '/api/admin/categories', singular: 'تصنيف' },
  brands: { label: 'العلامات التجارية', endpoint: '/api/admin/brands', singular: 'علامة تجارية' },
  attributes: { label: 'السمات والعينات', endpoint: '/api/admin/attributes', singular: 'سمة' },
  units: { label: 'وحدات القياس', endpoint: '/api/admin/units', singular: 'وحدة قياس' },
};

const DISPLAY_LABELS: Record<AttributeRow['displayType'], string> = {
  select: 'قائمة منسدلة',
  buttons: 'أزرار',
  color: 'عينات ألوان',
  image: 'عينات صور وخامات',
};

const SWATCH_SIZE_LABELS: Record<AttributeRow['swatchSize'], string> = {
  small: 'صغير',
  medium: 'متوسط',
  large: 'كبير',
};

const VALUE_TYPE_LABELS: Record<AttributeRow['valueType'], string> = {
  text: 'نص',
  number: 'رقم',
  boolean: 'نعم / لا',
  select: 'قائمة قيم مركزية',
};

function mediaSrc(path?: string | null): string {
  if (!path) return '';
  return path.startsWith('/') || path.startsWith('http://') || path.startsWith('https://') ? path : `/${path}`;
}

function normalizeServerImagePath(path?: string | null): string | undefined {
  const trimmed = path?.trim();
  if (!trimmed) return undefined;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return /^\/uploads\/(?:attributes|products)\/[a-f0-9-]+\.(?:png|jpe?g|webp)$/i.test(normalized)
    ? normalized
    : undefined;
}

function emptyForm(kind: CatalogKind): Record<string, string> {
  if (kind === 'categories') return { name: '', slug: '', parentId: '', icon: '', position: '0' };
  if (kind === 'brands') return { name: '', slug: '' };
  if (kind === 'attributes') {
    return {
      name: '',
      slug: '',
      valueType: 'select',
      displayType: 'color',
      showOnProduct: 'true',
      useInFilters: 'true',
      useInVariants: 'false',
      swatchSize: 'medium',
      categoryIds: '',
    };
  }
  return { name: '', slug: '', symbol: '' };
}

function extractAttributeOptions(attribute: AttributeRow): AttributeOptionItem[] {
  const seen = new Set<string>();
  const items: AttributeOptionItem[] = [];
  for (const val of attribute.options ?? []) {
    const trimmed = val.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    const meta = attribute.optionMetadata?.[trimmed] ?? {};
    items.push({
      value: trimmed,
      colorHex: meta.colorHex ?? '',
      imagePath: meta.imagePath ?? '',
    });
  }
  return items;
}

function rowForm(kind: CatalogKind, row: ResourceRow): Record<string, string> {
  if (kind === 'categories') {
    const category = row as CategoryRow;
    return {
      name: category.name,
      slug: category.slug,
      parentId: category.parentId ?? '',
      icon: category.icon ?? '',
      position: String(category.position ?? 0),
    };
  }
  if (kind === 'brands') return { name: row.name, slug: row.slug };
  if (kind === 'attributes') {
    const attribute = row as AttributeRow;
    const effectiveValueType = attribute.options?.length ? 'select' : attribute.valueType;
    return {
      name: attribute.name,
      slug: attribute.slug,
      valueType: effectiveValueType,
      displayType: attribute.displayType,
      showOnProduct: String(attribute.showOnProduct),
      useInFilters: String(attribute.useInFilters),
      useInVariants: String(attribute.useInVariants),
      swatchSize: attribute.swatchSize,
      categoryIds: attribute.categoryIds.join('\n'),
    };
  }
  const unit = row as UnitRow;
  return { name: unit.name, slug: unit.slug, symbol: unit.symbol };
}

function field(form: Record<string, string>, key: string): string {
  return form[key] ?? '';
}

function toPayload(kind: CatalogKind, form: Record<string, string>, attributeOptions: AttributeOptionItem[]) {
  if (kind === 'categories') {
    return {
      name: field(form, 'name').trim(),
      slug: field(form, 'slug').trim(),
      parentId: field(form, 'parentId') || null,
      icon: field(form, 'icon').trim() || null,
      position: Number(field(form, 'position') || 0),
    };
  }
  if (kind === 'brands') return { name: field(form, 'name').trim(), slug: field(form, 'slug').trim() };
  if (kind === 'attributes') {
    const isSelect = field(form, 'valueType') === 'select';
    const cleanOptions = isSelect
      ? attributeOptions.map((item) => item.value.trim()).filter(Boolean)
      : [];
    const metadataEntries = attributeOptions
      .filter((item) => item.value.trim())
      .map((item) => {
        const hex = /^#[0-9a-fA-F]{6}$/.test(item.colorHex.trim()) ? item.colorHex.trim() : undefined;
        const img = normalizeServerImagePath(item.imagePath);
        return [
          item.value.trim(),
          {
            ...(hex ? { colorHex: hex } : {}),
            ...(img ? { imagePath: img } : {}),
          },
        ] as const;
      })
      .filter(([, meta]) => Boolean(meta.colorHex || meta.imagePath));

    return {
      name: field(form, 'name').trim(),
      slug: field(form, 'slug').trim(),
      valueType: field(form, 'valueType'),
      options: cleanOptions,
      displayType: field(form, 'displayType'),
      showOnProduct: field(form, 'showOnProduct') === 'true',
      useInFilters: field(form, 'useInFilters') === 'true',
      useInVariants: field(form, 'useInVariants') === 'true',
      swatchSize: field(form, 'swatchSize'),
      categoryIds: field(form, 'categoryIds').split('\n').map((item) => item.trim()).filter(Boolean),
      optionMetadata: Object.fromEntries(metadataEntries),
    };
  }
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
  const [attributeOptions, setAttributeOptions] = useState<AttributeOptionItem[]>([]);
  const [newOptionValue, setNewOptionValue] = useState('');
  const [newOptionColor, setNewOptionColor] = useState('#1b4d3e');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [resourceQuery, setResourceQuery] = useState('');
  const valuesSectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setForm(emptyForm(kind));
    setAttributeOptions([]);
    setNewOptionValue('');
    setEditingId(null);
    setError(null);
    setNotice(null);
  }, [kind]);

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

  function beginEdit(row: ResourceRow, focusValues = false) {
    setEditingId(row.id);
    setForm(rowForm(kind, row));
    if (kind === 'attributes') {
      setAttributeOptions(extractAttributeOptions(row as AttributeRow));
    }
    setNotice(null);
    setError(null);
    if (focusValues) {
      window.setTimeout(() => valuesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    }
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm(kind));
    setAttributeOptions([]);
    setNewOptionValue('');
    setNewOptionColor('#1b4d3e');
  }

  function handleAddOptionValue() {
    const trimmed = newOptionValue.trim();
    if (!trimmed) return;
    if (attributeOptions.some((item) => item.value === trimmed)) {
      setError(`القيمة «${trimmed}» موجودة بالفعل في هذه السمة.`);
      return;
    }
    setError(null);
    const inferredColor = field(form, 'displayType') === 'color'
      ? (namedColorSwatch(trimmed) ?? newOptionColor)
      : '';
    setAttributeOptions((prev) => [...prev, { value: trimmed, colorHex: inferredColor, imagePath: '' }]);
    setNewOptionValue('');
  }

  function moveOption(index: number, delta: -1 | 1) {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= attributeOptions.length) return;
    setAttributeOptions((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(targetIndex, 0, item!);
      return next;
    });
  }

  function updateOptionItem(index: number, patch: Partial<AttributeOptionItem>) {
    setAttributeOptions((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  }

  function removeOptionItem(index: number) {
    setAttributeOptions((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (kind === 'attributes' && field(form, 'valueType') === 'select') {
      const cleaned = attributeOptions.map((item) => item.value.trim()).filter(Boolean);
      if (cleaned.length === 0) {
        setError('أضف قيمة واحدة على الأقل لقائمة السمة المركزية قبل الحفظ.');
        return;
      }
      if (new Set(cleaned).size !== cleaned.length) {
        setError('تأكد من عدم تكرار أسماء القيم داخل نفس السمة.');
        return;
      }
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const method = editingId ? 'PATCH' : 'POST';
      await api(method, editingId ? `${current.endpoint}/${editingId}` : current.endpoint, toPayload(kind, form, attributeOptions));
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
        const normalized = `/${managedPath.replace(/^\/+/, '')}`;
        setAttributeOptions((prev) => prev.map((item) => (
          item.value === optionValue ? { ...item, imagePath: normalized } : item
        )));
      }
      setNotice('تم رفع الصورة وربطها بنجاح.');
      setReload((value) => value + 1);
    } catch (cause) {
      setError((cause as Error).message || 'تعذر رفع الصورة. تأكد من حفظ القيمة الجديدة أولاً قبل رفع صورتها.');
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
  const categoryNameById = new Map(categories.map((cat) => [cat.id, cat.name]));
  const blockedParentIds = editingId ? descendantCategoryIds(categories, editingId) : new Set<string>();
  const displayedRows = (kind === 'categories'
    ? flattenCategoryTree(rows as CategoryRow[])
    : rows).filter((row) => [
    row.name,
    row.slug,
    kind === 'units' ? (row as UnitRow).symbol : '',
    kind === 'attributes' ? (row as AttributeRow).valueType : '',
    kind === 'attributes' ? DISPLAY_LABELS[(row as AttributeRow).displayType] : '',
  ].some((value) => value.toLocaleLowerCase().includes(resourceQuery.trim().toLocaleLowerCase())));

  const editingAttributeSavedValues = new Set(
    kind === 'attributes' && editingId
      ? ((rows.find((item) => item.id === editingId) as AttributeRow | undefined)?.options ?? [])
      : [],
  );

  return (
    <div className="admin-catalog-page ui04-attribute-editor">
      <div className="admin-page-intro">
        <div>
          <span className="eyebrow">إدارة الكتالوج</span>
          <h1>{current.label}</h1>
          <p>
            {kind === 'attributes'
              ? 'إدارة السمات المركزية وقيمها وألوانها وصور الخامات المرتبطة بالفلاتر والمتغيرات.'
              : 'تظهر التغييرات مباشرة في السوق ونماذج إدارة المنتجات.'}
          </p>
        </div>
        <Link className="button button-outline" to="/admin/products">إدارة المنتجات</Link>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}

      <div className={`admin-resource-layout${kind === 'attributes' ? ' is-attributes-layout' : ''}`}>
        <form className="admin-resource-form" onSubmit={(event) => void save(event)}>
          <h2>{editingId ? `تعديل ${current.singular}` : `إضافة ${current.singular}`}</h2>

          <div className="admin-form-grid">
            <label>
              الاسم
              <input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </label>
            <label>
              المعرّف اللاتيني
              <input
                required
                minLength={2}
                maxLength={60}
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                dir="ltr"
                value={form.slug}
                onChange={(event) => setForm({ ...form, slug: event.target.value })}
              />
              <small>أحرف لاتينية صغيرة وأرقام وشرطات فقط.</small>
            </label>
          </div>

          {kind === 'categories' && (
            <>
              <label>
                التصنيف الأب
                <select value={form.parentId} onChange={(event) => setForm({ ...form, parentId: event.target.value })}>
                  <option value="">تصنيف رئيسي</option>
                  {categoryOptions.filter((item) => !blockedParentIds.has(item.id)).map((item) => (
                    <option key={item.id} value={item.id}>
                      {'\u00A0\u00A0'.repeat(item.depth)}{item.depth > 0 ? '— ' : ''}{item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                رمز أو أيقونة قصيرة
                <input maxLength={80} value={form.icon} onChange={(event) => setForm({ ...form, icon: event.target.value })} placeholder="✦ أو رمز نصي" />
              </label>
              <label>
                الترتيب
                <input type="number" min="0" max="10000" value={form.position} onChange={(event) => setForm({ ...form, position: event.target.value })} />
              </label>
            </>
          )}

          {kind === 'attributes' && (
            <>
              <div className="admin-form-grid">
                <label>
                  نوع القيمة
                  <select value={form.valueType} onChange={(event) => setForm({ ...form, valueType: event.target.value })}>
                    <option value="select">قائمة قيم مركزية</option>
                    <option value="text">نص حر</option>
                    <option value="number">رقم</option>
                    <option value="boolean">نعم / لا</option>
                  </select>
                </label>

                <label>
                  طريقة العرض
                  <select value={form.displayType} onChange={(event) => setForm({ ...form, displayType: event.target.value })}>
                    <option value="color">عينات ألوان</option>
                    <option value="image">عينات صور وخامات</option>
                    <option value="buttons">أزرار اختيار</option>
                    <option value="select">قائمة منسدلة</option>
                  </select>
                </label>

                <label>
                  حجم العينة
                  <select value={form.swatchSize} onChange={(event) => setForm({ ...form, swatchSize: event.target.value })}>
                    <option value="small">صغير</option>
                    <option value="medium">متوسط</option>
                    <option value="large">كبير</option>
                  </select>
                </label>
              </div>

              {form.valueType === 'select' && (
                <section ref={valuesSectionRef} className="admin-attr-values-editor" aria-label="إدارة القيم والعينات">
                  <div className="admin-attr-values-head">
                    <div>
                      <strong>القيم والعينات ({formatNumber(attributeOptions.length)})</strong>
                      <small>أضف القيم، رتبها، وحدد اللون الفعلي أو صورة الخامة لكل قيمة.</small>
                    </div>
                  </div>

                  {/* Add new value inline row */}
                  <div className="admin-attr-add-row">
                    <input
                      type="text"
                      value={newOptionValue}
                      onChange={(event) => {
                        const val = event.target.value;
                        setNewOptionValue(val);
                        const autoHex = namedColorSwatch(val.trim());
                        if (autoHex) setNewOptionColor(autoHex);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          handleAddOptionValue();
                        }
                      }}
                      placeholder="اسم القيمة الجديدة (مثال: زمردي، مقاس 60، صوف)"
                    />
                    {form.displayType === 'color' && (
                      <input
                        type="color"
                        className="admin-attr-color-picker"
                        value={/^#[0-9a-fA-F]{6}$/.test(newOptionColor) ? newOptionColor : '#1b4d3e'}
                        onChange={(event) => setNewOptionColor(event.target.value)}
                        title="اختيار لون العينة الجديدة"
                        aria-label="لون العينة الجديدة"
                      />
                    )}
                    <button type="button" className="button button-outline button-compact" onClick={handleAddOptionValue}>
                      + إضافة قيمة
                    </button>
                  </div>

                  {attributeOptions.length === 0 ? (
                    <div className="admin-attr-empty-values">
                      لا توجد قيم مضافة بعد. أضف أول قيمة باستخدام الحقل أعلاه.
                    </div>
                  ) : (
                    <div className="admin-attr-values-list">
                      {attributeOptions.map((item, index) => {
                        const resolvedHex = /^#[0-9a-fA-F]{6}$/.test(item.colorHex)
                          ? item.colorHex
                          : (namedColorSwatch(item.value) ?? '#d5ddd6');
                        const rowEntity = rows.find((r) => r.id === editingId);
                        const canUploadDirectly = Boolean(editingId && rowEntity && editingAttributeSavedValues.has(item.value));

                        return (
                          <div className="admin-attr-value-row" key={index}>
                            <div className="admin-attr-row-order">
                              <button
                                type="button"
                                className="admin-attr-move-btn"
                                disabled={index === 0}
                                onClick={() => moveOption(index, -1)}
                                aria-label={`تحريك ${item.value} لأعلى`}
                                title="تحريك لأعلى"
                              >
                                ▲
                              </button>
                              <span className="admin-attr-row-num">{formatNumber(index + 1)}</span>
                              <button
                                type="button"
                                className="admin-attr-move-btn"
                                disabled={index === attributeOptions.length - 1}
                                onClick={() => moveOption(index, 1)}
                                aria-label={`تحريك ${item.value} لأسفل`}
                                title="تحريك لأسفل"
                              >
                                ▼
                              </button>
                            </div>

                            <div className="admin-attr-row-name">
                              <input
                                type="text"
                                required
                                maxLength={80}
                                value={item.value}
                                onChange={(event) => updateOptionItem(index, { value: event.target.value })}
                                aria-label={`اسم القيمة ${index + 1}`}
                              />
                            </div>

                            {form.displayType === 'color' && (
                              <div className="admin-attr-row-swatch">
                                <span
                                  className="admin-attr-swatch-preview"
                                  style={{ backgroundColor: resolvedHex }}
                                  title={resolvedHex}
                                />
                                <input
                                  type="color"
                                  className="admin-attr-color-picker"
                                  value={resolvedHex}
                                  onChange={(event) => updateOptionItem(index, { colorHex: event.target.value })}
                                  aria-label={`اختر لون ${item.value}`}
                                />
                                <input
                                  type="text"
                                  dir="ltr"
                                  maxLength={7}
                                  className="admin-attr-hex-input"
                                  value={item.colorHex}
                                  placeholder={namedColorSwatch(item.value) ?? '#RRGGBB'}
                                  onChange={(event) => updateOptionItem(index, { colorHex: event.target.value })}
                                  aria-label={`كود HEX لـ ${item.value}`}
                                />
                              </div>
                            )}

                            {form.displayType === 'image' && (
                              <div className="admin-attr-row-image">
                                {item.imagePath ? (
                                  <img
                                    src={mediaSrc(item.imagePath)}
                                    alt={item.value}
                                    className="admin-attr-img-preview"
                                  />
                                ) : (
                                  <span className="admin-attr-img-placeholder" aria-hidden="true">صورة</span>
                                )}
                                {canUploadDirectly ? (
                                  <label className="button button-outline button-compact file-button">
                                    {item.imagePath ? 'تغيير' : 'رفع صورة'}
                                    <input
                                      type="file"
                                      accept="image/png,image/jpeg,image/webp"
                                      onChange={(event) => {
                                        if (rowEntity) void onUpload(rowEntity, event.target.files?.[0], item.value);
                                        event.currentTarget.value = '';
                                      }}
                                    />
                                  </label>
                                ) : (
                                  <small className="muted">احفظ السمة لرفع الصورة</small>
                                )}
                                {item.imagePath && (
                                  <button
                                    type="button"
                                    className="text-button admin-attr-clear-img"
                                    onClick={() => updateOptionItem(index, { imagePath: '' })}
                                    title="إزالة ربط الصورة"
                                  >
                                    مسح
                                  </button>
                                )}
                              </div>
                            )}

                            {(form.displayType === 'buttons' || form.displayType === 'select') && (
                              <div className="admin-attr-row-preview">
                                <span className={`admin-attr-pill-preview size-${form.swatchSize}`}>
                                  {item.value || '—'}
                                </span>
                              </div>
                            )}

                            <button
                              type="button"
                              className="admin-attr-delete-btn"
                              onClick={() => removeOptionItem(index)}
                              aria-label={`حذف القيمة ${item.value}`}
                              title="حذف القيمة"
                            >
                              ×
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              <fieldset className="admin-attr-flags-fieldset">
                <legend>خصائص الظهور والتشغيل</legend>
                <div className="admin-attr-flags-grid">
                  <label className="admin-checkbox">
                    <input type="checkbox" checked={form.showOnProduct === 'true'} onChange={(event) => setForm({ ...form, showOnProduct: String(event.target.checked) })} />
                    <span>عرض في مواصفات المنتج</span>
                  </label>
                  <label className="admin-checkbox">
                    <input type="checkbox" checked={form.useInFilters === 'true'} onChange={(event) => setForm({ ...form, useInFilters: String(event.target.checked) })} />
                    <span>إظهار في فلاتر التصفح</span>
                  </label>
                  <label className="admin-checkbox">
                    <input type="checkbox" checked={form.useInVariants === 'true'} onChange={(event) => setForm({ ...form, useInVariants: String(event.target.checked) })} />
                    <span>استخدامها في تركيبات المتغيرات</span>
                  </label>
                </div>
              </fieldset>

              <fieldset className="admin-attr-categories-fieldset">
                <legend>ربط السمة بالتصنيفات</legend>
                <div className="admin-attr-categories-grid">
                  {categoryOptions.map((category) => (
                    <label className="admin-checkbox" key={category.id}>
                      <input
                        type="checkbox"
                        checked={field(form, 'categoryIds').split('\n').includes(category.id)}
                        onChange={(event) => {
                          const ids = new Set(field(form, 'categoryIds').split('\n').filter(Boolean));
                          if (event.target.checked) ids.add(category.id);
                          else ids.delete(category.id);
                          setForm({ ...form, categoryIds: [...ids].join('\n') });
                        }}
                      />
                      <span>{'\u00A0\u00A0'.repeat(category.depth)}{category.name}</span>
                    </label>
                  ))}
                </div>
                <small>اترك التصنيفات بلا اختيار لتكون سمة عامة لكل السوق.</small>
              </fieldset>
            </>
          )}

          {kind === 'units' && (
            <label>
              الرمز
              <input required maxLength={24} value={form.symbol} onChange={(event) => setForm({ ...form, symbol: event.target.value })} placeholder="مثال: م²" />
            </label>
          )}

          <div className="btn-row">
            <button className="button" type="submit" disabled={saving}>
              {saving ? 'جارٍ الحفظ…' : editingId ? 'حفظ التعديلات' : `إضافة ${current.singular}`}
            </button>
            {editingId && (
              <button className="button button-outline" type="button" onClick={resetForm}>
                إلغاء
              </button>
            )}
          </div>
        </form>

        <section className="admin-resource-list" aria-label={`قائمة ${current.label}`}>
          <div className="section-heading">
            <h2>{current.label}</h2>
            <span className="admin-count-pill">{loading ? '…' : `${formatNumber(displayedRows.length)} من ${formatNumber(rows.length)}`}</span>
          </div>

          {rows.length > 0 && (
            <label className="admin-list-filter">
              <span className="sr-only">ابحث في {current.label}</span>
              <span aria-hidden="true">⌕</span>
              <input
                type="search"
                value={resourceQuery}
                onChange={(event) => setResourceQuery(event.target.value)}
                placeholder={`ابحث في ${current.label}`}
              />
            </label>
          )}

          {loading ? (
            <div className="admin-list-skeleton" role="status" aria-label="جارٍ تحميل البيانات"><span /><span /><span /></div>
          ) : rows.length === 0 ? (
            <div className="empty-state compact-empty"><strong>لا توجد عناصر بعد</strong><p>أضف أول عنصر من النموذج.</p></div>
          ) : displayedRows.length === 0 ? (
            <div className="empty-state compact-empty"><strong>لا توجد نتائج مطابقة</strong><p>جرّب كلمة أخرى.</p></div>
          ) : kind === 'attributes' ? (
            <div className="admin-attr-table-wrap">
              <table className="table admin-attr-table">
                <thead>
                  <tr>
                    <th>السمة</th>
                    <th>النوع والعرض</th>
                    <th>القيم والعينات</th>
                    <th>التصنيفات والخصائص</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {(displayedRows as AttributeRow[]).map((attr) => {
                    const isEditing = editingId === attr.id;
                    const linkedCategories = attr.categoryIds.map((cid) => categoryNameById.get(cid)).filter(Boolean);
                    return (
                      <tr key={attr.id} className={isEditing ? 'selected' : undefined}>
                        <td>
                          <div className="admin-attr-cell-title">
                            <strong>{attr.name}</strong>
                            <small dir="ltr">{attr.slug}</small>
                          </div>
                        </td>
                        <td>
                          <div className="admin-attr-cell-type">
                            <span className="admin-attr-badge">{DISPLAY_LABELS[attr.displayType]}</span>
                            <small>{VALUE_TYPE_LABELS[attr.valueType]} · {SWATCH_SIZE_LABELS[attr.swatchSize]}</small>
                          </div>
                        </td>
                        <td>
                          {attr.options.length > 0 ? (
                            <div className="admin-attr-cell-swatches">
                              <div className="admin-attr-mini-strip">
                                {attr.options.slice(0, 6).map((opt) => {
                                  const meta = attr.optionMetadata?.[opt];
                                  if (attr.displayType === 'color') {
                                    const hex = meta?.colorHex ?? namedColorSwatch(opt) ?? '#d5ddd6';
                                    return <span key={opt} className="admin-attr-mini-dot" style={{ backgroundColor: hex }} title={opt} />;
                                  }
                                  if (attr.displayType === 'image' && meta?.imagePath) {
                                    return <img key={opt} src={mediaSrc(meta.imagePath)} alt={opt} title={opt} className="admin-attr-mini-img" />;
                                  }
                                  return <span key={opt} className="admin-attr-mini-chip">{opt}</span>;
                                })}
                              </div>
                              <small>{formatNumber(attr.options.length)} قيم</small>
                            </div>
                          ) : (
                            <small className="muted">بدون قيم ثابتة</small>
                          )}
                        </td>
                        <td>
                          <div className="admin-attr-cell-flags">
                            <div className="admin-attr-flag-pills">
                              {attr.showOnProduct && <span>المنتج</span>}
                              {attr.useInFilters && <span>الفلاتر</span>}
                              {attr.useInVariants && <span className="is-primary">المتغيرات</span>}
                            </div>
                            <small>{linkedCategories.length > 0 ? linkedCategories.slice(0, 2).join('، ') + (linkedCategories.length > 2 ? ` +${linkedCategories.length - 2}` : '') : 'عام لكل التصنيفات'}</small>
                          </div>
                        </td>
                        <td>
                          <div className="admin-resource-actions">
                            <button className="button button-outline" type="button" onClick={() => beginEdit(attr, true)}>
                              تعديل وإدارة القيم
                            </button>
                            <button className="button button-danger" type="button" onClick={() => void remove(attr)}>
                              حذف
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            displayedRows.map((row) => (
              <article className="admin-resource-row" key={row.id}>
                <div className="admin-resource-primary">
                  {kind === 'categories' && (row as CategoryRow).imagePath ? (
                    <img className="admin-resource-thumb" src={mediaSrc((row as CategoryRow).imagePath)} alt="" />
                  ) : kind === 'brands' && (row as BrandRow).logoPath ? (
                    <img className="admin-resource-thumb" src={mediaSrc((row as BrandRow).logoPath)} alt="" />
                  ) : (
                    <span className="admin-resource-symbol" aria-hidden="true">
                      {kind === 'categories' ? ((row as CategoryRow).icon || '◇') : row.name.slice(0, 1)}
                    </span>
                  )}
                  <span>
                    <strong>{row.name}</strong>
                    <small dir="ltr">{row.slug}</small>
                    {kind === 'categories' && (row as CategoryRow).parentId && (
                      <small>فرعي من {categories.find((item) => item.id === (row as CategoryRow).parentId)?.name ?? 'تصنيف غير متاح'}</small>
                    )}
                    {kind === 'units' && <small>{(row as UnitRow).symbol}</small>}
                  </span>
                </div>
                <div className="admin-resource-actions">
                  {(kind === 'categories' || kind === 'brands') && (
                    <>
                      <label className="button button-outline file-button">
                        {kind === 'categories' ? 'صورة' : 'شعار'}
                        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { void onUpload(row, event.target.files?.[0]); event.currentTarget.value = ''; }} />
                      </label>
                      {((kind === 'categories' && Boolean((row as CategoryRow).imagePath)) || (kind === 'brands' && Boolean((row as BrandRow).logoPath))) && (
                        <button className="button button-danger" type="button" onClick={() => void removeImage(row)}>حذف الصورة</button>
                      )}
                    </>
                  )}
                  <button className="button button-outline" type="button" onClick={() => beginEdit(row)}>تعديل</button>
                  <button className="button button-danger" type="button" onClick={() => void remove(row)}>حذف</button>
                </div>
              </article>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
