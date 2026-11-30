import { useState } from 'react';
import { Link } from 'react-router';
import InquiryAction from './InquiryAction';
import { formatMinor, type InquiryChannel, type InquiryContext } from '../lib/catalog';
import { namedColorSwatch } from '../lib/color-swatch';

export interface ProductListItem {
  slug: string;
  title: string;
  availabilityState: string;
  showPrice: boolean;
  priceMin: number | null;
  priceMax: number | null;
  currency: string | null;
  brand: { name: string; slug: string; logoPath: string | null } | null;
  store: { slug: string; name: string; status: string };
  cityName: string | null;
  imagePath: string | null;
  colorOptions: Array<{ value: string; colorHex: string | null }>;
  sizeOptions: string[];
  images: Array<{ path: string; colorValue: string | null }>;
  inStock: boolean | null;
  inquiry: {
    channels: InquiryChannel[];
    context: InquiryContext;
  };
}

export function PriceRange({ item }: { item: ProductListItem }) {
  if (!item.showPrice) return <span className="price-on-request">السعر عند الاستفسار</span>;
  if (item.priceMin === null) return <span className="muted">السعر غير متوفر</span>;
  const minimum = formatMinor(item.priceMin, item.currency);
  if (item.priceMin === item.priceMax) {
    return <strong className="price"><bdi dir="auto">{minimum}</bdi></strong>;
  }
  return (
    <strong className="price price-range">
      <bdi dir="auto">{minimum}</bdi>
      <span aria-hidden="true"> – </span>
      <bdi dir="auto">{formatMinor(item.priceMax ?? item.priceMin, item.currency)}</bdi>
    </strong>
  );
}

export default function ProductCard({ item }: { item: ProductListItem }) {
  const [selectedColor, setSelectedColor] = useState('');
  const selectedColorImage = selectedColor
    ? item.images.find((image) => image.colorValue === selectedColor)?.path
    : undefined;
  const primaryImage = selectedColorImage ?? item.imagePath;
  const secondaryImage = !selectedColorImage
    ? item.images.find((img) => img.path && img.path !== item.imagePath)?.path
    : undefined;

  const availability = item.availabilityState === 'coming_soon'
    ? { label: 'قريباً', tone: 'warn', showCorner: true }
    : item.availabilityState === 'unavailable_hidden'
      ? { label: 'غير متاح', tone: 'muted', showCorner: true }
      : item.inStock === false
        ? { label: 'نفدت الكمية', tone: 'muted', showCorner: true }
        : { label: 'متاح', tone: 'ok', showCorner: false };

  return (
    <article className="card product-card ui-studio-storefront">
      <Link className={`product-card-media${secondaryImage ? ' has-secondary' : ''}`} to={`/products/${item.slug}`} aria-label={`عرض ${item.title}`}>
        {primaryImage ? (
          <>
            <img className="product-media-primary" src={`/${primaryImage}`} alt={item.title} loading="lazy" />
            {secondaryImage && (
              <img className="product-media-secondary" src={`/${secondaryImage}`} alt="" aria-hidden="true" loading="lazy" />
            )}
          </>
        ) : (
          <span className="img-placeholder" aria-hidden="true"><span>M</span><small>لا توجد صورة</small></span>
        )}
        {availability.showCorner && (
          <span className={`product-status-flag tone-${availability.tone}`}>{availability.label}</span>
        )}
      </Link>

      <div className="card-body product-card-body">
        <h3 className="product-card-title">
          <Link to={`/products/${item.slug}`}>{item.title}</Link>
        </h3>

        <Link className="product-store-line" to={`/stores/${item.store.slug}`}>
          <span className="product-store-name">{item.store.name}</span>
          {item.cityName && <span className="product-city-sep" aria-hidden="true">·</span>}
          {item.cityName && <span className="product-city-inline">{item.cityName}</span>}
          {item.store.status === 'on_hold' && <span className="product-store-hold">معلّق</span>}
        </Link>

        {(item.colorOptions.length > 0 || item.sizeOptions.length > 0) && (
          <div className="product-card-options-row">
            {item.colorOptions.length > 0 && (
              <div className="product-card-swatches" role="group" aria-label={`ألوان ${item.title}`}>
                {item.colorOptions.slice(0, 4).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={selectedColor === option.value ? 'product-card-swatch is-selected' : 'product-card-swatch'}
                    aria-label={`اختيار اللون ${option.value}`}
                    aria-pressed={selectedColor === option.value}
                    title={option.value}
                    style={{ backgroundColor: option.colorHex ?? namedColorSwatch(option.value) ?? '#ddd' }}
                    onClick={() => setSelectedColor((current) => current === option.value ? '' : option.value)}
                  />
                ))}
                {item.colorOptions.length > 4 && (
                  <span className="product-swatch-more" aria-label={`+${item.colorOptions.length - 4} ألوان إضافية`}>
                    +{item.colorOptions.length - 4}
                  </span>
                )}
              </div>
            )}
            {item.sizeOptions.length > 0 && (
              <span className="product-card-sizes" title={item.sizeOptions.join(' / ')}>
                {item.sizeOptions.slice(0, 2).join(' · ')}
                {item.sizeOptions.length > 2 ? ` +${item.sizeOptions.length - 2}` : ''}
              </span>
            )}
          </div>
        )}

        <div className="product-card-bottom">
          <div className="product-card-price-row">
            <PriceRange item={item} />
            <span className={`product-availability-text tone-${availability.tone}`}>{availability.label}</span>
          </div>
          <div className="product-card-actions">
            <Link className="button button-outline product-detail-button" to={`/products/${item.slug}`}>
              <span>التفاصيل</span>
            </Link>
            <InquiryAction
              className={`button product-inquiry-button${item.inquiry.channels.some((channel) => channel.type === 'whatsapp') ? ' is-whatsapp' : ''}`}
              channels={item.inquiry.channels}
              context={item.inquiry.context}
              label={item.inquiry.channels.some((channel) => channel.type === 'whatsapp') ? 'واتساب' : 'استفسار'}
            />
          </div>
        </div>
      </div>
    </article>
  );
}
