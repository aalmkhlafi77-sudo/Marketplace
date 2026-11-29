import { Link } from 'react-router';
import { buildInquiryUrl, formatMinor, type InquiryChannel } from '../lib/catalog';

export interface ProductListItem {
  slug: string;
  title: string;
  availabilityState: string;
  priceMin: number | null;
  priceMax: number | null;
  currency: string | null;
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
  if (item.priceMin === null) return <span className="muted">السعر غير معلن</span>;
  const text =
    item.priceMin === item.priceMax
      ? formatMinor(item.priceMin, item.currency)
      : `${formatMinor(item.priceMin, item.currency)} – ${formatMinor(
          item.priceMax ?? item.priceMin,
          item.currency,
        )}`;
  return <strong className="price">{text}</strong>;
}

export default function ProductCard({ item }: { item: ProductListItem }) {
  const inquiryUrl = buildInquiryUrl(item.inquiry.channels, item.inquiry.context);
  return (
    <article className="card product-card">
      {item.imagePath ? (
        <img src={`/${item.imagePath}`} alt={item.title} loading="lazy" />
      ) : (
        <div className="img-placeholder" aria-label="لا تتوفر صورة لهذا المنتج">
          <span aria-hidden="true">M</span>
          <small>لا توجد صورة</small>
        </div>
      )}
      <div className="card-body">
        <h3>
          <Link to={`/products/${item.slug}`}>{item.title}</Link>
        </h3>
        <p className="muted small">
          <Link to={`/stores/${item.store.slug}`}>{item.store.name}</Link>
          {item.cityName ? ` · ${item.cityName}` : ''}
        </p>
        <PriceRange item={item} />
        <div className="badges">
          {item.availabilityState === 'coming_soon' && (
            <span className="badge warn">قادم قريباً</span>
          )}
          {item.inStock === false && <span className="badge">نفدت الكمية</span>}
          {item.store.status === 'on_hold' && (
            <span className="badge warn">المتجر موقوف مؤقتاً</span>
          )}
        </div>
        <div className="btn-row">
          <Link className="btn" to={`/products/${item.slug}`}>
            التفاصيل
          </Link>
          {inquiryUrl && (
            <a className="btn ghost" href={inquiryUrl} target="_blank" rel="noreferrer">
              استفسار
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
