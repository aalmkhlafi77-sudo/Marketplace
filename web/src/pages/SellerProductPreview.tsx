import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api } from '../api';
import { formatMinor } from '../lib/catalog';
import { PRODUCT_STATUS_LABELS, productListReturnTo, type EditorOptions, type ProductDetail, type VendorStore } from '../lib/vendor-product-model';

export default function SellerProductPreview({ store }: { store: VendorStore }) {
  const { id } = useParams(); const [params] = useSearchParams();
  const back = productListReturnTo(params.get('returnTo'));
  const [detail, setDetail] = useState<ProductDetail | null>(null), [options, setOptions] = useState<EditorOptions | null>(null);
  const [error, setError] = useState('');
  const [imageIndex, setImageIndex] = useState(0);
  useEffect(() => {
    let alive = true;
    Promise.all([api<ProductDetail>('GET', `/api/vendor/products/${id}`), api<EditorOptions>('GET', '/api/vendor/product-editor-options')])
      .then(([result, metadata]) => { if (alive) { setDetail(result); setOptions(metadata); } })
      .catch(cause => { if (alive) setError(cause instanceof Error ? cause.message : 'تعذر تحميل المعاينة.'); });
    return () => { alive = false; };
  }, [id]);
  if (error) return <section className="vendor-panel"><p className="error" role="alert">{error}</p><Link to={back}>العودة للمنتجات</Link></section>;
  if (!detail || !options) return <p role="status">جارٍ تحميل المعاينة…</p>;
  const { product } = detail;
  const visible = detail.attributeValues.filter(item => { const attribute = options.attributes.find(attribute => attribute.id === item.attributeId); const setting = product.attributeSettings?.find(setting => setting.attributeId === item.attributeId); return attribute?.showOnProduct && (setting?.showOnProduct ?? true); });
  return <section className="vendor-page"><header className="vendor-page-heading"><div><span className="eyebrow">معاينة خاصة للبائع</span><h1>{product.title}</h1><p>{PRODUCT_STATUS_LABELS[product.editorialStatus]} · {store.name}</p></div><div className="vendor-button-row"><Link to={back}>العودة للمنتجات</Link><Link className="button" to={`/seller/products/${id}/edit?returnTo=${encodeURIComponent(back)}`}>تعديل المنتج</Link>{product.editorialStatus === 'published' && <Link to={`/products/${product.slug}`} target="_blank">فتح صفحة المنتج المنشور</Link>}</div></header>
    <div className="vendor-preview-grid"><section className="vendor-panel"><h2>صور المنتج</h2>{detail.images[imageIndex] ? <img className="vendor-preview-main-image" src={`/${detail.images[imageIndex]!.path.replace(/^\/+/, '')}`} alt={product.title} /> : <p>لم تُضف صور بعد.</p>}<div className="vendor-preview-thumbs">{detail.images.map((image, index) => <button key={image.id} type="button" aria-label={`عرض الصورة ${index + 1}`} aria-pressed={imageIndex === index} onClick={() => setImageIndex(index)}><img src={`/${image.path.replace(/^\/+/, '')}`} alt="" /></button>)}</div></section>
      <section className="vendor-panel"><h2>تفاصيل المنتج</h2>{product.shortDescription && <p>{product.shortDescription}</p>}<p className="vendor-preserve-lines">{product.description}</p><dl>{visible.map(item => <div key={`${item.attributeId}:${item.value}`}><dt>{options.attributes.find(attribute => attribute.id === item.attributeId)?.name}</dt><dd>{item.value}</dd></div>)}</dl>
        <h3>المتغيرات المحفوظة</h3>{detail.variants.map(variant => <article key={variant.id} className="vendor-preview-variant"><strong dir="ltr">{variant.sku}</strong><span>{[variant.color, variant.size, ...variant.attributeValues.map(item => item.value)].filter(Boolean).join(' / ')}</span>{product.showPrice ? <span>{variant.compareAtPriceMinor !== null && <del>{formatMinor(variant.compareAtPriceMinor, options.currency)}</del>} {formatMinor(variant.priceMinor, options.currency)}</span> : <span>السعر عند الاستفسار</span>}</article>)}
      </section></div>
  </section>;
}
