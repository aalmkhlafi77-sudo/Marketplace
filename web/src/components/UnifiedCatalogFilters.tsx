import FilterTrigger from './FilterTrigger';
import { FormEvent, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import ProductCard, { type ProductListItem } from './ProductCard';
import MobileFilterDrawer from './MobileFilterDrawer';
import { flattenCategoryTree, type CategoryTreeItem } from '../lib/category-tree';
import { currencyLabel, formatNumber, majorStringToMinorInt } from '../lib/catalog';
import { namedColorSwatch } from '../lib/color-swatch';
import { useCatalogCity } from '../contexts/CatalogCity';

export interface UnifiedFilterCategory {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  icon?: string | null;
  imagePath?: string | null;
}

export interface UnifiedFilterCityOption {
  id: string;
  slug: string;
  name: string;
}

export interface UnifiedFilterBrandOption {
  id: string;
  slug: string;
  name: string;
}

export interface UnifiedFilterStoreOption {
  id: string;
  slug: string;
  name: string;
  city: { slug: string; name: string } | null;
}

export interface UnifiedFilterAttributeOption {
  id: string;
  name: string;
  slug: string;
  options: string[];
  displayType: 'select' | 'buttons' | 'color' | 'image';
  useInFilters: boolean;
  swatchSize: 'small' | 'medium' | 'large';
  optionMetadata: Record<string, { colorHex?: string; imagePath?: string }>;
}

export interface UnifiedFilterState {
  q: string;
  city: string;
  store: string;
  category: string;
  brand: string;
  state: string;
  colors: string[];
  sizes: string[];
  attributes: string[];
  min: string;
  max: string;
}

export const EMPTY_FILTER_STATE: UnifiedFilterState = {
  q: '',
  city: '',
  store: '',
  category: '',
  brand: '',
  state: '',
  colors: [],
  sizes: [],
  attributes: [],
  min: '',
  max: '',
};

interface FacetsResponse {
  colors: string[];
  sizes: string[];
  attributes: Record<string, string[]>;
}

export function serializeFilterQuery(state: UnifiedFilterState): URLSearchParams {
  const qs = new URLSearchParams();
  if (state.q.trim()) qs.set('q', state.q.trim());
  if (state.city) qs.set('city', state.city);
  if (state.store) qs.set('store', state.store);
  if (state.category) qs.set('category', state.category);
  if (state.brand) qs.set('brand', state.brand);
  if (state.state === 'available' || state.state === 'coming_soon') qs.set('state', state.state);
  if (state.min.trim()) qs.set('min', state.min.trim());
  if (state.max.trim()) qs.set('max', state.max.trim());
  for (const c of state.colors) qs.append('color', c);
  for (const s of state.sizes) qs.append('size', s);
  for (const a of state.attributes) qs.append('attribute', a);
  return qs;
}

function hasAnyValues(state: UnifiedFilterState): boolean {
  return Boolean(
    state.q.trim() ||
    state.city ||
    state.store ||
    state.category ||
    state.brand ||
    state.state ||
    state.min.trim() ||
    state.max.trim() ||
    state.colors.length > 0 ||
    state.sizes.length > 0 ||
    state.attributes.length > 0,
  );
}

function countExtendedFilters(state: UnifiedFilterState): number {
  return (
    (state.q.trim() ? 1 : 0) +
    (state.min.trim() ? 1 : 0) +
    (state.max.trim() ? 1 : 0) +
    state.colors.length +
    state.sizes.length +
    state.attributes.length
  );
}

export default function UnifiedCatalogFilters({
  mode,
  categories: propCategories,
  cities: propCities,
  stores: propStores,
  brands: propBrands,
  attributes: propAttributes,
  facets: propFacets,
  currency: propCurrency,
  value,
  totalResults,
  onApply,
  onReset,
  activeChips,
}: {
  mode: 'home' | 'browse';
  categories?: UnifiedFilterCategory[];
  cities?: UnifiedFilterCityOption[];
  stores?: UnifiedFilterStoreOption[];
  brands?: UnifiedFilterBrandOption[];
  attributes?: UnifiedFilterAttributeOption[];
  facets?: FacetsResponse;
  currency?: string | null;
  value?: UnifiedFilterState;
  totalResults?: number;
  onApply?: (next: UnifiedFilterState) => void;
  onReset?: () => void;
  activeChips?: ReactNode;
}) {
  // Home local filter states (only authoritative when mode === 'home')
  const { city: sharedCity, setCity } = useCatalogCity();
  const [homeFilters, setHomeFilters] = useState<UnifiedFilterState>(EMPTY_FILTER_STATE);
  const homeApplied = { ...homeFilters, city: sharedCity };
  const effectiveValue = mode === 'browse' ? (value ?? EMPTY_FILTER_STATE) : homeApplied;
  const [draft, setDraft] = useState<UnifiedFilterState>(effectiveValue);
  const [expanded, setExpanded] = useState<boolean>(
    () => mode === 'browse' || (typeof window !== 'undefined' ? window.innerWidth > 768 : true),
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const [drawerTotal, setDrawerTotal] = useState<number | null>(null);
  const [drawerLoadingCount, setDrawerLoadingCount] = useState(false);
  const [filterError, setFilterError] = useState<string | null>(null);
  const drawerTriggerRef = useRef<HTMLButtonElement>(null);

  // Sync draft whenever external URL-backed state changes (Browse chips / browser navigation)
  const serializedExternal = serializeFilterQuery(effectiveValue).toString();
  useEffect(() => {
    setDraft(effectiveValue);
    if (mode === 'browse' || countExtendedFilters(effectiveValue) > 0) {
      setExpanded(true);
    }
  }, [serializedExternal, mode]);

  // Shared metadata (uses parent-provided data if available, otherwise fetches cleanly from real APIs)
  const [localCategories, setLocalCategories] = useState<UnifiedFilterCategory[]>(propCategories ?? []);
  const [localCities, setLocalCities] = useState<UnifiedFilterCityOption[]>(propCities ?? []);
  const [localBrands, setLocalBrands] = useState<UnifiedFilterBrandOption[]>(propBrands ?? []);
  const [localStores, setLocalStores] = useState<UnifiedFilterStoreOption[]>(propStores ?? []);
  const [localAttributes, setLocalAttributes] = useState<UnifiedFilterAttributeOption[]>(propAttributes ?? []);
  const [localFacets, setLocalFacets] = useState<FacetsResponse>(propFacets ?? { colors: [], sizes: [], attributes: {} });
  const [localCurrency, setLocalCurrency] = useState<string | null>(propCurrency ?? 'SAR');

  // Home inline matching products preview
  const [matchedItems, setMatchedItems] = useState<ProductListItem[] | null>(null);
  const [matchedTotal, setMatchedTotal] = useState<number>(0);
  const [searching, setSearching] = useState(false);

  const categories = propCategories && propCategories.length > 0 ? propCategories : localCategories;
  const cities = propCities ?? localCities;
  const brands = propBrands ?? localBrands;
  const stores = propStores ?? localStores;
  const attributes = propAttributes ?? localAttributes;
  const facets = propFacets ?? localFacets;
  const activeCurrency = propCurrency ?? localCurrency;
  const unitLabel = currencyLabel(activeCurrency);

  useEffect(() => {
    if (propCategories && propCategories.length > 0 && propCities && propBrands && propCurrency !== undefined) return;
    let active = true;
    Promise.all([
      propCategories && propCategories.length > 0
        ? Promise.resolve({ categories: propCategories })
        : api<{ categories: UnifiedFilterCategory[] }>('GET', '/api/categories').catch(() => ({ categories: [] as UnifiedFilterCategory[] })),
      propCities
        ? Promise.resolve({ cities: propCities })
        : api<{ cities: UnifiedFilterCityOption[] }>('GET', '/api/cities').catch(() => ({ cities: [] as UnifiedFilterCityOption[] })),
      propBrands
        ? Promise.resolve({ brands: propBrands })
        : api<{ brands: UnifiedFilterBrandOption[] }>('GET', '/api/brands').catch(() => ({ brands: [] as UnifiedFilterBrandOption[] })),
      propCurrency !== undefined
        ? Promise.resolve({ profile: { currency: propCurrency } })
        : api<{ profile?: { currency?: string | null } }>('GET', '/api/profile').catch(() => ({ profile: { currency: 'SAR' } })),
    ]).then(([catRes, cityRes, brandRes, profRes]) => {
      if (!active) return;
      if (!propCategories?.length) setLocalCategories(catRes.categories ?? []);
      if (!propCities) setLocalCities(cityRes.cities ?? []);
      if (!propBrands) setLocalBrands(brandRes.brands ?? []);
      if (propCurrency === undefined && profRes.profile?.currency) setLocalCurrency(profRes.profile.currency);
    });
    return () => { active = false; };
  }, [propCategories, propCities, propBrands, propCurrency]);

  // City -> Stores cascade (skipped if parent already manages propStores synced to city)
  useEffect(() => {
    if (propStores !== undefined && mode === 'browse') return;
    let active = true;
    const qs = new URLSearchParams({ limit: '50', offset: '0' });
    if (draft.city) qs.set('city', draft.city);
    api<{ stores: UnifiedFilterStoreOption[] }>('GET', `/api/stores?${qs.toString()}`)
      .then((res) => {
        if (!active) return;
        setLocalStores(res.stores ?? []);
      })
      .catch(() => active && setLocalStores([]));
    return () => { active = false; };
  }, [draft.city, propStores, mode]);

  // Category -> Attributes + Facets cascade (skipped if parent Browse manages them directly)
  useEffect(() => {
    if (propAttributes !== undefined && propFacets !== undefined && mode === 'browse') return;
    let active = true;
    const query = draft.category ? `?category=${encodeURIComponent(draft.category)}` : '';
    Promise.all([
      api<{ attributes: UnifiedFilterAttributeOption[] }>('GET', `/api/attributes${query}`),
      api<FacetsResponse>('GET', `/api/facets${query}`),
    ])
      .then(([attrRes, facetRes]) => {
        if (!active) return;
        setLocalAttributes(attrRes.attributes ?? []);
        setLocalFacets(facetRes ?? { colors: [], sizes: [], attributes: {} });
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [draft.category, propAttributes, propFacets, mode]);

  // Home live results fetch whenever homeApplied has any active filter
  const homeAppliedKey = serializeFilterQuery(homeApplied).toString();
  useEffect(() => {
    if (mode !== 'home') return;
    if (!hasAnyValues(homeApplied)) {
      setMatchedItems(null);
      setMatchedTotal(0);
      return;
    }
    let active = true;
    setSearching(true);
    const qs = new URLSearchParams({ limit: '10', offset: '0' });
    if (homeApplied.q.trim()) qs.set('q', homeApplied.q.trim());
    if (homeApplied.city) qs.set('city', homeApplied.city);
    if (homeApplied.store) qs.set('store', homeApplied.store);
    if (homeApplied.category) qs.set('category', homeApplied.category);
    if (homeApplied.brand) qs.set('brand', homeApplied.brand);
    if (homeApplied.state === 'available' || homeApplied.state === 'coming_soon') qs.set('state', homeApplied.state);
    for (const c of homeApplied.colors) qs.append('color', c);
    for (const s of homeApplied.sizes) qs.append('size', s);
    for (const a of homeApplied.attributes) qs.append('attribute', a);
    const apiMin = majorStringToMinorInt(homeApplied.min, activeCurrency);
    const apiMax = majorStringToMinorInt(homeApplied.max, activeCurrency);
    if ((homeApplied.min.trim() && apiMin === null) || (homeApplied.max.trim() && apiMax === null) || (apiMin !== null && apiMax !== null && BigInt(apiMin) > BigInt(apiMax))) {
      setFilterError('أدخل حدود سعر صحيحة؛ الحد الأدنى لا يتجاوز الأعلى، وبحد أقصى منزلتين للريال.');
      setMatchedItems([]); setMatchedTotal(0); setSearching(false);
      return;
    }
    if (apiMin !== null) qs.set('priceMin', apiMin);
    if (apiMax !== null) qs.set('priceMax', apiMax);

    api<{ items: ProductListItem[]; total: number }>('GET', `/api/products?${qs.toString()}`)
      .then((res) => {
        if (!active) return;
        setMatchedItems(res.items ?? []);
        setMatchedTotal(res.total ?? 0);
      })
      .catch(() => active && setMatchedItems([]))
      .finally(() => active && setSearching(false));
    return () => { active = false; };
  }, [mode, homeAppliedKey, activeCurrency]);

  // Live preview count while mobile RTL filter drawer is open
  const draftSerialized = serializeFilterQuery(draft).toString();
  useEffect(() => {
    if (!drawerOpen) return;
    let active = true;
    const qs = new URLSearchParams({ limit: '1', offset: '0' });
    if (draft.q.trim()) qs.set('q', draft.q.trim());
    if (draft.city) qs.set('city', draft.city);
    if (draft.store) qs.set('store', draft.store);
    if (draft.category) qs.set('category', draft.category);
    if (draft.brand) qs.set('brand', draft.brand);
    if (draft.state === 'available' || draft.state === 'coming_soon') qs.set('state', draft.state);
    for (const c of draft.colors) qs.append('color', c);
    for (const s of draft.sizes) qs.append('size', s);
    for (const a of draft.attributes) qs.append('attribute', a);
    const apiMin = majorStringToMinorInt(draft.min, activeCurrency);
    const apiMax = majorStringToMinorInt(draft.max, activeCurrency);
    if ((draft.min.trim() && apiMin === null) || (draft.max.trim() && apiMax === null) || (apiMin !== null && apiMax !== null && BigInt(apiMin) > BigInt(apiMax))) {
      setDrawerTotal(null);
      return;
    }
    if (apiMin !== null) qs.set('priceMin', apiMin);
    if (apiMax !== null) qs.set('priceMax', apiMax);
    setDrawerLoadingCount(true);
    api<{ total: number }>('GET', `/api/products?${qs.toString()}`)
      .then((res) => active && setDrawerTotal(res.total ?? 0))
      .catch(() => active && setDrawerTotal(null))
      .finally(() => active && setDrawerLoadingCount(false));
    return () => { active = false; };
  }, [drawerOpen, draftSerialized, activeCurrency]);

  const commitState = (next: UnifiedFilterState) => {
    setDraft(next);
    const min = majorStringToMinorInt(next.min, activeCurrency), max = majorStringToMinorInt(next.max, activeCurrency);
    if ((next.min.trim() && min === null) || (next.max.trim() && max === null) || (min !== null && max !== null && BigInt(min) > BigInt(max))) {
      setFilterError('أدخل حدود سعر صحيحة؛ الحد الأدنى لا يتجاوز الأعلى، وبحد أقصى منزلتين للريال.');
      return;
    }
    setFilterError(null);
    if (mode === 'browse') {
      onApply?.(next);
    } else {
      setHomeFilters(next);
      setCity(next.city);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    commitState(draft);
  };

  const handleClear = () => {
    setFilterError(null);
    setDraft(EMPTY_FILTER_STATE);
    if (mode === 'browse') {
      onReset?.();
      if (!onReset) onApply?.(EMPTY_FILTER_STATE);
    } else {
      setHomeFilters(EMPTY_FILTER_STATE);
      setCity('');
    }
  };

  const toggleListValue = (key: 'colors' | 'sizes' | 'attributes', itemValue: string) => {
    const exists = draft[key].includes(itemValue);
    const nextList = exists
      ? draft[key].filter((v) => v !== itemValue)
      : [...draft[key], itemValue];
    commitState({ ...draft, [key]: nextList });
  };

  const flatCategories = flattenCategoryTree(categories as CategoryTreeItem[]);
  const colorAttribute = attributes.find((a) => a.slug === 'color');
  const sizeAttribute = attributes.find((a) => a.slug === 'size');
  const colorValues = facets.colors.length ? facets.colors : (colorAttribute?.options ?? []);
  const sizeValues = facets.sizes.length ? facets.sizes : (sizeAttribute?.options ?? []);
  const extraAttributes = attributes.filter(
    (attr) =>
      attr.slug !== 'color' &&
      attr.slug !== 'size' &&
      attr.useInFilters &&
      ((facets.attributes[attr.slug]?.length ?? 0) > 0 || (mode === 'home' && attr.options.length > 0)),
  );

  const browseQuery = serializeFilterQuery(draft);
  const browseHref = browseQuery.toString() ? `/products?${browseQuery.toString()}` : '/products';

  const hasActiveFilter = hasAnyValues(effectiveValue) || hasAnyValues(draft);
  const activeFilterCount =
    (draft.q.trim() ? 1 : 0) +
    (draft.city ? 1 : 0) +
    (draft.store ? 1 : 0) +
    (draft.category ? 1 : 0) +
    (draft.brand ? 1 : 0) +
    (draft.state ? 1 : 0) +
    (draft.min.trim() ? 1 : 0) +
    (draft.max.trim() ? 1 : 0) +
    draft.colors.length +
    draft.sizes.length +
    draft.attributes.length;
  const hiddenCount = !expanded ? countExtendedFilters(draft) : 0;
  const displayTotal = mode === 'browse' ? totalResults : matchedTotal;

  const hasAnyControls =
    cities.length > 0 ||
    stores.length > 0 ||
    categories.length > 0 ||
    brands.length > 0 ||
    colorValues.length > 0 ||
    sizeValues.length > 0 ||
    extraAttributes.length > 0 ||
    mode === 'browse';

  if (!hasAnyControls) return null;

  return (
    <section
      className={`content-section attribute-discovery-section unified-filters-section${mode === 'browse' ? ' is-browse-mode' : ' is-home-mode'}`}
      aria-labelledby={mode === 'home' ? 'attribute-discovery-heading' : 'browse-filters-heading'}
    >
      <div className="section-heading unified-filters-head">
        <div>
          <span className="eyebrow">استكشاف متصل عبر السوق</span>
          <h2 id={mode === 'home' ? 'attribute-discovery-heading' : 'browse-filters-heading'}>
            ابحث حسب المدينة والتصنيف والمتجر والسمات
          </h2>
        </div>
        {mode === 'home' ? (
          <Link to={browseHref}>
            فتح الكتالوج الكامل <span aria-hidden="true">←</span>
          </Link>
        ) : (
          displayTotal !== undefined && (
            <span className="unified-filters-count" aria-live="polite">
              {formatNumber(displayTotal)} منتج
            </span>
          )
        )}
      </div>

      <form className="unified-filters-form" onSubmit={handleSubmit} aria-label="فلاتر المنتجات الموحدة">
        {filterError && <p className="error" role="alert">{filterError}</p>}
        {/* Primary Row: Shared Order & Labels across Home and Browse (R14: City -> Category -> Store -> Brand -> State) */}
        <div className="discovery-toolbar" role="region" aria-label="الفلاتر الأساسية">
          <label className="discovery-select-field">
            <span>المدينة</span>
            <select
              name="city"
              aria-label="المدينة"
              value={draft.city}
              onChange={(event) => commitState({ ...draft, city: event.target.value, store: '' })}
            >
              <option value="">كل المدن</option>
              {cities.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
            </select>
          </label>

          <label className="discovery-select-field">
            <span>التصنيف</span>
            <select
              name="category"
              aria-label="التصنيف"
              value={draft.category}
              onChange={(event) => commitState({ ...draft, category: event.target.value, attributes: [] })}
            >
              <option value="">كل التصنيفات</option>
              {flatCategories.map((cat) => (
                <option key={cat.id} value={cat.slug}>
                  {'\u00A0\u00A0'.repeat(cat.depth)}{cat.depth > 0 ? '— ' : ''}{cat.name}
                </option>
              ))}
            </select>
          </label>

          <label className="discovery-select-field">
            <span>المتجر</span>
            <select
              name="store"
              aria-label="المتجر"
              value={draft.store}
              onChange={(event) => commitState({ ...draft, store: event.target.value })}
            >
              <option value="">{draft.city ? 'كل متاجر المدينة' : 'كل المتاجر'}</option>
              {stores.map((s) => (
                <option key={s.id} value={s.slug}>
                  {s.name}{!draft.city && s.city ? ` (${s.city.name})` : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="discovery-select-field">
            <span>العلامة التجارية</span>
            <select
              name="brand"
              aria-label="العلامة التجارية"
              value={draft.brand}
              onChange={(event) => commitState({ ...draft, brand: event.target.value })}
            >
              <option value="">كل العلامات التجارية</option>
              {brands.map((b) => <option key={b.id} value={b.slug}>{b.name}</option>)}
            </select>
          </label>

          <label className="discovery-select-field">
            <span>حالة التوفر</span>
            <select
              name="state"
              aria-label="حالة التوفر"
              value={draft.state}
              onChange={(event) => commitState({ ...draft, state: event.target.value })}
            >
              <option value="">كل حالات التوفر</option>
              <option value="available">متاح حالياً</option>
              <option value="coming_soon">قريباً</option>
            </select>
          </label>

          <div className="discovery-toolbar-actions">
            <button type="submit" className="button button-compact discovery-apply-btn">
              تطبيق الفلاتر
            </button>
            <FilterTrigger type="button" className="button button-outline button-compact discovery-expand-btn"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
            >
              <span>{expanded ? 'إخفاء المتقدمة' : 'بحث، سعر وسمات'}</span>
              {hiddenCount > 0 && <span className="mobile-filter-count">{formatNumber(hiddenCount)}</span>}
            </FilterTrigger>
            {hasActiveFilter && (
              <button type="button" className="text-button discovery-reset-btn" onClick={handleClear}>
                إزالة الفلاتر
              </button>
            )}
          </div>
        </div>

        {/* Expanded Section: Search + Price Range + Colors + Sizes + Custom Attributes */}
        {expanded && (
          <div className="discovery-expanded-body">
            <div className="discovery-search-price-row">
              <label className="discovery-select-field discovery-search-field">
                <span>كلمات البحث</span>
                <input
                  name="q"
                  type="search"
                  value={draft.q}
                  onChange={(event) => setDraft({ ...draft, q: event.target.value })}
                  placeholder="بحث بالاسم أو الوصف أو اللون أو الخامة"
                  aria-label="كلمات البحث"
                />
              </label>

              <label className="discovery-select-field">
                <span>أقل سعر ({unitLabel})</span>
                <div className="browse-price-input-wrap">
                  <input
                    name="min"
                    value={draft.min}
                    onChange={(event) => setDraft({ ...draft, min: event.target.value })}
                    placeholder="مثال: 200"
                    inputMode="decimal"
                    aria-label={`أقل سعر بـ ${unitLabel}`}
                  />
                  <span className="browse-price-unit" aria-hidden="true">{unitLabel}</span>
                </div>
              </label>

              <label className="discovery-select-field">
                <span>أعلى سعر ({unitLabel})</span>
                <div className="browse-price-input-wrap">
                  <input
                    name="max"
                    value={draft.max}
                    onChange={(event) => setDraft({ ...draft, max: event.target.value })}
                    placeholder="مثال: 2000"
                    inputMode="decimal"
                    aria-label={`أعلى سعر بـ ${unitLabel}`}
                  />
                  <span className="browse-price-unit" aria-hidden="true">{unitLabel}</span>
                </div>
              </label>
            </div>

            {(colorValues.length > 0 || sizeValues.length > 0 || extraAttributes.length > 0) && (
              <div className="attribute-discovery-grid">
                {colorValues.length > 0 && (
                  <div className="attribute-discovery-panel">
                    <div className="attribute-panel-head">
                      <h3>اللون</h3>
                      <span className="attribute-panel-count">{formatNumber(colorValues.length)} ألوان</span>
                    </div>
                    <div className="discovery-color-list">
                      {colorValues.map((color) => {
                        const hex = colorAttribute?.optionMetadata?.[color]?.colorHex ?? namedColorSwatch(color);
                        const imgPath = colorAttribute?.optionMetadata?.[color]?.imagePath;
                        const imgUrl = imgPath ? (imgPath.startsWith('/') || imgPath.startsWith('http') ? imgPath : `/${imgPath}`) : '';
                        const active = draft.colors.includes(color);
                        return (
                          <label
                            key={color}
                            className={`discovery-color-link${active ? ' is-selected' : ''}`}
                          >
                            <input
                              type="checkbox"
                              name="color"
                              value={color}
                              className="discovery-check-input"
                              checked={active}
                              onChange={() => toggleListValue('colors', color)}
                            />
                            {imgUrl ? (
                              <img className="discovery-attr-thumb" src={imgUrl} alt="" />
                            ) : (
                              <span
                                className="discovery-color-dot"
                                style={{ backgroundColor: hex ?? '#cbd2cd' }}
                                aria-hidden="true"
                              />
                            )}
                            <span>{color}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {sizeValues.length > 0 && (
                  <div className="attribute-discovery-panel">
                    <div className="attribute-panel-head">
                      <h3>المقاس</h3>
                      <span className="attribute-panel-count">{formatNumber(sizeValues.length)} مقاسات</span>
                    </div>
                    <div className="discovery-chip-list">
                      {sizeValues.map((size) => {
                        const active = draft.sizes.includes(size);
                        return (
                          <label
                            key={size}
                            className={`discovery-size-link${active ? ' is-selected' : ''}`}
                          >
                            <input
                              type="checkbox"
                              name="size"
                              value={size}
                              className="discovery-check-input"
                              checked={active}
                              onChange={() => toggleListValue('sizes', size)}
                            />
                            <span>{size}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {extraAttributes.map((attr) => {
                  const vals = (facets.attributes[attr.slug]?.length ? facets.attributes[attr.slug] : attr.options) ?? [];
                  if (!vals.length) return null;
                  return (
                    <div className="attribute-discovery-panel" key={attr.id}>
                      <div className="attribute-panel-head">
                        <h3>{attr.slug === 'usage' ? 'الاستخدام' : attr.name}</h3>
                        <span className="attribute-panel-count">{formatNumber(vals.length)} خيارات</span>
                      </div>
                      <div className={`discovery-chip-list swatch-${attr.swatchSize}`}>
                        {vals.map((val) => {
                          const token = `${attr.slug}:${val}`;
                          const active = draft.attributes.includes(token);
                          const meta = attr.optionMetadata?.[val];
                          const hex = attr.displayType === 'color' ? (meta?.colorHex ?? namedColorSwatch(val)) : undefined;
                          const img = attr.displayType === 'image' ? meta?.imagePath : undefined;
                          const imgUrl = img ? (img.startsWith('/') || img.startsWith('http') ? img : `/${img}`) : '';
                          return (
                            <label
                              key={val}
                              className={`discovery-attr-link${active ? ' is-selected' : ''}`}
                            >
                              <input
                                type="checkbox"
                                name="attribute"
                                value={token}
                                className="discovery-check-input"
                                checked={active}
                                onChange={() => toggleListValue('attributes', token)}
                              />
                              {hex && <span className="discovery-color-dot" style={{ backgroundColor: hex }} aria-hidden="true" />}
                              {imgUrl && <img className="discovery-attr-thumb" src={imgUrl} alt="" />}
                              <span>{val}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </form>

      {activeChips}

      {/* Mobile Compact Summary + Quick Swipe Chips & Drawer Trigger */}
      <div className="mobile-filter-quick-strip">
        <div className="mobile-filter-quick-head">
          <label className="quick-city-picker">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
            <span aria-hidden="true">{cities.find(city => city.slug === effectiveValue.city)?.name || 'اختر منطقتك'}</span>
            <select aria-label="اختر منطقتك" value={effectiveValue.city} onChange={event => commitState({ ...effectiveValue, city: event.target.value, store: '' })}>
              <option value="">جميع المناطق</option>
              {cities.map(city => <option key={city.id} value={city.slug}>{city.name}</option>)}
            </select>
          </label>
          <FilterTrigger type="button" className="button button-outline button-compact mobile-filter-inline-trigger"
            aria-expanded={drawerOpen}
            onClick={event => { drawerTriggerRef.current = event.currentTarget; setDrawerOpen(true); }}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M3 5h18l-7 8.5V19l-4 2v-7.5L3 5z" />
            </svg>
            <span>تصفية متقدمة</span>
            {activeFilterCount > 0 && <span className="mobile-filter-count">{formatNumber(activeFilterCount)}</span>}
          </FilterTrigger>
          {hasActiveFilter && (
            <button type="button" className="text-button mobile-filter-quick-reset" onClick={handleClear}>
              إعادة ضبط
            </button>
          )}
        </div>

        {(colorValues.length > 0 || sizeValues.length > 0) && (
          <div className="mobile-swipe-chips-row" role="group" aria-label="اختيارات سريعة للون والمقاس">
            {colorValues.slice(0, 10).map((color) => {
              const hex = colorAttribute?.optionMetadata?.[color]?.colorHex ?? namedColorSwatch(color);
              const active = draft.colors.includes(color);
              return (
                <button
                  key={`q-color-${color}`}
                  type="button"
                  aria-pressed={active}
                  className={`mobile-swipe-chip${active ? ' is-selected' : ''}`}
                  onClick={() => toggleListValue('colors', color)}
                >
                  <span className="discovery-color-dot" style={{ backgroundColor: hex ?? '#cbd2cd' }} aria-hidden="true" />
                  <span>{color}</span>
                </button>
              );
            })}
            {sizeValues.slice(0, 10).map((size) => {
              const active = draft.sizes.includes(size);
              return (
                <button
                  key={`q-size-${size}`}
                  type="button"
                  aria-pressed={active}
                  className={`mobile-swipe-chip${active ? ' is-selected' : ''}`}
                  onClick={() => toggleListValue('sizes', size)}
                >
                  <span>مقاس {size}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Home Live Filtered Products Preview */}
      {mode === 'home' && hasAnyValues(homeApplied) && (
        <div className="discovery-live-results" aria-live="polite">
          <div className="discovery-live-head">
            <strong>
              {searching
                ? 'جارٍ تحديث النتائج…'
                : `المنتجات المطابقة (${formatNumber(matchedTotal)})`}
            </strong>
            <Link to={browseHref}>
              عرض كل النتائج في الكتالوج <span aria-hidden="true">←</span>
            </Link>
          </div>
          {searching ? (
            <div className="product-skeleton-grid"><span /><span /><span /><span /><span /></div>
          ) : matchedItems && matchedItems.length > 0 ? (
            <div className="product-grid">
              {matchedItems.map((product) => (
                <ProductCard key={product.slug} item={product} />
              ))}
            </div>
          ) : (
            <div className="empty-state compact-empty">
              <strong>لا توجد منتجات تطابق جميع الفلاتر المختارة</strong>
              <p>جرّب توسيع اختيار المدينة أو المتجر أو إزالة إحدى السمات.</p>
              <button type="button" className="button button-outline button-compact" onClick={handleClear}>
                إزالة الفلاتر
              </button>
            </div>
          )}
        </div>
      )}

      {/* Floating Mobile Filter Button (only inside product filter routes on mobile <= 768px) */}
      <FilterTrigger type="button" className="mobile-floating-filter-btn"
        aria-label={activeFilterCount > 0 ? `فتح فلاتر البحث (${formatNumber(activeFilterCount)} نشطة)` : 'فتح فلاتر البحث'}
        aria-expanded={drawerOpen}
        onClick={event => { drawerTriggerRef.current = event.currentTarget; setDrawerOpen(true); }}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 5h18l-7 8.5V19l-4 2v-7.5L3 5z" />
        </svg>
        <span>تصفية</span>
        {activeFilterCount > 0 && <span className="mobile-floating-filter-badge">{formatNumber(activeFilterCount)}</span>}
      </FilterTrigger>

      <MobileFilterDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        triggerRef={drawerTriggerRef}
        draft={draft}
        setDraft={setDraft}
        categories={categories}
        cities={cities}
        stores={stores}
        brands={brands}
        attributes={attributes}
        colorValues={colorValues}
        sizeValues={sizeValues}
        colorAttribute={colorAttribute}
        extraAttributes={extraAttributes}
        facetsAttributes={facets.attributes}
        unitLabel={unitLabel}
        previewTotal={drawerTotal}
        loadingCount={drawerLoadingCount}
        filterError={filterError}
        onApplyAndClose={(next) => {
          commitState(next);
          setDrawerOpen(false);
        }}
        onResetAll={handleClear}
      />
    </section>
  );
}
