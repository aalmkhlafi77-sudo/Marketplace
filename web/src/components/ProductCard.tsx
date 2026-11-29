import { Link } from 'react-router';
import InquiryAction from './InquiryAction';
import { formatMinor, type InquiryChannel } from '../lib/catalog';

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
  inStock: boolean | null;
  inquiry: {
    channels: InquiryChannel[];
    context: { productTitle: string; productSlug: string };
  };
}

export function PriceRange({ item }: { item: ProductListItem }) {
  if (!item.showPrice) return <span className="price-on-request">السعر عند الاستفسار</span>;
  if (item.priceMin === null) return <span className="muted">السعر غير متوفر</span>;
  const minimum = formatMinor(item.priceMin, item.currency);
  if (item.priceMin === item.priceMax) {
    return <strong className="price"><bdi dir="auto">{minimum}</bdi></strong>;
  }
  return <strong className="price price-range"><bdi dir="auto">{minimum}</bdi><span aria-hidden="true">–</span><bdi dir="auto">{formatMinor(item.priceMax ?? item.priceMin, item.currency)}</bdi></strong>;
}

export default function ProductCard({ item }: { item: ProductListItem }) {
  const availability = item.availabilityState === 'coming_soon'
    ? { label: 'قريباً', tone: 'warn' }
    : item.availabilityState === 'unavailable_hidden'
      ? { label: 'غير متاح', tone: 'muted' }
      : item.inStock === false
        ? { label: 'نفدت الكمية', tone: 'muted' }
        : { label: 'متاح', tone: 'ok' };

  return (
    <article className="card product-card">
      <Link className="product-card-media" to={`/products/${item.slug}`} aria-label={`عرض ${item.title}`}>
        {item.imagePath ? (
          <img src={`/${item.imagePath}`} alt={item.title} loading="lazy" />
        ) : (
          <span className="img-placeholder" aria-hidden="true"><span>M</span><small>لا توجد صورة</small></span>
        )}
        <span className={`product-status badge ${availability.tone}`}>{availability.label}</span>
        <span className="product-image-arrow" aria-hidden="true">↗</span>
      </Link>
      <div className="card-body product-card-body">
        <div className="product-card-tags">
          {item.brand && <span className="product-brand-tag">{item.brand.name}</span>}
          {item.cityName && <span className="product-city-tag">{item.cityName}</span>}
        </div>
        <h3><Link to={`/products/${item.slug}`}>{item.title}</Link></h3>
        <Link className="product-store-line" to={`/stores/${item.store.slug}`}>
          <span className="store-avatar-mini" aria-hidden="true">{item.store.name.slice(0, 1)}</span>
          <span>{item.store.name}</span>
          {item.store.status === 'on_hold' && <span className="badge warn">معلّق</span>}
        </Link>
        <div className="product-card-bottom">
          <PriceRange item={item} />
          <div className="product-card-actions">
            <Link className="button product-detail-button" to={`/products/${item.slug}`}>التفاصيل <span aria-hidden="true">←</span></Link>
            <InquiryAction className="button button-outline product-inquiry-button" channels={item.inquiry.channels} context={item.inquiry.context} label="تواصل" />
          </div>
        </div>
      </div>
    </article>
  );
}
