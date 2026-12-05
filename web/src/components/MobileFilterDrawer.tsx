import { useEffect, useRef, useState } from 'react';
import { flattenCategoryTree, type CategoryTreeItem } from '../lib/category-tree';
import { formatNumber } from '../lib/catalog';
import { namedColorSwatch } from '../lib/color-swatch';
import type {
  UnifiedFilterAttributeOption,
  UnifiedFilterBrandOption,
  UnifiedFilterCategory,
  UnifiedFilterCityOption,
  UnifiedFilterState,
  UnifiedFilterStoreOption,
} from './UnifiedCatalogFilters';

interface MobileFilterDrawerProps {
  open: boolean;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  draft: UnifiedFilterState;
  setDraft: React.Dispatch<React.SetStateAction<UnifiedFilterState>>;
  categories: UnifiedFilterCategory[];
  cities: UnifiedFilterCityOption[];
  stores: UnifiedFilterStoreOption[];
  brands: UnifiedFilterBrandOption[];
  attributes: UnifiedFilterAttributeOption[];
  colorValues: string[];
  sizeValues: string[];
  colorAttribute?: UnifiedFilterAttributeOption;
  extraAttributes: UnifiedFilterAttributeOption[];
  facetsAttributes: Record<string, string[]>;
  unitLabel: string;
  previewTotal: number | null;
  loadingCount: boolean;
  filterError: string | null;
  onApplyAndClose: (next: UnifiedFilterState) => void;
  onResetAll: () => void;
}

export default function MobileFilterDrawer({
  open,
  onClose,
  triggerRef,
  draft,
  setDraft,
  categories,
  cities,
  stores,
  brands,
  colorValues,
  sizeValues,
  colorAttribute,
  extraAttributes,
  facetsAttributes,
  unitLabel,
  previewTotal,
  loadingCount,
  filterError,
  onApplyAndClose,
  onResetAll,
}: MobileFilterDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    location: true,
    catalog: true,
    price: false,
    swatches: true,
    extra: false,
  });

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 40);
    const mobile = window.matchMedia('(max-width: 768px)');
    const onResize = () => { if (!mobile.matches) onClose(); };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key === 'Tab') {
        const nodes = [...(dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled])') ?? [])]
          .filter(node => node.getClientRects().length > 0);
        const first = nodes[0];
        const last = nodes.at(-1);
        const active = document.activeElement;
        if (first && last && (!dialogRef.current?.contains(active) || active === (event.shiftKey ? first : last))) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    mobile.addEventListener('change', onResize);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
      mobile.removeEventListener('change', onResize);
      triggerRef.current?.focus({ preventScroll: true });
    };
  }, [open, onClose, triggerRef]);

  if (!open) return null;

  const flatCategories = flattenCategoryTree(categories as CategoryTreeItem[]);

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleDraftToken = (key: 'colors' | 'sizes' | 'attributes', token: string) => {
    setDraft((prev) => {
      const exists = prev[key].includes(token);
      return {
        ...prev,
        [key]: exists ? prev[key].filter((v) => v !== token) : [...prev[key], token],
      };
    });
  };

  return (
    <div
      className="mobile-filter-drawer-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        ref={dialogRef}
        className="mobile-filter-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-filter-drawer-title"
        dir="rtl"
      >
        <header className="mobile-filter-drawer-header">
          <div>
            <span className="eyebrow">تصفية النتائج</span>
            <h2 id="mobile-filter-drawer-title">خيارات البحث والسمات</h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="mobile-filter-drawer-close"
            aria-label="إغلاق لوحة الفلاتر"
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className="mobile-filter-drawer-body">
          {filterError && (
            <p className="error mobile-drawer-error" role="alert">
              {filterError}
            </p>
          )}

          {/* Accordion 1: City, Category & Store (R14 exact sequence) */}
          <section className="mobile-filter-accordion">
            <button
              type="button"
              className="mobile-filter-accordion-trigger"
              aria-expanded={openGroups.location}
              onClick={() => toggleGroup('location')}
            >
              <span>المدينة والتصنيف والمتجر</span>
              <span className="mobile-accordion-chevron" aria-hidden="true">
                {openGroups.location ? '−' : '+'}
              </span>
            </button>
            {openGroups.location && (
              <div className="mobile-filter-accordion-panel">
                <label className="discovery-select-field">
                  <span>المدينة</span>
                  <select
                    aria-label="المدينة (درج الجوال)"
                    value={draft.city}
                    onChange={(event) => setDraft((prev) => ({ ...prev, city: event.target.value, store: '' }))}
                  >
                    <option value="">كل المدن</option>
                    {cities.map((c) => (
                      <option key={c.id} value={c.slug}>{c.name}</option>
                    ))}
                  </select>
                </label>

                <label className="discovery-select-field">
                  <span>التصنيف</span>
                  <select
                    aria-label="التصنيف (درج الجوال)"
                    value={draft.category}
                    onChange={(event) => setDraft((prev) => ({ ...prev, category: event.target.value, attributes: [] }))}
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
                    aria-label="المتجر (درج الجوال)"
                    value={draft.store}
                    onChange={(event) => setDraft((prev) => ({ ...prev, store: event.target.value }))}
                  >
                    <option value="">{draft.city ? 'كل متاجر المدينة' : 'كل المتاجر'}</option>
                    {stores.map((s) => (
                      <option key={s.id} value={s.slug}>
                        {s.name}{!draft.city && s.city ? ` (${s.city.name})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </section>

          {/* Accordion 2: Brand & Availability */}
          <section className="mobile-filter-accordion">
            <button
              type="button"
              className="mobile-filter-accordion-trigger"
              aria-expanded={openGroups.catalog}
              onClick={() => toggleGroup('catalog')}
            >
              <span>العلامة التجارية وحالة التوفر</span>
              <span className="mobile-accordion-chevron" aria-hidden="true">
                {openGroups.catalog ? '−' : '+'}
              </span>
            </button>
            {openGroups.catalog && (
              <div className="mobile-filter-accordion-panel">
                <label className="discovery-select-field">
                  <span>العلامة التجارية</span>
                  <select
                    aria-label="العلامة التجارية (درج الجوال)"
                    value={draft.brand}
                    onChange={(event) => setDraft((prev) => ({ ...prev, brand: event.target.value }))}
                  >
                    <option value="">كل العلامات التجارية</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.slug}>{b.name}</option>
                    ))}
                  </select>
                </label>

                <label className="discovery-select-field">
                  <span>حالة التوفر</span>
                  <select
                    aria-label="حالة التوفر (درج الجوال)"
                    value={draft.state}
                    onChange={(event) => setDraft((prev) => ({ ...prev, state: event.target.value }))}
                  >
                    <option value="">كل حالات التوفر</option>
                    <option value="available">متاح حالياً</option>
                    <option value="coming_soon">قريباً</option>
                  </select>
                </label>
              </div>
            )}
          </section>

          {/* Accordion 3: Search Keywords & Price Range */}
          <section className="mobile-filter-accordion">
            <button
              type="button"
              className="mobile-filter-accordion-trigger"
              aria-expanded={openGroups.price}
              onClick={() => toggleGroup('price')}
            >
              <span>كلمات البحث ونطاق السعر</span>
              <span className="mobile-accordion-chevron" aria-hidden="true">
                {openGroups.price ? '−' : '+'}
              </span>
            </button>
            {openGroups.price && (
              <div className="mobile-filter-accordion-panel">
                <label className="discovery-select-field">
                  <span>كلمات البحث</span>
                  <input
                    type="search"
                    value={draft.q}
                    onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
                    placeholder="ابحث بالاسم أو الوصف أو الخامة"
                  />
                </label>
                <div className="mobile-drawer-price-grid">
                  <label className="discovery-select-field">
                    <span>أقل سعر ({unitLabel})</span>
                    <input
                      value={draft.min}
                      inputMode="decimal"
                      placeholder="0"
                      onChange={(event) => setDraft((prev) => ({ ...prev, min: event.target.value }))}
                    />
                  </label>
                  <label className="discovery-select-field">
                    <span>أعلى سعر ({unitLabel})</span>
                    <input
                      value={draft.max}
                      inputMode="decimal"
                      placeholder="5000"
                      onChange={(event) => setDraft((prev) => ({ ...prev, max: event.target.value }))}
                    />
                  </label>
                </div>
              </div>
            )}
          </section>

          {/* Accordion 4: Colors & Sizes Horizontal Swipe Chips */}
          {(colorValues.length > 0 || sizeValues.length > 0) && (
            <section className="mobile-filter-accordion">
              <button
                type="button"
                className="mobile-filter-accordion-trigger"
                aria-expanded={openGroups.swatches}
                onClick={() => toggleGroup('swatches')}
              >
                <span>الألوان والمقاسات</span>
                <span className="mobile-accordion-chevron" aria-hidden="true">
                  {openGroups.swatches ? '−' : '+'}
                </span>
              </button>
              {openGroups.swatches && (
                <div className="mobile-filter-accordion-panel">
                  {colorValues.length > 0 && (
                    <div className="mobile-chip-group">
                      <span className="mobile-chip-group-label">اللون ({formatNumber(colorValues.length)})</span>
                      <div className="mobile-swipe-chips-row" role="group" aria-label="ألوان التصفية">
                        {colorValues.map((color) => {
                          const hex = colorAttribute?.optionMetadata?.[color]?.colorHex ?? namedColorSwatch(color);
                          const imgPath = colorAttribute?.optionMetadata?.[color]?.imagePath;
                          const imgUrl = imgPath ? (imgPath.startsWith('/') || imgPath.startsWith('http') ? imgPath : `/${imgPath}`) : '';
                          const active = draft.colors.includes(color);
                          return (
                            <button
                              key={color}
                              type="button"
                              aria-pressed={active}
                              className={`mobile-swipe-chip${active ? ' is-selected' : ''}`}
                              onClick={() => toggleDraftToken('colors', color)}
                            >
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
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {sizeValues.length > 0 && (
                    <div className="mobile-chip-group">
                      <span className="mobile-chip-group-label">المقاس ({formatNumber(sizeValues.length)})</span>
                      <div className="mobile-swipe-chips-row" role="group" aria-label="مقاسات التصفية">
                        {sizeValues.map((size) => {
                          const active = draft.sizes.includes(size);
                          return (
                            <button
                              key={size}
                              type="button"
                              aria-pressed={active}
                              className={`mobile-swipe-chip${active ? ' is-selected' : ''}`}
                              onClick={() => toggleDraftToken('sizes', size)}
                            >
                              <span>{size}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Accordion 5: Extra Custom Attributes */}
          {extraAttributes.length > 0 && (
            <section className="mobile-filter-accordion">
              <button
                type="button"
                className="mobile-filter-accordion-trigger"
                aria-expanded={openGroups.extra}
                onClick={() => toggleGroup('extra')}
              >
                <span>سمات ومواصفات إضافية</span>
                <span className="mobile-accordion-chevron" aria-hidden="true">
                  {openGroups.extra ? '−' : '+'}
                </span>
              </button>
              {openGroups.extra && (
                <div className="mobile-filter-accordion-panel">
                  {extraAttributes.map((attr) => {
                    const vals = (facetsAttributes[attr.slug]?.length ? facetsAttributes[attr.slug] : attr.options) ?? [];
                    if (!vals.length) return null;
                    return (
                      <div className="mobile-chip-group" key={attr.id}>
                        <span className="mobile-chip-group-label">
                          {attr.slug === 'usage' ? 'الاستخدام' : attr.name}
                        </span>
                        <div className="mobile-swipe-chips-row" role="group" aria-label={attr.name}>
                          {vals.map((val) => {
                            const token = `${attr.slug}:${val}`;
                            const active = draft.attributes.includes(token);
                            const meta = attr.optionMetadata?.[val];
                            const hex = attr.displayType === 'color' ? (meta?.colorHex ?? namedColorSwatch(val)) : undefined;
                            const img = attr.displayType === 'image' ? meta?.imagePath : undefined;
                            const imgUrl = img ? (img.startsWith('/') || img.startsWith('http') ? img : `/${img}`) : '';
                            return (
                              <button
                                key={val}
                                type="button"
                                aria-pressed={active}
                                className={`mobile-swipe-chip${active ? ' is-selected' : ''}`}
                                onClick={() => toggleDraftToken('attributes', token)}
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
              )}
            </section>
          )}
        </div>

        <footer className="mobile-filter-drawer-footer">
          <button
            type="button"
            className="button mobile-filter-apply-cta"
            onClick={() => onApplyAndClose(draft)}
          >
            {loadingCount
              ? 'جارٍ حساب النتائج…'
              : previewTotal !== null
                ? `عرض النتائج (${formatNumber(previewTotal)})`
                : 'تطبيق الفلاتر'}
          </button>
          <button
            type="button"
            className="button button-outline"
            onClick={() => {
              onResetAll();
              onClose();
            }}
          >
            إعادة ضبط
          </button>
        </footer>
      </aside>
    </div>
  );
}
