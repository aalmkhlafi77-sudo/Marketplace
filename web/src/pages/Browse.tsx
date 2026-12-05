import { useEffect, useLayoutEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useCatalogCity } from '../contexts/CatalogCity';
import { api } from '../api';
import ProductCard, { type ProductListItem } from '../components/ProductCard';
import UnifiedCatalogFilters, {
  serializeFilterQuery,
  type UnifiedFilterAttributeOption,
  type UnifiedFilterBrandOption,
  type UnifiedFilterCityOption,
  type UnifiedFilterState,
  type UnifiedFilterStoreOption,
} from '../components/UnifiedCatalogFilters';
import type { CategoryTreeItem } from '../lib/category-tree';
import {
  currencyLabel,
  formatNumber,
  majorStringToMinorInt,
  minorIntToMajorString,
} from '../lib/catalog';

const PAGE_SIZE = 20;

export default function Browse() {
  const [params, setParams] = useSearchParams();
  const { key: catalogKey } = useLocation();
  const { city: sharedCity, setCity } = useCatalogCity();
  const explicitCity = params.get('city');
  const city = explicitCity ?? sharedCity;
  const catalogParams = new URLSearchParams(params);
  if (city) catalogParams.set('city', city);
  const catalogHref = catalogParams.size ? `/products?${catalogParams}` : '/products';
  useLayoutEffect(() => { if (explicitCity !== null) setCity(explicitCity); }, [explicitCity, setCity]);
  const [items, setItems] = useState<ProductListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [currency, setCurrency] = useState<string | null>('SAR');
  const [categories, setCategories] = useState<CategoryTreeItem[]>([]);
  const [cities, setCities] = useState<UnifiedFilterCityOption[]>([]);
  const [stores, setStores] = useState<UnifiedFilterStoreOption[]>([]);
  const [brands, setBrands] = useState<UnifiedFilterBrandOption[]>([]);
  const [attributes, setAttributes] = useState<UnifiedFilterAttributeOption[]>([]);
  const [variantColors, setVariantColors] = useState<string[]>([]);
  const [variantSizes, setVariantSizes] = useState<string[]>([]);
  const [attributeFacetValues, setAttributeFacetValues] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const brand = params.get('brand') ?? '';
  const attributeValues = params.getAll('attribute');
  const store = params.get('store') ?? '';
  const stateFilter = params.get('state') ?? '';
  const sortParam = params.get('sort');
  const sort = sortParam === 'price_asc' || sortParam === 'price_desc' ? sortParam : 'newest';
  const colorValues = params.getAll('color');
  const sizeValues = params.getAll('size');
  // `min`/`max` are major currency units; fallback to legacy minor-unit `priceMin`/`priceMax` if explicitly passed in URL
  const minMajor = params.get('min') ?? (params.get('priceMin') ? minorIntToMajorString(params.get('priceMin')!, currency) : '');
  const maxMajor = params.get('max') ?? (params.get('priceMax') ? minorIntToMajorString(params.get('priceMax')!, currency) : '');
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);

  useEffect(() => {
    let alive = true;
    Promise.all([
      api<{ categories: CategoryTreeItem[] }>('GET', '/api/categories'),
      api<{ cities: UnifiedFilterCityOption[] }>('GET', '/api/cities'),
      api<{ brands: UnifiedFilterBrandOption[] }>('GET', '/api/brands'),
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
    api<{ stores: UnifiedFilterStoreOption[] }>('GET', `/api/stores?${storeQuery.toString()}`)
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
      api<{ attributes: UnifiedFilterAttributeOption[] }>('GET', `/api/attributes${query}`),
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
    if (sort !== 'newest') qs.set('sort', sort);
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
  }, [q, category, brand, attributeValues.join('|'), city, store, sort, stateFilter, colorValues.join('|'), sizeValues.join('|'), minMajor, maxMajor, currency, page, retryCount]);

  function update(key: string, value: string) {
    const next = new URLSearchParams(catalogParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === 'min') next.delete('priceMin');
    if (key === 'max') next.delete('priceMax');
    if (key === 'city') {
      setCity(value);
      next.delete('store');
    }
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }

  function toggleFilter(key: string, value: string, checked: boolean) {
    const next = new URLSearchParams(catalogParams);
    const values = next.getAll(key).filter((item) => item !== value);
    next.delete(key);
    for (const item of values) next.append(key, item);
    if (checked) next.append(key, value);
    next.delete('page');
    setParams(next, { replace: true });
  }

  function clearFilters() {
    setCity('');
    setParams(new URLSearchParams(), { replace: true });
  }

  const unitLabel = currencyLabel(currency);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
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

  const filterState: UnifiedFilterState = {
    q,
    city,
    store,
    category,
    brand,
    state: stateFilter,
    colors: colorValues,
    sizes: sizeValues,
    attributes: attributeValues,
    min: minMajor,
    max: maxMajor,
  };

  const activeChipsNode = activeFilters.length > 0 ? (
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
      <button className="text-button" type="button" onClick={clearFilters}>
        إزالة الفلاتر
      </button>
    </div>
  ) : null;

  return (
    <section className="browse-page" data-catalog-scroll-ready={loading ? undefined : ''}>
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <Link to="/">الرئيسية</Link><span aria-hidden="true">/</span><Link to="/products">المنتجات</Link>
        {selectedCategory && <><span aria-hidden="true">/</span><span>{selectedCategory.name}</span></>}
      </nav>
      <div className="page-heading">
        <div>
          <span className="eyebrow">استكشف الكتالوج</span>
          <h1>{q ? 'نتائج البحث' : selectedCategory ? selectedCategory.name : 'كل المنتجات'}</h1>
          <p className="muted small">تصفح الكتالوج الكامل بنفس نظام الفلاتر الموحد في السوق.</p>
        </div>
      </div>

      <UnifiedCatalogFilters
        mode="browse"
        categories={categories}
        cities={cities}
        stores={stores}
        brands={brands}
        attributes={attributes}
        facets={{ colors: variantColors, sizes: variantSizes, attributes: attributeFacetValues }}
        currency={currency}
        value={filterState}
        totalResults={!loading && !error ? total : undefined}
        onApply={(next) => {
          setCity(next.city);
          const filters = new URLSearchParams(serializeFilterQuery(next));
          if (sort !== 'newest') filters.set('sort', sort);
          setParams(filters, { replace: true });
        }}
        onReset={clearFilters}
        activeChips={activeChipsNode}
      />

      <label className="discovery-select-field browse-sort">
        ترتيب المنتجات
        <select value={sort} onChange={event => update('sort', event.target.value === 'newest' ? '' : event.target.value)}>
          <option value="newest">الأحدث</option>
          <option value="price_asc">السعر من الأقل</option>
          <option value="price_desc">السعر من الأعلى</option>
        </select>
      </label>

      {error && (
        <div className="state-panel state-error" role="alert">
          <div><strong>تعذر عرض المنتجات</strong><p>{error}</p></div>
          <button className="button button-outline" type="button" onClick={() => setRetryCount((count) => count + 1)}>إعادة المحاولة</button>
        </div>
      )}

      {loading && items.length === 0 && (
        <div className="product-skeleton-grid browse-skeletons" role="status" aria-label="جارٍ تحميل المنتجات">
          {Array.from({ length: 10 }, (_, index) => <span key={index} />)}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="empty-state">
          <strong>لا توجد نتائج مطابقة</strong>
          <p>جرّب تغيير كلمات البحث أو نطاق السعر أو إزالة بعض الفلاتر لعرض منتجات أخرى.</p>
          {activeFilters.length > 0 && (
            <button className="button button-outline" type="button" onClick={clearFilters}>
              إزالة الفلاتر
            </button>
          )}
        </div>
      )}

      {!error && items.length > 0 && (
        <div className="product-grid" aria-busy={loading}>
          {items.map((item) => (
            <ProductCard key={item.slug} item={item} catalogHref={catalogHref} catalogKey={catalogKey} />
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
