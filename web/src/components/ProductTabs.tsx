import { useState } from 'react';
import { Link } from 'react-router';
import type { InquiryChannel } from '../lib/catalog';
import { sanitizeSafeHttpUrl } from '../lib/catalog';
import { namedColorSwatch } from '../lib/color-swatch';

interface TabAttribute {
  name: string;
  slug: string;
  valueType: string;
  values: string[];
  displayType: 'select' | 'buttons' | 'color' | 'image';
  showOnProduct: boolean;
  optionMetadata: Record<string, { colorHex?: string; imagePath?: string }>;
}

export default function ProductTabs({
  description,
  category,
  brand,
  unit,
  sku,
  attributes,
  store,
  city,
}: {
  description: string | null;
  category: { name: string; slug: string } | null;
  brand: { name: string; slug: string } | null;
  unit: { name: string; symbol: string } | null;
  sku?: string | null;
  attributes: TabAttribute[];
  store: {
    slug?: string;
    name?: string;
    status: string;
    publicRegion?: string;
    publicAddress?: string;
    websiteUrl?: string;
    workingHours?: string;
    contactChannels: InquiryChannel[];
  };
  city: { name: string; slug: string } | null;
}) {
  const specsAttributes = attributes.filter((a) => a.showOnProduct);
  const hasDescription = Boolean(description?.trim());
  const defaultTab = hasDescription ? 'description' : 'specs';
  const [tab, setTab] = useState<'description' | 'specs' | 'seller'>(defaultTab);

  const channelLabel = (c: InquiryChannel) => {
    if (c.type === 'whatsapp') return 'واتساب';
    if (c.type === 'phone') return 'هاتف';
    if (c.type === 'email') return 'بريد إلكتروني';
    return 'موقع إلكتروني';
  };

  return (
    <section className="pdp-tabs-section" aria-label="تفاصيل المنتج ومعلومات البائع">
      <div className="pdp-tabs-bar pdp-tabs-nav" role="tablist" aria-label="تبويبات معلومات المنتج">
        {hasDescription && (
          <button
            id="pdp-tab-description"
            type="button"
            role="tab"
            aria-selected={tab === 'description'}
            aria-controls="pdp-panel-description"
            className={`pdp-tab-btn${tab === 'description' ? ' is-active' : ''}`}
            onClick={() => setTab('description')}
          >
            وصف المنتج
          </button>
        )}
        <button
          id="pdp-tab-specs"
          type="button"
          role="tab"
          aria-selected={tab === 'specs'}
          aria-controls="pdp-panel-specs"
          className={`pdp-tab-btn${tab === 'specs' ? ' is-active' : ''}`}
          onClick={() => setTab('specs')}
        >
          المواصفات الفنية
        </button>
        <button
          id="pdp-tab-seller"
          type="button"
          role="tab"
          aria-selected={tab === 'seller'}
          aria-controls="pdp-panel-seller"
          className={`pdp-tab-btn${tab === 'seller' ? ' is-active' : ''}`}
          onClick={() => setTab('seller')}
        >
          معلومات البائع
        </button>
      </div>

      {tab === 'description' && hasDescription && (
        <div
          id="pdp-panel-description"
          role="tabpanel"
          aria-labelledby="pdp-tab-description"
          className="pdp-tab-panel pdp-description-panel pdp-description-content"
        >
          <p>{description}</p>
        </div>
      )}

      {tab === 'specs' && (
        <div
          id="pdp-panel-specs"
          role="tabpanel"
          aria-labelledby="pdp-tab-specs"
          className="pdp-tab-panel pdp-specs-panel"
        >
          <dl className="pdp-specs-grid">
            {category && (
              <div className="pdp-spec-row">
                <dt>التصنيف</dt>
                <dd>{category.name}</dd>
              </div>
            )}
            {brand && (
              <div className="pdp-spec-row">
                <dt>العلامة التجارية</dt>
                <dd>{brand.name}</dd>
              </div>
            )}
            {unit && (
              <div className="pdp-spec-row">
                <dt>وحدة القياس</dt>
                <dd>{unit.name} ({unit.symbol})</dd>
              </div>
            )}
            {sku && (
              <div className="pdp-spec-row">
                <dt>رمز الصنف (SKU)</dt>
                <dd dir="ltr">{sku}</dd>
              </div>
            )}
            {specsAttributes.map((attr) => (
              <div className="pdp-spec-row" key={attr.slug}>
                <dt>{attr.name}</dt>
                <dd className="pdp-spec-values">
                  {attr.values.map((val) => {
                    const hex = attr.displayType === 'color' || attr.slug === 'color'
                      ? (attr.optionMetadata[val]?.colorHex ?? namedColorSwatch(val))
                      : null;
                    const img = attr.displayType === 'image' ? attr.optionMetadata[val]?.imagePath : null;
                    return (
                      <span className="pdp-spec-chip" key={val}>
                        {hex && <span className="pdp-spec-dot" style={{ backgroundColor: hex }} aria-hidden="true" />}
                        {img && <img src={img.startsWith('/') ? img : `/${img}`} alt="" className="pdp-spec-thumb" />}
                        <span>{val}</span>
                      </span>
                    );
                  })}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {tab === 'seller' && (
        <div
          id="pdp-panel-seller"
          role="tabpanel"
          aria-labelledby="pdp-tab-seller"
          className="pdp-tab-panel pdp-seller-panel"
        >
          <div className="pdp-seller-detail-head pdp-seller-panel-head">
            <span className="pdp-seller-avatar" aria-hidden="true">{(store.name ?? 'م').slice(0, 1)}</span>
            <div>
              <strong>{store.name ?? 'متجر معتمد'}</strong>
              {(city || store.publicRegion) && (
                <small className="muted">
                  {[city ? `المدينة: ${city.name}` : null, store.publicRegion ? `المنطقة: ${store.publicRegion}` : null].filter(Boolean).join(' · ')}
                </small>
              )}
              {store.publicAddress && <small className="muted">العنوان المعلن: {store.publicAddress}</small>}
              {store.workingHours && <small className="muted">ساعات العمل: {store.workingHours}</small>}
            </div>
          </div>
          {store.contactChannels.length > 0 && (
            <ul className="pdp-seller-channels" aria-label="قنوات التواصل المعلنة">
              {store.contactChannels.map((c, idx) => (
                <li key={`${c.type}:${idx}`}>
                  <span>{channelLabel(c)}:</span>
                  <strong dir="ltr">{c.value}</strong>
                </li>
              ))}
            </ul>
          )}
          {(() => {
            const safeSite = store.websiteUrl ? sanitizeSafeHttpUrl(store.websiteUrl) : null;
            return safeSite ? (
              <p className="small">
                <a href={safeSite} target="_blank" rel="noopener noreferrer">
                  الموقع الإلكتروني الرسمي للمتجر ↗
                </a>
              </p>
            ) : null;
          })()}
          <div className="pdp-seller-links">
            {store.slug && <><Link className="button button-outline button-compact" to={`/stores/${store.slug}`}>
              زيارة صفحة المتجر
            </Link>
            <Link className="button button-outline button-compact" to={`/products?store=${encodeURIComponent(store.slug)}`}>
              جميع منتجات {store.name ?? 'المتجر'}
            </Link></>}
          </div>
        </div>
      )}
    </section>
  );
}
