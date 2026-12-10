import { DEFAULT_PRODUCT_IMAGE_MOTION } from '../../../src/modules/customization/product-image-motion';
import { useCustomization } from '../contexts/CustomizationContext';
import { useState, type MouseEvent } from 'react';
import { Link } from 'react-router';
import InquiryAction from './InquiryAction';
import { StarRatingBadge } from './StarRating';
import { useWishlist } from '../contexts/WishlistContext';
import { formatMinor, type InquiryChannel, type InquiryContext } from '../lib/catalog';
import { namedColorSwatch } from '../lib/color-swatch';

export interface ProductListItem {
  id?: string;
  slug: string;
  title: string;
  availabilityState: string;
  showPrice: boolean;
  priceMin: number | null;
  priceMax: number | null;
  currency: string | null;
  ratingAvg?: number | null;
  ratingCount?: number;
  brand: { name: string; slug: string; logoPath: string | null } | null;
  store: { slug?: string; name?: string; status: string };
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

export default function ProductCard({ item, catalogHref, catalogKey }: { item: ProductListItem; catalogHref?: string; catalogKey?: string }) {
  const detailState = catalogHref ? { catalogHref, catalogKey } : undefined;
  const [selectedColor, setSelectedColor] = useState('');
  const [wishBusy, setWishBusy] = useState(false);
  const [loadedSecondary, setLoadedSecondary] = useState<string | null>(null);
  const { customization } = useCustomization();
  const motion = { ...DEFAULT_PRODUCT_IMAGE_MOTION, ...customization?.productImageMotion };
  const { has, toggle } = useWishlist();
  const wishKey = item.id ?? item.slug;
  const isSaved = has(wishKey) || has(item.slug);

  async function onToggleWishlist(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (wishBusy) return;
    setWishBusy(true);
    try {
      await toggle(wishKey);
    } finally {
      setWishBusy(false);
    }
  }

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
    <article className="card product-card ui-studio-storefront" data-image-motion={motion.enabled ? motion.effect : 'off'} data-image-direction={motion.direction} data-image-speed={motion.speed}>
      <div className="product-card-media-wrap">
        <Link className={`product-card-media${secondaryImage && loadedSecondary === secondaryImage ? ' has-secondary' : ''}`} to={`/products/${item.slug}`} state={detailState} aria-label={`عرض ${item.title}`}>
          {primaryImage ? (
            <>
              <img className="product-media-primary" src={`/${primaryImage}`} alt={item.title} loading="lazy" />
              {secondaryImage && (
                <img className="product-media-secondary" src={`/${secondaryImage}`} alt="" aria-hidden="true" loading="lazy" onLoad={() => setLoadedSecondary(secondaryImage)} onError={() => setLoadedSecondary(current => current === secondaryImage ? null : current)} />
              )}
            </>
          ) : (
            <span className="img-placeholder" aria-hidden="true"><span>M</span><small>لا توجد صورة</small></span>
          )}
          {availability.showCorner && (
            <span className={`product-status-flag tone-${availability.tone}`}>{availability.label}</span>
          )}
        </Link>
        <button
          type="button"
          className={`wishlist-heart-btn${isSaved ? ' is-saved' : ''}`}
          aria-pressed={isSaved}
          aria-label={isSaved ? `إزالة ${item.title} من المفضلة` : `إضافة ${item.title} إلى المفضلة`}
          disabled={wishBusy}
          onClick={(e) => void onToggleWishlist(e)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M12 20.6c-.3 0-.6-.1-.8-.3C6.2 15.9 3.5 13 3.5 9.2A4.7 4.7 0 0 1 8.2 4.5c1.5 0 2.9.7 3.8 1.9.9-1.2 2.3-1.9 3.8-1.9a4.7 4.7 0 0 1 4.7 4.7c0 3.8-2.7 6.7-7.7 11.1-.2.2-.5.3-.8.3z" />
          </svg>
        </button>
      </div>

      <div className="card-body product-card-body">
        <h3 className="product-card-title">
          <Link to={`/products/${item.slug}`} state={detailState}>{item.title}</Link>
        </h3>

        <div className="product-card-submeta">
          <div className="product-store-line">
            {item.store.slug ? <Link className="product-store-name" to={`/stores/${item.store.slug}`}>{item.store.name ?? 'متجر معتمد'}</Link>
              : <span className="product-store-name">{item.store.name ?? 'متجر معتمد'}</span>}
            {item.cityName && <span className="product-city-sep" aria-hidden="true">·</span>}
            {item.cityName && <span className="product-city-inline">{item.cityName}</span>}
            {item.store.status === 'on_hold' && <span className="product-store-hold">معلّق</span>}
          </div>
          <StarRatingBadge avg={item.ratingAvg} count={item.ratingCount} compact />
        </div>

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
            <Link className="button button-outline product-detail-button" to={`/products/${item.slug}`} state={detailState}>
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
