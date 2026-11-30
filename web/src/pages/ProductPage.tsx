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
    id: string;
    slug: string;
    title: string;
    description: string | null;
    availabilityState: string;
    editorialStatus: string;
    productType: 'simple' | 'variable';
    showPrice: boolean;
    brand: { name: string; slug: string; logoPath: string | null } | null;
    unit: { name: string; symbol: string } | null;
    attributes: Array<{ name: string; slug: string; valueType: string; values: string[]; displayType: 'select' | 'buttons' | 'color' | 'image'; showOnProduct: boolean; useInFilters: boolean; useInVariants: boolean; swatchSize: 'small' | 'medium' | 'large'; optionMetadata: Record<string, { colorHex?: string; imagePath?: string }> }>;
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
    id: string;
    sku: string;
    color: string | null;
    size: string | null;
    priceMinor: number | null;
    inStock: boolean | null;
    attributeValues: Array<{ attributeId: string; name: string; slug: string; value: string; displayType: string; optionMetadata: Record<string, { colorHex?: string; imagePath?: string }> }>;
  }>;
  images: Array<{ path: string; position: number; colorValue: string | null; variantId: string | null }>;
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
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const whatsappTemplate = useWhatsAppTemplate();

  useEffect(() => {
    let alive = true;
    setDetail(null);
    setError(null);
    setSelected(0);
    setSelectedImage(0);
    api<Detail>('GET', `/api/products/${slug}`)
      .then((r) => { if (!alive) return; setDetail(r); setSelectedColor(r.product.attributes.find((attribute) => attribute.slug === 'color' && attribute.useInVariants)?.values[0] ?? ''); setSelectedSize(r.product.attributes.find((attribute) => attribute.slug === 'size' && attribute.useInVariants)?.values[0] ?? ''); })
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
  const variant = product.productType === 'variable' ? variants[selected] : variants[0];
  const colorAttribute = product.attributes.find((attribute) => attribute.slug === 'color' && attribute.useInVariants);
  const sizeAttribute = product.attributes.find((attribute) => attribute.slug === 'size' && attribute.useInVariants);
  const activeColor = variant?.color ?? variant?.attributeValues.find((item) => item.slug === 'color')?.value ?? selectedColor;
  const activeSize = variant?.size ?? variant?.attributeValues.find((item) => item.slug === 'size')?.value ?? selectedSize;
  const variantDescription = [activeColor, activeSize, ...(variant?.attributeValues ?? []).filter((item) => !(item.slug === 'color' && variant?.color) && !(item.slug === 'size' && variant?.size) && item.slug !== 'color' && item.slug !== 'size').map((item) => `${item.name}: ${item.value}`)].filter(Boolean).join(' · ');
  const variantContext: InquiryContext = {
    productId: product.id,
    variantId: variant?.id,
    productTitle: product.title,
    productSlug: product.slug,
    storeName: store.name,
    variantLabel: `${variant?.sku ?? ''}${variantDescription ? `${variant?.sku ? ' — ' : ''}${variantDescription}` : ''}` || undefined,
  };
  const inquiryUrl = buildInquiryUrl(inquiry.channels, variantContext, '', undefined, whatsappTemplate);
  const variantImages = variant?.id ? images.filter((image) => image.variantId === variant.id) : [];
  const colorImages = activeColor ? images.filter((image) => image.colorValue === activeColor && !image.variantId) : [];
  const commonImages = images.filter((image) => !image.colorValue && !image.variantId);
  const visibleImages = variantImages.length ? variantImages : colorImages.length ? colorImages : commonImages.length ? commonImages : images;
  const activeImage = visibleImages[selectedImage] ?? visibleImages[0];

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
            {visibleImages.length > 1 && <span className="product-image-counter" dir="ltr">{formatNumber(selectedImage + 1)} / {formatNumber(visibleImages.length)}</span>}
          </div>
          {visibleImages.length > 1 && (
            <div className="product-thumbnails" role="group" aria-label="صور المنتج">
              {visibleImages.map((image, index) => (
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
          {product.productType === 'simple' && colorAttribute && <fieldset className="product-option-selector"><legend>{colorAttribute.name}</legend><div className={`product-option-values swatch-${colorAttribute.swatchSize}`}>{colorAttribute.values.map((value) => <label className={`product-option-value${selectedColor === value ? ' is-selected' : ''}`} key={value}><input type="radio" name="product-color" value={value} checked={selectedColor === value} onChange={() => { setSelectedColor(value); setSelectedImage(0); }} /><span>{colorAttribute.displayType === 'color' ? <i className="attribute-color-swatch" style={{ backgroundColor: colorAttribute.optionMetadata[value]?.colorHex ?? '#ddd' }} /> : colorAttribute.displayType === 'image' && colorAttribute.optionMetadata[value]?.imagePath ? <img src={`/${colorAttribute.optionMetadata[value]!.imagePath}`} alt="" /> : null}{value}</span></label>)}</div></fieldset>}
          {product.productType === 'simple' && sizeAttribute && <fieldset className="product-option-selector"><legend>{sizeAttribute.name}</legend><div className="product-option-values">{sizeAttribute.values.map((value) => <label className={`product-option-value${selectedSize === value ? ' is-selected' : ''}`} key={value}><input type="radio" name="product-size" value={value} checked={selectedSize === value} onChange={() => setSelectedSize(value)} /><span>{value}</span></label>)}</div></fieldset>}
          {variant && (
            <div className="selected-variant" aria-live="polite">
              <span><small>المتغير المحدد</small><strong>{variant.sku}</strong></span>
              <span><small>السعر</small><strong>{product.showPrice && variant.priceMinor !== null ? <bdi dir="auto">{formatMinor(variant.priceMinor, product.currency)}</bdi> : 'عند الاستفسار'}</strong></span>
              {variant.inStock !== null && <span><small>التوفر</small><strong>{variant.inStock ? 'متوفر' : 'نفد'}</strong></span>}
            </div>
          )}
          {inquiryUrl ? (
            <InquiryAction
              className={`button product-primary-action${inquiry.channels.some((channel) => channel.type === 'whatsapp') ? ' is-whatsapp' : ''}`}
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
            {product.attributes.filter((attribute) => attribute.showOnProduct && attribute.slug !== 'color' && attribute.slug !== 'size').map((attribute) => <div key={attribute.slug}><dt>{attribute.name}</dt><dd>{attribute.values.join('، ')}</dd></div>)}
          </dl>
        </section>
      )}

      <div className="variant-section-heading"><div><span className="eyebrow">اختيارك</span><h2>الخيارات والتوفر</h2></div>{variants.length > 0 && <span className="variant-count">{formatNumber(variants.length)} خيارات</span>}</div>
      {variants.length === 0 ? (
        <div className="empty-state compact-empty"><strong>لا توجد خيارات إضافية</strong><p>تواصل مع المتجر للاستفسار عن تفاصيل المنتج.</p></div>
      ) : (
        <fieldset className="variant-choice-grid">
          <legend className="sr-only">اختر خيار المنتج</legend>
          {variants.map((v, i) => {
            const colorAttributeValue = v.attributeValues.find((item) => item.slug === 'color');
            const sizeAttributeValue = v.attributeValues.find((item) => item.slug === 'size');
            const colorValue = v.color ?? colorAttributeValue?.value;
            const sizeValue = v.size ?? sizeAttributeValue?.value;
            return (
            <label key={v.sku} className={`variant-choice${i === selected ? ' is-selected' : ''}`}>
              <input type="radio" name="variant" checked={i === selected} onChange={() => { setSelected(i); const color = v.color ?? v.attributeValues.find((item) => item.slug === 'color')?.value; const size = v.size ?? v.attributeValues.find((item) => item.slug === 'size')?.value; if (color) setSelectedColor(color); if (size) setSelectedSize(size); setSelectedImage(0); }} aria-label={`اختيار ${v.sku}`} />
              <span className="variant-choice-check" aria-hidden="true">✓</span>
              <span className="variant-choice-main">
                <strong className="variant-sku" dir="ltr">{v.sku}</strong>
                <span className="variant-choice-details">
                  {colorValue ? <span className="variant-color"><span className="color-swatch" aria-hidden="true" style={{ backgroundColor: colorAttributeValue?.optionMetadata[colorValue]?.colorHex ?? namedColorSwatch(colorValue) ?? '#ddd' }} />{colorValue}</span> : null}
                  {sizeValue ? <span>{sizeValue}</span> : null}
                  {v.attributeValues.filter((item) => item.slug !== 'color' && item.slug !== 'size').map((item) => <span key={item.attributeId}>{item.displayType === 'color' && item.optionMetadata[item.value]?.colorHex && <i className="attribute-color-swatch" style={{ backgroundColor: item.optionMetadata[item.value]!.colorHex }} />} {item.displayType === 'image' && item.optionMetadata[item.value]?.imagePath && <img className="variant-option-image" src={`/${item.optionMetadata[item.value]!.imagePath}`} alt="" />} {item.name}: {item.value}</span>)}
                  {!v.color && !v.size && v.attributeValues.length === 0 && <span>الخيار الأساسي</span>}
                </span>
              </span>
              <span className="variant-choice-end">
                {product.showPrice && <strong className="variant-choice-price">{v.priceMinor === null ? 'السعر عند الاستفسار' : <bdi dir="auto">{formatMinor(v.priceMinor, product.currency)}</bdi>}</strong>}
                {v.inStock === null ? <span className="badge">التوفر عند الاستفسار</span> : v.inStock ? <span className="badge ok">متوفر</span> : <span className="badge warn">نفدت الكمية</span>}
              </span>
            </label>
            );
          })}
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
