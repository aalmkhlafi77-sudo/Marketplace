import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import ProductCard, { type ProductListItem } from '../components/ProductCard';
import { flattenCategoryTree, type CategoryTreeItem } from '../lib/category-tree';
import { formatNumber } from '../lib/catalog';
import { namedColorSwatch } from '../lib/color-swatch';

interface Option {
  id: string;
  name: string;
  slug: string;
}
interface StoreOption extends Option {
  city: { name: string; slug: string } | null;
}
interface AttributeOption extends Option {
  valueType: string;
  options: string[];
  displayType: 'select' | 'buttons' | 'color' | 'image';
  showOnProduct: boolean;
  useInFilters: boolean;
  useInVariants: boolean;
  swatchSize: 'small' | 'medium' | 'large';
  optionMetadata: Record<string, { colorHex?: string; imagePath?: string }>;
  categoryIds: string[];
}

function currencyLabel(currency: string | null): string {
  if (!currency || currency === 'SAR') return 'ر.س';
  return currency;
}

import { majorStringToMinorInt, minorIntToMajorString } from '../lib/price-filter';

const PAGE_SIZE = 20;

export default function Browse() {
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<ProductListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [currency, setCurrency] = useState<string | null>('SAR');
  const [categories, setCategories] = useState<CategoryTreeItem[]>([]);
  const [cities, setCities] = useState<Option[]>([]);
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [brands, setBrands] = useState<Option[]>([]);
  const [attributes, setAttributes] = useState<AttributeOption[]>([]);
  const [variantColors, setVariantColors] = useState<string[]>([]);
  const [variantSizes, setVariantSizes] = useState<string[]>([]);
  const [attributeFacetValues, setAttributeFacetValues] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const brand = params.get('brand') ?? '';
  const attributeValues = params.getAll('attribute');
  const city = params.get('city') ?? '';
  const store = params.get('store') ?? '';
  const stateFilter = params.get('state') ?? '';
  const colorValues = params.getAll('color');
  const sizeValues = params.getAll('size');
  // `min`/`max` are major currency units (e.g. ر.س); fallback to legacy minor-unit `priceMin`/`priceMax` if explicitly passed in URL
  const minMajor = params.get('min') ?? (params.get('priceMin') ? minorIntToMajorString(params.get('priceMin')!, currency) : '');
  const maxMajor = params.get('max') ?? (params.get('priceMax') ? minorIntToMajorString(params.get('priceMax')!, currency) : '');
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);

  useEffect(() => {
    let alive = true;
    Promise.all([
      api<{ categories: CategoryTreeItem[] }>('GET', '/api/categories'),
      api<{ cities: Option[] }>('GET', '/api/cities'),
      api<{ brands: Option[] }>('GET', '/api/brands'),
      api<{ profile?: { currency?: string | null } }>('GET', '/api/profile').catch(() => ({ profile: { currency: 'SAR' } })),
    ])
      .then(([c, ct, b, prof]) => {
        if (!alive) return;
        setCategories(c.categories);
        setCities(ct.cities);
        setBrands(b.brands);
        if (prof.profile?.currency) setCurrency(prof.profile.currency);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const storeQuery = new URLSearchParams({ limit: '50', offset: '0' });
    if (city) storeQuery.set('city', city);
    api<{ stores: StoreOption[] }>('GET', `/api/stores?${storeQuery.toString()}`)
      .then((res) => alive && setStores(res.stores ?? []))
      .catch(() => alive && setStores([]));
    return () => {
      alive = false;
    };
  }, [city]);

  useEffect(() => {
    let alive = true;
    const query = category ? `?category=${encodeURIComponent(category)}` : '';
    Promise.all([
      api<{ attributes: AttributeOption[] }>('GET', `/api/attributes${query}`),
      api<{ colors: string[]; sizes: string[]; attributes: Record<string, string[]> }>('GET', `/api/facets${query}`),
    ])
      .then(([result, facets]) => {
        if (!alive) return;
        setAttributes(result.attributes);
        setVariantColors(facets.colors);
        setVariantSizes(facets.sizes);
        setAttributeFacetValues(facets.attributes);
      })
      .catch(() => {
        if (!alive) return;
        setAttributes([]);
        setVariantColors([]);
        setVariantSizes([]);
        setAttributeFacetValues({});
      });
    return () => {
      alive = false;
    };
  }, [category]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (category) qs.set('category', category);
    if (brand) qs.set('brand', brand);
    for (const value of attributeValues) qs.append('attribute', value);
    if (city) qs.set('city', city);
    if (store) qs.set('store', store);
    if (stateFilter === 'available' || stateFilter === 'coming_soon') qs.set('state', stateFilter);
    for (const value of colorValues) qs.append('color', value);
    for (const value of sizeValues) qs.append('size', value);

    const apiMin = majorStringToMinorInt(minMajor, currency);
    const apiMax = majorStringToMinorInt(maxMajor, currency);
    if ((minMajor.trim() && apiMin === null) || (maxMajor.trim() && apiMax === null) || (apiMin !== null && apiMax !== null && BigInt(apiMin) > BigInt(apiMax))) {
      setError('أدخل حدود سعر صحيحة؛ الحد الأدنى لا يتجاوز الأعلى، وبحد أقصى منزلتين للريال.');
      setItems([]); setTotal(0); setLoading(false);
      return;
    }
    if (apiMin !== null) qs.set('priceMin', apiMin);
    if (apiMax !== null) qs.set('priceMax', apiMax);

    qs.set('limit', String(PAGE_SIZE));
    qs.set('offset', String((page - 1) * PAGE_SIZE));
    api<{ items: ProductListItem[]; total: number; currency?: string | null }>('GET', `/api/products?${qs.toString()}`)
      .then((r) => {
        if (!alive) return;
        setItems(r.items);
        setTotal(r.total);
        if (r.currency) setCurrency(r.currency);
        setError(null);
      })
      .catch(() => alive && setError('تعذر تحميل النتائج الآن. تحقق من الاتصال ثم أعد المحاولة.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [q, category, brand, attributeValues.join('|'), city, store, stateFilter, colorValues.join('|'), sizeValues.join('|'), minMajor, maxMajor, currency, page, retryCount]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === 'min') next.delete('priceMin');
    if (key === 'max') next.delete('priceMax');
    if (key === 'city' && !value) next.delete('store');
    if (key === 'city' && value) next.delete('store');
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }

  function toggleFilter(key: string, value: string, checked: boolean) {
    const next = new URLSearchParams(params);
    const values = next.getAll(key).filter((item) => item !== value);
    next.delete(key);
    for (const item of values) next.append(key, item);
    if (checked) next.append(key, value);
    next.delete('page');
    setParams(next, { replace: true });
  }

  const unitLabel = currencyLabel(currency);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const categoryOptions = flattenCategoryTree(categories);
  const selectedCategory = categories.find((item) => item.slug === category);
  const selectedBrand = brands.find((item) => item.slug === brand);
  const selectedStoreObj = stores.find((item) => item.slug === store);
  const activeFilters: Array<[string, string, string]> = [
    ...(q ? [['q', q, `بحث: ${q}`] as [string, string, string]] : []),
    ...(selectedCategory ? [['category', category, selectedCategory.name] as [string, string, string]] : []),
    ...(selectedBrand ? [['brand', brand, `العلامة: ${selectedBrand.name}`] as [string, string, string]] : []),
    ...(city ? [['city', city, `المدينة: ${cities.find((item) => item.slug === city)?.name ?? city}`] as [string, string, string]] : []),
    ...(store ? [['store', store, `المتجر: ${selectedStoreObj?.name ?? store}`] as [string, string, string]] : []),
    ...(stateFilter ? [['state', stateFilter, stateFilter === 'available' ? 'متاح حالياً' : 'قريباً'] as [string, string, string]] : []),
    ...attributeValues.map((value) => {
      const [slug, selected] = value.split(':', 2);
      return ['attribute', value, `${attributes.find((item) => item.slug === slug)?.name ?? slug}: ${selected}`] as [string, string, string];
    }),
    ...colorValues.map((value) => ['color', value, `اللون: ${value}`] as [string, string, string]),
    ...sizeValues.map((value) => ['size', value, `المقاس: ${value}`] as [string, string, string]),
    ...(minMajor ? [['min', minMajor, `من ${formatNumber(Number(minMajor))} ${unitLabel}`] as [string, string, string]] : []),
    ...(maxMajor ? [['max', maxMajor, `إلى ${formatNumber(Number(maxMajor))} ${unitLabel}`] as [string, string, string]] : []),
  ];

  const colorAttr = attributes.find((a) => a.slug === 'color');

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
          <p className="muted small">استخدم الفلاتر المتصلة للوصول السريع للمنتجات حسب المدينة، المتجر، السعر، والسمات.</p>
        </div>
        <button
          type="button"
          className="button button-outline mobile-filter-trigger"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen(true)}
        >
          <span>تصفية النتائج</span>
          {activeFilters.length > 0 && <span className="mobile-filter-count">{formatNumber(activeFilters.length)}</span>}
        </button>
      </div>

      {drawerOpen && <div className="browse-drawer-scrim" onClick={() => setDrawerOpen(false)} aria-hidden="true" />}

      <form
        key={params.toString()}
        className={`filters browse-filter-drawer browse-filters-polished${drawerOpen ? ' is-open' : ''}`}
        aria-label="فلاتر المنتجات"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const next = new URLSearchParams();
          for (const [k, v] of fd.entries()) {
            if (typeof v === 'string' && v.trim()) {
              if (k === 'attribute' || k === 'color' || k === 'size') next.append(k, v);
              else next.set(k, v.trim());
            }
          }
          setParams(next);
          setDrawerOpen(false);
        }}
      >
        <div className="filters-heading">
          <span className="filters-title-icon" aria-hidden="true">⌕</span>
          <span>
            <strong>تصفية الكتالوج</strong>
            <small>اختر المدينة، المتجر، نطاق السعر بالـ{unitLabel} أو السمات</small>
          </span>
          <button type="button" className="mobile-drawer-close" aria-label="إغلاق الفلاتر" onClick={() => setDrawerOpen(false)}>×</button>
        </div>

        <label className="browse-field browse-field-search">
          <span>كلمات البحث</span>
          <input
            name="q"
            defaultValue={q}
            placeholder="بحث بالاسم أو الوصف أو اللون أو الخامة"
            aria-label="بحث"
          />
        </label>

        <label className="browse-field">
          <span>المدينة</span>
          <select
            name="city"
            value={city}
            onChange={(e) => update('city', e.target.value)}
            aria-label="المدينة"
          >
            <option value="">كل المدن</option>
            {cities.map((c) => (
              <option key={c.id} value={c.slug}>{c.name}</option>
            ))}
          </select>
        </label>

        <label className="browse-field">
          <span>المتجر</span>
          <select
            name="store"
            value={store}
            onChange={(e) => update('store', e.target.value)}
            aria-label="المتجر"
          >
            <option value="">{city ? 'كل متاجر المدينة' : 'كل المتاجر'}</option>
            {stores.map((s) => (
              <option key={s.id} value={s.slug}>
                {s.name}{!city && s.city ? ` (${s.city.name})` : ''}
              </option>
            ))}
          </select>
        </label>

        <label className="browse-field">
          <span>التصنيف</span>
          <select
            name="category"
            value={category}
            onChange={(e) => update('category', e.target.value)}
            aria-label="التصنيف"
          >
            <option value="">كل التصنيفات</option>
            {categoryOptions.map((c) => (
              <option key={c.id} value={c.slug}>
                {'\u00A0\u00A0'.repeat(c.depth)}{c.depth > 0 ? '— ' : ''}{c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="browse-field">
          <span>العلامة التجارية</span>
          <select
            name="brand"
            value={brand}
            onChange={(e) => update('brand', e.target.value)}
            aria-label="العلامة التجارية"
          >
            <option value="">كل العلامات التجارية</option>
            {brands.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}
          </select>
        </label>

        <label className="browse-field">
          <span>حالة التوفر</span>
          <select
            name="state"
            value={stateFilter}
            onChange={(e) => update('state', e.target.value)}
            aria-label="حالة التوفر"
          >
            <option value="">كل حالات التوفر</option>
            <option value="available">متاح حالياً</option>
            <option value="coming_soon">قريباً</option>
          </select>
        </label>

        <label className="browse-field browse-price-field">
          <span>أقل سعر ({unitLabel})</span>
          <input
            name="min"
            defaultValue={minMajor}
            placeholder={`مثال: 200 ${unitLabel}`}
            inputMode="decimal"
            dir="ltr"
            aria-label={`أقل سعر بـ ${unitLabel}`}
          />
        </label>

        <label className="browse-field browse-price-field">
          <span>أعلى سعر ({unitLabel})</span>
          <input
            name="max"
            defaultValue={maxMajor}
            placeholder={`مثال: 2000 ${unitLabel}`}
            inputMode="decimal"
            dir="ltr"
            aria-label={`أعلى سعر بـ ${unitLabel}`}
          />
        </label>

        {attributes.filter((item) => item.useInFilters && item.slug !== 'color' && item.slug !== 'size' && (attributeFacetValues[item.slug]?.length ?? 0) > 0).map((item) => (
          <fieldset className="browse-attribute-filter" key={item.id}>
            <legend>{item.slug === 'usage' ? 'التسوق حسب الاستخدام' : item.name}</legend>
            <div className={`browse-attribute-options swatch-${item.swatchSize}`}>
              {attributeFacetValues[item.slug]!.map((value) => {
                const filterValue = `${item.slug}:${value}`;
                const metadata = item.optionMetadata[value];
                const swatchHex = item.displayType === 'color' ? (metadata?.colorHex ?? namedColorSwatch(value)) : null;
                return (
                  <label className={`browse-attribute-option${attributeValues.includes(filterValue) ? ' is-active' : ''}`} key={value}>
                    <input
                      type="checkbox"
                      name="attribute"
                      value={filterValue}
                      checked={attributeValues.includes(filterValue)}
                      onChange={(event) => toggleFilter('attribute', filterValue, event.target.checked)}
                    />
                    {swatchHex && <i className="attribute-color-swatch" style={{ backgroundColor: swatchHex }} />}
                    {item.displayType === 'image' && metadata?.imagePath && (
                      <img src={metadata.imagePath.startsWith('/') ? metadata.imagePath : `/${metadata.imagePath}`} alt="" />
                    )}
                    <span>{value}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}

        {variantColors.length > 0 && (
          <fieldset className="browse-attribute-filter">
            <legend>اللون</legend>
            <div className="browse-attribute-options">
              {variantColors.map((value) => {
                const hex = colorAttr?.optionMetadata?.[value]?.colorHex ?? namedColorSwatch(value);
                const imgPath = colorAttr?.optionMetadata?.[value]?.imagePath;
                return (
                  <label className={`browse-attribute-option browse-color-option${colorValues.includes(value) ? ' is-active' : ''}`} key={value}>
                    <input
                      type="checkbox"
                      name="color"
                      value={value}
                      checked={colorValues.includes(value)}
                      onChange={(event) => toggleFilter('color', value, event.target.checked)}
                    />
                    {imgPath ? (
                      <img src={imgPath.startsWith('/') ? imgPath : `/${imgPath}`} alt="" />
                    ) : hex ? (
                      <i className="attribute-color-swatch" style={{ backgroundColor: hex }} />
                    ) : null}
                    <span>{value}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        {variantSizes.length > 0 && (
          <fieldset className="browse-attribute-filter">
            <legend>المقاس</legend>
            <div className="browse-attribute-options">
              {variantSizes.map((value) => (
                <label className={`browse-attribute-option browse-size-option${sizeValues.includes(value) ? ' is-active' : ''}`} key={value}>
                  <input
                    type="checkbox"
                    name="size"
                    value={value}
                    checked={sizeValues.includes(value)}
                    onChange={(event) => toggleFilter('size', value, event.target.checked)}
                  />
                  <span>{value}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div className="browse-filter-submit-row">
          <button className="btn" type="submit">تطبيق الفلاتر</button>
          {activeFilters.length > 0 && (
            <button
              className="btn ghost"
              type="button"
              onClick={() => {
                setParams(new URLSearchParams());
                setDrawerOpen(false);
              }}
            >
              مسح الكل
            </button>
          )}
        </div>
      </form>

      {activeFilters.length > 0 && (
        <div className="active-filters" aria-label="الفلاتر النشطة">
          <span className="muted small">الفلاتر النشطة:</span>
          {activeFilters.map(([key, value, label], index) => (
            <button
              className="filter-chip"
              type="button"
              key={`${key}:${value}:${index}`}
              onClick={() => (key === 'attribute' || key === 'color' || key === 'size' ? toggleFilter(key, value, false) : update(key, ''))}
            >
              {label}<span aria-hidden="true"> ×</span><span className="sr-only"> إزالة</span>
            </button>
          ))}
          <button className="text-button" type="button" onClick={() => setParams(new URLSearchParams())}>مسح الكل</button>
        </div>
      )}

      {error && (
        <div className="state-panel state-error" role="alert">
          <div><strong>تعذر عرض المنتجات</strong><p>{error}</p></div>
          <button className="button button-outline" type="button" onClick={() => setRetryCount((count) => count + 1)}>إعادة المحاولة</button>
        </div>
      )}

      {loading && (
        <div className="product-skeleton-grid browse-skeletons" role="status" aria-label="جارٍ تحميل المنتجات">
          {Array.from({ length: 10 }, (_, index) => <span key={index} />)}
        </div>
      )}

      {!loading && !error && <p className="results-count" aria-live="polite">{formatNumber(total)} منتج</p>}

      {!loading && !error && items.length === 0 && (
        <div className="empty-state">
          <strong>لا توجد نتائج مطابقة</strong>
          <p>جرّب تغيير كلمات البحث أو نطاق السعر أو إزالة بعض الفلاتر لعرض منتجات أخرى.</p>
          {activeFilters.length > 0 && (
            <button className="button button-outline" type="button" onClick={() => setParams(new URLSearchParams())}>
              مسح الفلاتر
            </button>
          )}
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <div className="product-grid">
          {items.map((item) => (
            <ProductCard key={item.slug} item={item} />
          ))}
        </div>
      )}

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
