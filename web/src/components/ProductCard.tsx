import { Link } from 'react-router';
import { buildInquiryUrl, formatMinor, type InquiryChannel } from '../lib/catalog';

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
  if (item.priceMin === null) return <span className="muted">{item.showPrice ? 'السعر غير متوفر' : 'السعر عند الاستفسار'}</span>;
  const minimum = formatMinor(item.priceMin, item.currency);
  if (item.priceMin === item.priceMax) {
    return <strong className="price"><bdi dir="auto">{minimum}</bdi></strong>;
  }
  return <strong className="price price-range"><bdi dir="auto">{minimum}</bdi><span aria-hidden="true">–</span><bdi dir="auto">{formatMinor(item.priceMax ?? item.priceMin, item.currency)}</bdi></strong>;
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
          {item.brand ? ` · ${item.brand.name}` : ''}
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
