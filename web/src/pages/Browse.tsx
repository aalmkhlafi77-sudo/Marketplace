import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import ProductCard, { type ProductListItem } from '../components/ProductCard';
import { flattenCategoryTree, type CategoryTreeItem } from '../lib/category-tree';
import { formatNumber } from '../lib/catalog';

interface Option {
  id: string;
  name: string;
  slug: string;
}
interface AttributeOption extends Option {
  valueType: string;
  options: string[];
}

const PAGE_SIZE = 12;

export default function Browse() {
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<ProductListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [categories, setCategories] = useState<CategoryTreeItem[]>([]);
  const [cities, setCities] = useState<Option[]>([]);
  const [brands, setBrands] = useState<Option[]>([]);
  const [attributes, setAttributes] = useState<AttributeOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const brand = params.get('brand') ?? '';
  const attribute = params.get('attribute') ?? '';
  const city = params.get('city') ?? '';
  const color = params.get('color') ?? '';
  const size = params.get('size') ?? '';
  const min = params.get('min') ?? '';
  const max = params.get('max') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);

  useEffect(() => {
    let alive = true;
    Promise.all([
      api<{ categories: CategoryTreeItem[] }>('GET', '/api/categories'),
      api<{ cities: Option[] }>('GET', '/api/cities'),
      api<{ brands: Option[] }>('GET', '/api/brands'),
      api<{ attributes: AttributeOption[] }>('GET', '/api/attributes'),
    ])
      .then(([c, ct, b, attrs]) => {
        if (!alive) return;
        setCategories(c.categories);
        setCities(ct.cities);
        setBrands(b.brands);
        setAttributes(attrs.attributes);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (category) qs.set('category', category);
    if (brand) qs.set('brand', brand);
    if (attribute) qs.set('attribute', attribute);
    if (city) qs.set('city', city);
    if (color) qs.set('color', color);
    if (size) qs.set('size', size);
    if (min) qs.set('priceMin', min);
    if (max) qs.set('priceMax', max);
    qs.set('limit', String(PAGE_SIZE));
    qs.set('offset', String((page - 1) * PAGE_SIZE));
    api<{ items: ProductListItem[]; total: number }>(
      'GET',
      `/api/products?${qs.toString()}`,
    )
      .then((r) => {
        if (!alive) return;
        setItems(r.items);
        setTotal(r.total);
        setError(null);
      })
      .catch(() => alive && setError('تعذر تحميل النتائج الآن. تحقق من الاتصال ثم أعد المحاولة.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [q, category, brand, attribute, city, color, size, min, max, page, retryCount]);

  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const categoryOptions = flattenCategoryTree(categories);
  const selectedCategory = categories.find((item) => item.slug === category);
  const selectedBrand = brands.find((item) => item.slug === brand);
  const [attributeSlug, attributeValue] = attribute.split(':', 2);
  const selectedAttribute = attributes.find((item) => item.slug === attributeSlug);
  const activeFilters = [
    q ? ['q', `بحث: ${q}`] : null,
    selectedCategory ? ['category', selectedCategory.name] : null,
    selectedBrand ? ['brand', `العلامة: ${selectedBrand.name}`] : null,
    selectedAttribute && attributeValue ? ['attribute', `${selectedAttribute.name}: ${attributeValue}`] : null,
    city ? ['city', cities.find((item) => item.slug === city)?.name ?? city] : null,
    color ? ['color', `اللون: ${color}`] : null,
    size ? ['size', `المقاس: ${size}`] : null,
    min ? ['min', `من ${min}`] : null,
    max ? ['max', `إلى ${max}`] : null,
  ].filter((item): item is [string, string] => item !== null);

  return (
    <section className="browse-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <Link to="/">الرئيسية</Link><span aria-hidden="true">/</span><Link to="/products">المنتجات</Link>
        {selectedCategory && <><span aria-hidden="true">/</span><span>{selectedCategory.name}</span></>}
      </nav>
      <div className="page-heading">
        <div>
          <span className="eyebrow">استكشف الكتالوج</span>
          <h1>{q ? 'نتائج البحث' : selectedCategory ? selectedCategory.name : 'كل المنتجات'}</h1>
          <p className="muted small">استخدم الفلاتر للعثور على ما يناسبك. تبقى خياراتك في رابط يمكن مشاركته.</p>
        </div>
      </div>

      <form
        key={params.toString()}
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const next = new URLSearchParams();
          for (const [k, v] of fd.entries()) {
            if (typeof v === 'string' && v) next.set(k, v);
          }
          setParams(next);
        }}
      >
        <div className="filters-heading"><span className="filters-title-icon" aria-hidden="true">⌕</span><span><strong>اعثر على ما تبحث عنه</strong><small>استخدم خياراً واحداً أو أكثر لتضييق النتائج</small></span></div>
        <input
          name="q"
          defaultValue={q}
          placeholder="بحث بالعنوان أو الوصف"
          aria-label="بحث"
        />
        <select name="category" defaultValue={category} aria-label="التصنيف">
          <option value="">كل التصنيفات</option>
          {categoryOptions.map((c) => (
            <option key={c.id} value={c.slug}>
              {'  '.repeat(c.depth)}{c.depth > 0 ? '— ' : ''}{c.name}
            </option>
          ))}
        </select>
        <small className="filter-hint">اختيار تصنيف أب يشمل التصنيفات الفرعية.</small>
        <select name="brand" defaultValue={brand} aria-label="العلامة التجارية">
          <option value="">كل العلامات التجارية</option>
          {brands.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}
        </select>
        <select name="attribute" defaultValue={attribute} aria-label="سمة المنتج">
          <option value="">كل قيم السمات</option>
          {attributes.filter((item) => item.valueType === 'select').flatMap((item) => item.options.map((value) => <option key={`${item.slug}:${value}`} value={`${item.slug}:${value}`}>{item.name}: {value}</option>))}
        </select>
        <select name="city" defaultValue={city} aria-label="المدينة">
          <option value="">كل المدن</option>
          {cities.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <input name="color" defaultValue={color} placeholder="اللون" aria-label="اللون" />
        <input name="size" defaultValue={size} placeholder="المقاس" aria-label="المقاس" />
        <input
          name="min"
          defaultValue={min}
          placeholder="أقل سعر (وحدة العملة الصغرى)"
          inputMode="numeric"
          aria-label="أقل سعر"
        />
        <input
          name="max"
          defaultValue={max}
          placeholder="أعلى سعر (وحدة العملة الصغرى)"
          inputMode="numeric"
          aria-label="أعلى سعر"
        />
        <button className="btn" type="submit">
          تطبيق الفلاتر
        </button>
        {(q || category || brand || attribute || city || color || size || min || max) && (
          <button
            className="btn ghost"
            type="button"
            onClick={() => setParams(new URLSearchParams())}
          >
            مسح
          </button>
        )}
      </form>

      {activeFilters.length > 0 && (
        <div className="active-filters" aria-label="الفلاتر النشطة">
          <span className="muted small">الفلاتر:</span>
          {activeFilters.map(([key, label]) => (
            <button className="filter-chip" type="button" key={key} onClick={() => update(key, '')}>
              {label}<span aria-hidden="true"> ×</span><span className="sr-only"> إزالة</span>
            </button>
          ))}
          <button className="text-button" type="button" onClick={() => setParams(new URLSearchParams())}>مسح الكل</button>
        </div>
      )}
      {error && <div className="state-panel state-error" role="alert"><div><strong>تعذر عرض المنتجات</strong><p>{error}</p></div><button className="button button-outline" type="button" onClick={() => setRetryCount((count) => count + 1)}>إعادة المحاولة</button></div>}
      {loading && <div className="product-skeleton-grid browse-skeletons" role="status" aria-label="جارٍ تحميل المنتجات">{Array.from({ length: 8 }, (_, index) => <span key={index} />)}</div>}
      {!loading && !error && <p className="results-count" aria-live="polite">{formatNumber(total)} منتج</p>}
      {!loading && !error && items.length === 0 && (
        <div className="empty-state">
          <strong>لا توجد نتائج مطابقة</strong>
          <p>جرّب تغيير كلمات البحث أو إزالة بعض الفلاتر.</p>
          {activeFilters.length > 0 && <button className="button button-outline" type="button" onClick={() => setParams(new URLSearchParams())}>مسح الفلاتر</button>}
        </div>
      )}

      {!loading && !error && items.length > 0 && <div className={`product-grid count-${Math.min(items.length, 4)}`}>
        {items.map((item) => (
          <ProductCard key={item.slug} item={item} />
        ))}
      </div>}

      {pages > 1 && (
        <div className="btn-row pager">
          <button
            className="btn ghost"
            type="button"
            disabled={page <= 1}
            onClick={() => update('page', String(page - 1))}
          >
            السابق
          </button>
          <span className="muted small">
            صفحة {formatNumber(page)} من {formatNumber(pages)} · {formatNumber(total)} منتج
          </span>
          <button
            className="btn ghost"
            type="button"
            disabled={page >= pages}
            onClick={() => update('page', String(page + 1))}
          >
            التالي
          </button>
        </div>
      )}
    </section>
  );
}
