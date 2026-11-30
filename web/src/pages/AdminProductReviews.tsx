import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import './admin-product-reviews.css';

interface ReviewProduct {
  id: string; slug: string; title: string; description: string; editorialStatus: string; reviewNote: string | null;
  productType: string; availabilityState: string; showPrice: boolean;
  categoryName: string | null; store: { id: string; name: string; slug: string; status: string; cityName: string | null };
  vendor: { displayName: string; email: string };
  variants: Array<{ id: string; sku: string; color: string | null; size: string | null; priceMinor: number }>;
  images: Array<{ id: string; path: string }>;
}
export default function AdminProductReviews() {
  const [status, setStatus] = useState<'pending_review' | 'rejected'>('pending_review');
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<ReviewProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    const params = new URLSearchParams({ status, limit: '100' }); if (query.trim()) params.set('q', query.trim());
    api<{ products: ReviewProduct[]; total: number }>('GET', `/api/admin/product-reviews?${params.toString()}`)
      .then((result) => { if (active) { setProducts(result.products); setTotal(result.total); } })
      .catch((cause: Error) => active && setError(cause.message || 'تعذر تحميل قائمة المراجعة.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [status, query, reload]);
  async function decide(product: ReviewProduct, action: 'approve' | 'reject') {
    const note = action === 'reject' ? window.prompt('اكتب سبب الرفض ليظهر للبائع:')?.trim() : undefined;
    if (action === 'reject' && !note) return;
    setBusyId(product.id); setError(''); setNotice('');
    try { await api('POST', `/api/admin/products/${product.id}/review`, { action, ...(note ? { note } : {}) }); setNotice(action === 'approve' ? `تم اعتماد «${product.title}» ونشره.` : `رُفض «${product.title}» مع حفظ السبب.`); setReload((value) => value + 1); }
    catch (cause) { setError((cause as Error).message || 'تعذر حفظ القرار.'); }
    finally { setBusyId(''); }
  }
  return <div className="admin-product-reviews"><header className="admin-page-intro"><div><span className="eyebrow">جودة الكتالوج</span><h1>مراجعة منتجات البائعين</h1><p>المنتج لا يظهر للعامة حتى يُعتمد. قرار المراجعة يسجل المدير ووقته وسبب الرفض في سجل الإدارة.</p></div><span className="admin-count-pill">{loading ? '…' : `${total} منتج`}</span></header>
    {error && <p className="error" role="alert">{error}</p>}{notice && <p className="success" role="status">{notice}</p>}
    <div className="admin-review-controls"><label>ابحث باسم المنتج أو المتجر أو حساب البائع<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label><label>الحالة<select value={status} onChange={(event) => setStatus(event.target.value as typeof status)}><option value="pending_review">بانتظار المراجعة</option><option value="rejected">مرفوضة سابقاً</option></select></label></div>
    {loading ? <div className="admin-list-skeleton" role="status" aria-label="جارٍ تحميل المنتجات"><span /><span /><span /></div> : products.length === 0 ? <section className="empty-state compact-empty"><strong>{status === 'pending_review' ? 'لا توجد منتجات بانتظار المراجعة' : 'لا توجد منتجات مرفوضة'}</strong><p>تظهر الطلبات الجديدة هنا فور إرسال البائع المنتج للمراجعة.</p></section> : <div className="admin-review-list">{products.map((product) => <article className="admin-review-card" key={product.id}><div className="admin-review-media">{product.images[0]?.path ? <img src={`/${product.images[0].path}`} alt="" /> : <span aria-hidden="true">M</span>}</div><div className="admin-review-main"><div className="admin-review-title"><div><h2>{product.title}</h2><p dir="ltr">{product.slug}</p></div><span className={`seller-status-badge product-${product.editorialStatus}`}>{product.editorialStatus === 'pending_review' ? 'بانتظار المراجعة' : 'مرفوض'}</span></div><p>{product.description || 'لا يوجد وصف.'}</p><dl><div><dt>المتجر</dt><dd><Link to={`/stores/${product.store.slug}`} target="_blank">{product.store.name}</Link> · {product.store.cityName ?? 'دون مدينة'}</dd></div><div><dt>البائع</dt><dd>{product.vendor.displayName} · <span dir="ltr">{product.vendor.email}</span></dd></div><div><dt>التصنيف / النوع</dt><dd>{product.categoryName ?? 'دون تصنيف'} · {product.productType === 'variable' ? 'متغير' : 'بسيط'}</dd></div><div><dt>المتغيرات</dt><dd>{product.variants.map((variant) => `${variant.sku}${variant.color ? ` · ${variant.color}` : ''}${variant.size ? ` · ${variant.size}` : ''}`).join('، ') || '—'}</dd></div></dl>{product.reviewNote && <p className="admin-review-rejection"><strong>سبب الرفض السابق:</strong> {product.reviewNote}</p>}<div className="admin-review-actions">{status === 'pending_review' && <><button type="button" className="button" disabled={Boolean(busyId)} onClick={() => void decide(product, 'approve')}>{busyId === product.id ? 'جارٍ الحفظ…' : 'اعتماد ونشر'}</button><button type="button" className="button button-danger" disabled={Boolean(busyId)} onClick={() => void decide(product, 'reject')}>رفض مع السبب</button></>}<Link className="button button-outline" to={`/products/${product.slug}`} target="_blank">معاينة المنتج المنشور إن توفر</Link></div></div></article>)}</div>}
  </div>;
}
