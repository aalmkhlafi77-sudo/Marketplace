import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api';
import { PriceRange } from '../components/ProductCard';
import {
  buildInquiryUrl,
  formatMinor,
  type InquiryChannel,
} from '../lib/catalog';

interface Detail {
  product: {
    slug: string;
    title: string;
    description: string | null;
    availabilityState: string;
    editorialStatus: string;
    category: { name: string; slug: string } | null;
    city: { name: string; slug: string } | null;
    currency: string | null;
    createdAt: string;
  };
  store: {
    slug: string;
    name: string;
    status: string;
    contactChannels: InquiryChannel[];
  };
  variants: Array<{
    sku: string;
    color: string | null;
    size: string | null;
    priceMinor: number;
    inStock: boolean | null;
  }>;
  images: Array<{ path: string; position: number }>;
  inquiry: {
    channels: InquiryChannel[];
    context: { productTitle: string; productSlug: string };
  };
}

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number>(0);

  useEffect(() => {
    let alive = true;
    setDetail(null);
    setError(null);
    setSelected(0);
    api<Detail>('GET', `/api/products/${slug}`)
      .then((r) => alive && setDetail(r))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [slug]);

  if (error) {
    return (
      <section>
        <h1>المنتج غير موجود</h1>
        <p className="error">{error}</p>
        <Link to="/products">العودة إلى التصفح</Link>
      </section>
    );
  }
  if (!detail) {
    return (
      <section>
        <p className="muted">جارٍ التحميل…</p>
      </section>
    );
  }

  const { product, store, variants, images, inquiry } = detail;
  const variant = variants[selected];
  const variantContext = variant
    ? {
        productTitle: `${product.title} (${variant.sku})`,
        productSlug: product.slug,
      }
    : inquiry.context;
  const inquiryUrl = buildInquiryUrl(inquiry.channels, variantContext);

  return (
    <section className="product-detail">
      <h1>{product.title}</h1>
      <p className="muted small">
        {product.category && (
          <>
            <Link to={`/products?category=${product.category.slug}`}>
              {product.category.name}
            </Link>
            {' · '}
          </>
        )}
        {product.city && <span>{product.city.name} · </span>}
        المتجر:{' '}
        <Link to={`/stores/${store.slug}`}>{store.name}</Link>
        {store.status === 'on_hold' && (
          <span className="badge warn"> موقوف مؤقتاً</span>
        )}
        {product.availabilityState === 'coming_soon' && (
          <span className="badge warn"> قادم قريباً</span>
        )}
      </p>

      {images[0] && (
        <img
          className="hero"
          src={`/${images[0].path}`}
          alt={product.title}
        />
      )}

      {product.description && <p>{product.description}</p>}

      <h2>المتغيرات</h2>
      {variants.length === 0 ? (
        <p className="muted">لا توجد متغيرات منشورة.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>اختيار</th>
              <th>SKU</th>
              <th>اللون</th>
              <th>المقاس</th>
              <th>السعر</th>
              <th>التوفر</th>
            </tr>
          </thead>
          <tbody>
            {variants.map((v, i) => (
              <tr key={v.sku} className={i === selected ? 'selected' : ''}>
                <td>
                  <input
                    type="radio"
                    name="variant"
                    checked={i === selected}
                    onChange={() => setSelected(i)}
                    aria-label={`اختيار ${v.sku}`}
                  />
                </td>
                <td>{v.sku}</td>
                <td>{v.color ?? '—'}</td>
                <td>{v.size ?? '—'}</td>
                <td>{formatMinor(v.priceMinor, product.currency)}</td>
                <td>
                  {v.inStock === null ? (
                    <span className="muted">—</span>
                  ) : v.inStock ? (
                    <span className="badge ok">متوفر</span>
                  ) : (
                    <span className="badge">نفد</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="card store-box">
        <div className="card-body">
          <h3>
            <Link to={`/stores/${store.slug}`}>{store.name}</Link>
          </h3>
          <p className="muted small">
            قنوات التواصل: {store.contactChannels.map((c) => c.value).join(' · ')}
          </p>
          <div className="btn-row">
            {inquiryUrl ? (
              <a
                className="btn"
                href={inquiryUrl}
                target="_blank"
                rel="noreferrer"
              >
                استفسار عبر {inquiry.channels[0]?.type === 'whatsapp' ? 'واتساب' : 'قناة التواصل'}
              </a>
            ) : (
              <span className="muted">لا توجد قناة تواصل منشورة.</span>
            )}
            <Link className="btn ghost" to={`/products?store=${store.slug}`}>
              منتجات المتجر
            </Link>
          </div>
        </div>
      </div>

      <p className="muted small">
        الاستفسار يفتح قناة التواصل الخارجية للمتجر — لا ينشئ طلباً ولا يخصم
        من المخزون.
      </p>
    </section>
  );
}
