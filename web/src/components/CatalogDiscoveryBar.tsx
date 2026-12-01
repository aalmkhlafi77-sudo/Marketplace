import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import ProductCard, { type ProductListItem } from './ProductCard';
import { flattenCategoryTree, type CategoryTreeItem } from '../lib/category-tree';
import { formatNumber } from '../lib/catalog';
import { namedColorSwatch } from '../lib/color-swatch';
import { categoryBrowseHref } from '../lib/navigation';

export interface DiscoveryCategory {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  icon: string | null;
  imagePath: string | null;
}

interface CityOption { id: string; slug: string; name: string }
interface BrandOption { id: string; slug: string; name: string }
interface StoreOption { id: string; slug: string; name: string; city: { slug: string; name: string } | null }
interface AttributeOption {
  id: string;
  name: string;
  slug: string;
  options: string[];
  displayType: 'select' | 'buttons' | 'color' | 'image';
  useInFilters: boolean;
  swatchSize: 'small' | 'medium' | 'large';
  optionMetadata: Record<string, { colorHex?: string; imagePath?: string }>;
}
interface FacetsResponse {
  colors: string[];
  sizes: string[];
  attributes: Record<string, string[]>;
}

export function CategoryHierarchyStrip({
  categories,
  title = 'استكشف الأقسام والفروع',
  eyebrow = 'دليل التصنيفات',
  limit = 4,
}: {
  categories: DiscoveryCategory[];
  title?: string;
  eyebrow?: string;
  limit?: number;
}) {
  const roots = categories.filter((c) => c.parentId === null).slice(0, limit);
  if (!roots.length) return null;

  return (
    <section className="content-section discovery-hierarchy-section" aria-labelledby="category-hierarchy-heading">
      <div className="section-heading">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2 id="category-hierarchy-heading">{title}</h2>
        </div>
        <Link to="/products">تصفح كل التصنيفات <span aria-hidden="true">←</span></Link>
      </div>
      <div className="category-hierarchy-grid">
        {roots.map((root) => {
          const children = categories.filter((item) => item.parentId === root.id);
          return (
            <article className="category-hierarchy-card" key={root.id}>
              <Link className="category-hierarchy-cover" to={categoryBrowseHref(root.slug)}>
                {root.imagePath ? (
                  <img src={`/${root.imagePath}`} alt={root.name} loading="lazy" />
                ) : (
                  <span className="category-hierarchy-fallback" aria-hidden="true">{root.icon || '◇'}</span>
                )}
              </Link>
              <div className="category-hierarchy-body">
                <h3>
                  <Link to={categoryBrowseHref(root.slug)}>{root.name}</Link>
                </h3>
                {children.length > 0 ? (
                  <ul className="category-sublinks" aria-label={`التصنيفات الفرعية لـ ${root.name}`}>
                    {children.slice(0, 4).map((child) => (
                      <li key={child.id}>
                        <Link to={categoryBrowseHref(child.slug)}>{child.name}</Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="category-sublink-note">عرض جميع المنتجات المتاحة</p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default function CatalogDiscoveryBar({
  categories = [],
  showCategoryTree = true,
}: {
  categories?: DiscoveryCategory[];
  showCategoryTree?: boolean;
}) {
  const [cities, setCities] = useState<CityOption[]>([]);
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [attributes, setAttributes] = useState<AttributeOption[]>([]);
  const [facets, setFacets] = useState<FacetsResponse>({ colors: [], sizes: [], attributes: {} });

  const [selectedCity, setSelectedCity] = useState('');
  const [selectedStore, setSelectedStore] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedState, setSelectedState] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedAttribute, setSelectedAttribute] = useState('');

  const [matchedItems, setMatchedItems] = useState<ProductListItem[] | null>(null);
  const [matchedTotal, setMatchedTotal] = useState<number>(0);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      api<{ cities: CityOption[] }>('GET', '/api/cities').catch(() => ({ cities: [] as CityOption[] })),
      api<{ brands: BrandOption[] }>('GET', '/api/brands').catch(() => ({ brands: [] as BrandOption[] })),
    ]).then(([cityRes, brandRes]) => {
      if (!active) return;
      setCities(cityRes.cities ?? []);
      setBrands(brandRes.brands ?? []);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({ limit: '50', offset: '0' });
    if (selectedCity) qs.set('city', selectedCity);
    api<{ stores: StoreOption[] }>('GET', `/api/stores?${qs.toString()}`)
      .then((res) => {
        if (!active) return;
        const nextStores = res.stores ?? [];
        setStores(nextStores);
        setSelectedStore((current) => (current && !nextStores.some((s) => s.slug === current) ? '' : current));
      })
      .catch(() => active && setStores([]));
    return () => { active = false; };
  }, [selectedCity]);

  useEffect(() => {
    let active = true;
    const query = selectedCategory ? `?category=${encodeURIComponent(selectedCategory)}` : '';
    Promise.all([
      api<{ attributes: AttributeOption[] }>('GET', `/api/attributes${query}`),
      api<FacetsResponse>('GET', `/api/facets${query}`),
    ])
      .then(([attrRes, facetRes]) => {
        if (!active) return;
        setAttributes(attrRes.attributes ?? []);
        setFacets(facetRes ?? { colors: [], sizes: [], attributes: {} });
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [selectedCategory]);

  const hasActiveFilter = Boolean(
    selectedCity || selectedStore || selectedCategory || selectedBrand || selectedState || selectedColor || selectedSize || selectedAttribute,
  );

  useEffect(() => {
    if (!hasActiveFilter) {
      setMatchedItems(null);
      setMatchedTotal(0);
      return;
    }
    let active = true;
    setSearching(true);
    const qs = new URLSearchParams({ limit: '10', offset: '0' });
    if (selectedCity) qs.set('city', selectedCity);
    if (selectedStore) qs.set('store', selectedStore);
    if (selectedCategory) qs.set('category', selectedCategory);
    if (selectedBrand) qs.set('brand', selectedBrand);
    if (selectedState) qs.set('state', selectedState);
    if (selectedColor) qs.append('color', selectedColor);
    if (selectedSize) qs.append('size', selectedSize);
    if (selectedAttribute) qs.append('attribute', selectedAttribute);

    api<{ items: ProductListItem[]; total: number }>('GET', `/api/products?${qs.toString()}`)
      .then((res) => {
        if (!active) return;
        setMatchedItems(res.items ?? []);
        setMatchedTotal(res.total ?? 0);
      })
      .catch(() => active && setMatchedItems([]))
      .finally(() => active && setSearching(false));
    return () => { active = false; };
  }, [hasActiveFilter, selectedCity, selectedStore, selectedCategory, selectedBrand, selectedState, selectedColor, selectedSize, selectedAttribute]);

  const flatCategories = flattenCategoryTree(categories as CategoryTreeItem[]);
  const colorAttribute = attributes.find((a) => a.slug === 'color');
  const sizeAttribute = attributes.find((a) => a.slug === 'size');
  const colorValues = facets.colors.length ? facets.colors : (colorAttribute?.options ?? []);
  const sizeValues = facets.sizes.length ? facets.sizes : (sizeAttribute?.options ?? []);
  const extraAttributes = attributes.filter(
    (attr) => attr.slug !== 'color' && attr.slug !== 'size' && attr.useInFilters && (attr.options.length > 0 || (facets.attributes[attr.slug]?.length ?? 0) > 0),
  );

  const browseQuery = new URLSearchParams();
  if (selectedCity) browseQuery.set('city', selectedCity);
  if (selectedStore) browseQuery.set('store', selectedStore);
  if (selectedCategory) browseQuery.set('category', selectedCategory);
  if (selectedBrand) browseQuery.set('brand', selectedBrand);
  if (selectedState) browseQuery.set('state', selectedState);
  if (selectedColor) browseQuery.append('color', selectedColor);
  if (selectedSize) browseQuery.append('size', selectedSize);
  if (selectedAttribute) browseQuery.append('attribute', selectedAttribute);
  const browseHref = browseQuery.toString() ? `/products?${browseQuery.toString()}` : '/products';

  const clearAll = () => {
    setSelectedCity('');
    setSelectedStore('');
    setSelectedCategory('');
    setSelectedBrand('');
    setSelectedState('');
    setSelectedColor('');
    setSelectedSize('');
    setSelectedAttribute('');
  };

  const hasSubcategories = categories.some((c) => c.parentId !== null);
  const hasAnyControls = cities.length > 0 || stores.length > 0 || colorValues.length > 0 || sizeValues.length > 0 || extraAttributes.length > 0;

  if (!hasAnyControls && !(showCategoryTree && hasSubcategories)) return null;

  return (
    <div className="catalog-discovery-wrap">
      {showCategoryTree && hasSubcategories && <CategoryHierarchyStrip categories={categories} />}

      {hasAnyControls && (
        <section className="content-section attribute-discovery-section" aria-labelledby="attribute-discovery-heading">
          <div className="section-heading">
            <div>
              <span className="eyebrow">استكشاف متصل عبر السوق</span>
              <h2 id="attribute-discovery-heading">ابحث حسب المدينة والمتجر والسمات</h2>
            </div>
            <Link to={browseHref}>فتح الكتالوج الكامل <span aria-hidden="true">←</span></Link>
          </div>

          {/* Connected Multi-Axis Filter Ribbon */}
          <div className="discovery-toolbar" role="region" aria-label="تصفية سريعة متصلة">
            <label className="discovery-select-field">
              <span>المدينة</span>
              <select
                aria-label="المدينة"
                value={selectedCity}
                onChange={(event) => {
                  setSelectedCity(event.target.value);
                  setSelectedStore('');
                }}
              >
                <option value="">كل المدن</option>
                {cities.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
              </select>
            </label>

            <label className="discovery-select-field">
              <span>المتجر</span>
              <select
                aria-label="المتجر"
                value={selectedStore}
                onChange={(event) => setSelectedStore(event.target.value)}
              >
                <option value="">{selectedCity ? 'كل متاجر المدينة' : 'كل المتاجر'}</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.slug}>
                    {s.name}{!selectedCity && s.city ? ` (${s.city.name})` : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="discovery-select-field">
              <span>التصنيف</span>
              <select
                aria-label="التصنيف"
                value={selectedCategory}
                onChange={(event) => {
                  setSelectedCategory(event.target.value);
                  setSelectedAttribute('');
                }}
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
              <span>العلامة</span>
              <select
                aria-label="العلامة التجارية"
                value={selectedBrand}
                onChange={(event) => setSelectedBrand(event.target.value)}
              >
                <option value="">كل العلامات</option>
                {brands.map((b) => <option key={b.id} value={b.slug}>{b.name}</option>)}
              </select>
            </label>

            <label className="discovery-select-field">
              <span>التوفر</span>
              <select
                aria-label="حالة التوفر"
                value={selectedState}
                onChange={(event) => setSelectedState(event.target.value)}
              >
                <option value="">كل الحالات</option>
                <option value="available">متاح حالياً</option>
                <option value="coming_soon">قريباً</option>
              </select>
            </label>

            <div className="discovery-toolbar-actions">
              <Link className="button button-compact" to={browseHref}>
                {hasActiveFilter ? `تصفح (${formatNumber(matchedTotal)})` : 'كل النتائج'}
              </Link>
              {hasActiveFilter && (
                <button type="button" className="text-button" onClick={clearAll}>
                  مسح الكل
                </button>
              )}
            </div>
          </div>

          {/* Facet Quick Pickers */}
          <div className="attribute-discovery-grid">
            {colorValues.length > 0 && (
              <div className="attribute-discovery-panel">
                <div className="attribute-panel-head">
                  <h3>التسوق حسب اللون</h3>
                  <span className="attribute-panel-count">{formatNumber(colorValues.length)} ألوان</span>
                </div>
                <div className="discovery-color-list">
                  {colorValues.slice(0, 12).map((color) => {
                    const hex = colorAttribute?.optionMetadata?.[color]?.colorHex ?? namedColorSwatch(color) ?? '#cbd2cd';
                    const active = selectedColor === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        aria-pressed={active}
                        className={`discovery-color-link${active ? ' is-selected' : ''}`}
                        onClick={() => setSelectedColor((cur) => (cur === color ? '' : color))}
                      >
                        <span className="discovery-color-dot" style={{ backgroundColor: hex }} aria-hidden="true" />
                        <span>{color}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {sizeValues.length > 0 && (
              <div className="attribute-discovery-panel">
                <div className="attribute-panel-head">
                  <h3>التسوق حسب المقاس</h3>
                  <span className="attribute-panel-count">{formatNumber(sizeValues.length)} مقاسات</span>
                </div>
                <div className="discovery-chip-list">
                  {sizeValues.slice(0, 12).map((size) => {
                    const active = selectedSize === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        aria-pressed={active}
                        className={`discovery-size-link${active ? ' is-selected' : ''}`}
                        onClick={() => setSelectedSize((cur) => (cur === size ? '' : size))}
                      >
                        {size}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {extraAttributes.slice(0, 2).map((attr) => {
              const vals = (facets.attributes[attr.slug]?.length ? facets.attributes[attr.slug] : attr.options) ?? [];
              if (!vals.length) return null;
              return (
                <div className="attribute-discovery-panel" key={attr.id}>
                  <div className="attribute-panel-head">
                    <h3>التسوق حسب {attr.name}</h3>
                    <span className="attribute-panel-count">{formatNumber(vals.length)} خيارات</span>
                  </div>
                  <div className="discovery-chip-list">
                    {vals.slice(0, 10).map((val) => {
                      const token = `${attr.slug}:${val}`;
                      const active = selectedAttribute === token;
                      const meta = attr.optionMetadata?.[val];
                      const hex = attr.displayType === 'color' ? (meta?.colorHex ?? namedColorSwatch(val)) : undefined;
                      const img = attr.displayType === 'image' ? meta?.imagePath : undefined;
                      const imgUrl = img ? (img.startsWith('/') || img.startsWith('http') ? img : `/${img}`) : '';
                      return (
                        <button
                          key={val}
                          type="button"
                          aria-pressed={active}
                          className={`discovery-attr-link${active ? ' is-selected' : ''}`}
                          onClick={() => setSelectedAttribute((cur) => (cur === token ? '' : token))}
                        >
                          {hex && <span className="discovery-color-dot" style={{ backgroundColor: hex }} aria-hidden="true" />}
                          {imgUrl && <img className="discovery-attr-thumb" src={imgUrl} alt="" />}
                          <span>{val}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live Filtered Products Preview */}
          {hasActiveFilter && (
            <div className="discovery-live-results" aria-live="polite">
              <div className="discovery-live-head">
                <strong>
                  {searching
                    ? 'جارٍ تحديث النتائج…'
                    : `المنتجات المطابقة (${formatNumber(matchedTotal)})`}
                </strong>
                <Link to={browseHref}>عرض كل النتائج في الكتالوج <span aria-hidden="true">←</span></Link>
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
                  <button type="button" className="button button-outline button-compact" onClick={clearAll}>
                    مسح الفلاتر
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
