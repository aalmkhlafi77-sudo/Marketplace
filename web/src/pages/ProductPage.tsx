import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api';
import InquiryAction from '../components/InquiryAction';
import { categoryBrowseHref } from '../lib/navigation';
import { namedColorSwatch } from '../lib/color-swatch';
import {
  buildInquiryUrl,
  formatMinor,
  formatNumber,
  type InquiryChannel,
  type InquiryContext,
} from '../lib/catalog';
import { useWhatsAppTemplate } from '../contexts/CustomizationContext';

interface Detail {
  product: {
    slug: string;
    title: string;
    description: string | null;
    availabilityState: string;
    editorialStatus: string;
    productType: 'simple' | 'variable';
    showPrice: boolean;
    brand: { name: string; slug: string; logoPath: string | null } | null;
    unit: { name: string; symbol: string } | null;
    attributes: Array<{ name: string; slug: string; valueType: string; value: string }>;
    category: { name: string; slug: string; icon: string | null; imagePath: string | null } | null;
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
    priceMinor: number | null;
    inStock: boolean | null;
  }>;
  images: Array<{ path: string; position: number }>;
  inquiry: {
    channels: InquiryChannel[];
    context: InquiryContext;
  };
}

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number>(0);
  const [selectedImage, setSelectedImage] = useState<number>(0);
  const [retryCount, setRetryCount] = useState(0);
  const whatsappTemplate = useWhatsAppTemplate();

  useEffect(() => {
    let alive = true;
    setDetail(null);
    setError(null);
    setSelected(0);
    setSelectedImage(0);
    api<Detail>('GET', `/api/products/${slug}`)
      .then((r) => alive && setDetail(r))
      .catch(() => alive && setError('تعذر تحميل تفاصيل المنتج الآن. تحقق من الاتصال ثم حاول مرة أخرى.'));
    return () => {
      alive = false;
    };
  }, [slug, retryCount]);

  if (error) {
    return (
      <section className="state-page">
        <nav className="breadcrumbs" aria-label="مسار التنقل"><Link to="/">الرئيسية</Link><span aria-hidden="true">/</span><Link to="/products">المنتجات</Link></nav>
        <div className="state-panel state-error" role="alert"><div><span className="empty-mark" aria-hidden="true">!</span><h1>تعذر فتح صفحة المنتج</h1><p>{error}</p></div><div className="btn-row"><button className="button button-outline" type="button" onClick={() => setRetryCount((count) => count + 1)}>إعادة المحاولة</button><Link className="button" to="/products">متابعة التصفح</Link></div></div>
      </section>
    );
  }
  if (!detail) {
    return (
      <section className="product-page-skeleton" role="status" aria-label="جارٍ تحميل تفاصيل المنتج">
        <span className="skeleton skeleton-breadcrumb" /><div className="product-skeleton-layout"><span className="skeleton skeleton-product-image" /><div className="skeleton-product-copy"><span className="skeleton skeleton-line" /><span className="skeleton skeleton-heading" /><span className="skeleton skeleton-line" /><span className="skeleton skeleton-line short" /><span className="skeleton skeleton-action" /></div></div>
      </section>
    );
  }

  const { product, store, variants, images, inquiry } = detail;
  const variant = variants[selected];
  const variantDescription = variant ? [variant.color, variant.size].filter(Boolean).join(' · ') : '';
  const variantContext: InquiryContext = {
    productTitle: product.title,
    productSlug: product.slug,
    storeName: store.name,
    variantLabel: variant ? `${variant.sku}${variantDescription ? ` — ${variantDescription}` : ''}` : undefined,
  };
  const inquiryUrl = buildInquiryUrl(inquiry.channels, variantContext, '', undefined, whatsappTemplate);
  const activeImage = images[selectedImage] ?? images[0];

  return (
    <section className="product-detail">
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <Link to="/">الرئيسية</Link><span aria-hidden="true">/</span>
        <Link to="/products">المنتجات</Link>
        {product.category && <><span aria-hidden="true">/</span><Link to={categoryBrowseHref(product.category.slug)}>{product.category.name}</Link></>}
      </nav>
      <div className="product-layout">
        <div className="product-media">
          <div className="product-image-stage">
            {activeImage ? (
              <img className="hero" src={`/${activeImage.path}`} alt={product.title} />
            ) : (
              <div className="product-image-empty" role="img" aria-label="لا تتوفر صورة لهذا المنتج"><span aria-hidden="true">M</span><small>لا توجد صورة للمنتج</small></div>
            )}
            {images.length > 1 && <span className="product-image-counter" dir="ltr">{formatNumber(selectedImage + 1)} / {formatNumber(images.length)}</span>}
          </div>
          {images.length > 1 && (
            <div className="product-thumbnails" role="group" aria-label="صور المنتج">
              {images.map((image, index) => (
                <button
                  key={`${image.path}-${image.position}`}
                  type="button"
                  className={index === selectedImage ? 'thumbnail is-selected' : 'thumbnail'}
                  aria-label={`عرض صورة ${formatNumber(index + 1)} من ${formatNumber(images.length)}`}
                  aria-pressed={index === selectedImage}
                  onClick={() => setSelectedImage(index)}
                >
                  <img src={`/${image.path}`} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="product-summary">
          <p className="muted small">
            {product.city && <span>{product.city.name} · </span>}
            <span>المتجر: <Link to={`/stores/${store.slug}`}>{store.name}</Link></span>
            {product.brand && <span> · العلامة: {product.brand.name}</span>}
          </p>
          <h1>{product.title}</h1>
          <div className="badges">
            {store.status === 'on_hold' && <span className="badge warn">المتجر موقوف مؤقتاً</span>}
            {product.availabilityState === 'coming_soon' && <span className="badge warn">قادم قريباً</span>}
            {product.availabilityState === 'available' && <span className="badge ok">متاح في الكتالوج</span>}
          </div>
          {variant && (
            <div className="selected-variant" aria-live="polite">
              <span><small>المتغير المحدد</small><strong>{variant.sku}</strong></span>
              <span><small>السعر</small><strong>{product.showPrice && variant.priceMinor !== null ? <bdi dir="auto">{formatMinor(variant.priceMinor, product.currency)}</bdi> : 'عند الاستفسار'}</strong></span>
              {variant.inStock !== null && <span><small>التوفر</small><strong>{variant.inStock ? 'متوفر' : 'نفد'}</strong></span>}
            </div>
          )}
          {inquiryUrl ? (
            <InquiryAction
              className="button product-primary-action"
              channels={inquiry.channels}
              context={variantContext}
              label={inquiry.channels[0]?.type === 'whatsapp' ? 'استفسر عبر واتساب' : 'تواصل مع المتجر'}
            />
          ) : (
            <p className="muted small">لا توجد قناة تواصل منشورة لهذا المتجر.</p>
          )}
        </div>
      </div>

      {product.description && <section className="product-description"><h2>عن المنتج</h2><p>{product.description}</p></section>}
      {(product.unit || product.attributes.length > 0) && (
        <section className="product-attributes" aria-label="تفاصيل المنتج">
          <h2>المواصفات</h2>
          <dl>{product.unit && <div><dt>وحدة القياس</dt><dd>{product.unit.name} ({product.unit.symbol})</dd></div>}
            {product.attributes.map((attribute) => <div key={attribute.slug}><dt>{attribute.name}</dt><dd>{attribute.value}</dd></div>)}
          </dl>
        </section>
      )}

      <div className="variant-section-heading"><div><span className="eyebrow">اختيارك</span><h2>الخيارات والتوفر</h2></div>{variants.length > 0 && <span className="variant-count">{formatNumber(variants.length)} خيارات</span>}</div>
      {variants.length === 0 ? (
        <div className="empty-state compact-empty"><strong>لا توجد خيارات إضافية</strong><p>تواصل مع المتجر للاستفسار عن تفاصيل المنتج.</p></div>
      ) : (
        <fieldset className="variant-choice-grid">
          <legend className="sr-only">اختر خيار المنتج</legend>
          {variants.map((v, i) => (
            <label key={v.sku} className={`variant-choice${i === selected ? ' is-selected' : ''}`}>
              <input type="radio" name="variant" checked={i === selected} onChange={() => setSelected(i)} aria-label={`اختيار ${v.sku}`} />
              <span className="variant-choice-check" aria-hidden="true">✓</span>
              <span className="variant-choice-main">
                <strong className="variant-sku" dir="ltr">{v.sku}</strong>
                <span className="variant-choice-details">
                  {v.color ? <span className="variant-color">{namedColorSwatch(v.color) && <span className="color-swatch" aria-hidden="true" style={{ backgroundColor: namedColorSwatch(v.color)! }} />}{v.color}</span> : null}
                  {v.size ? <span>{v.size}</span> : null}
                  {!v.color && !v.size && <span>الخيار الأساسي</span>}
                </span>
              </span>
              <span className="variant-choice-end">
                {product.showPrice && <strong className="variant-choice-price">{v.priceMinor === null ? 'السعر عند الاستفسار' : <bdi dir="auto">{formatMinor(v.priceMinor, product.currency)}</bdi>}</strong>}
                {v.inStock === null ? <span className="badge">التوفر عند الاستفسار</span> : v.inStock ? <span className="badge ok">متوفر</span> : <span className="badge warn">نفدت الكمية</span>}
              </span>
            </label>
          ))}
        </fieldset>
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
            <Link className="btn ghost" to={`/products?store=${encodeURIComponent(store.slug)}`}>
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
