import QuickProduct from './QuickProduct';
import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import type { User } from '../App';
import { api } from '../api';
import { formatNumber } from '../lib/catalog';
import { allowVendorNavigation } from '../lib/use-vendor-unsaved';
import { STORE_STATUS_LABELS, type DashboardData } from '../lib/vendor-product-model';
import { SUBSCRIPTION_STATUS_LABELS } from '../lib/subscriptions';
import SellerProducts from './SellerProducts';
import SellerProductEditor from './SellerProductEditor';
import SellerStoreProfile from './SellerStoreProfile';
import SellerProductPreview from './SellerProductPreview';
import SellerSubscription from './SellerSubscription';
import './seller-dashboard.css';

function Overview({ data }: { data: DashboardData }) {
  const metrics = [['إجمالي المنتجات', 'totalProducts'], ['منشور', 'publishedProducts'], ['مسودات', 'unpublishedProducts'], ['قيد المراجعة', 'pendingReviewProducts'], ['مرفوض', 'rejectedProducts'], ['مؤرشف', 'archivedProducts'], ['غير متاح', 'unavailableProducts'], ['بدء تواصل مسجل', 'contactStartsRecorded'], ['بدء تواصل آخر 30 يوماً', 'contactStartsLast30Days']];
  const sub = data.subscription;
  return <section className="vendor-page"><header className="vendor-page-heading"><div><span className="eyebrow">مساحة إدارة متجرك</span><h1>لوحة البائع</h1><p>مرحباً بك في {data.store.name}</p></div><Link className="button" to="/seller/products/new">إضافة منتج جديد</Link></header>
    <section className="vendor-panel vendor-store-summary"><div className="vendor-store-identity">{data.store.logoPath ? <img src={`/${data.store.logoPath}`} alt="شعار المتجر" /> : <span aria-hidden="true">{data.store.name.slice(0, 1)}</span>}<div><h2>{data.store.name}</h2><p dir="ltr">/{data.store.slug}</p><span className={`seller-status-badge status-${data.store.status}`}>{STORE_STATUS_LABELS[data.store.status]}</span></div></div><div className="vendor-button-row"><Link className="button button-outline" to="/seller/store">إدارة بيانات المتجر</Link>{['approved', 'selling_enabled', 'on_hold'].includes(data.store.status) && sub.canBePublic !== false && <Link to={`/stores/${data.store.slug}`} target="_blank">معاينة المتجر</Link>}</div></section>
    {sub.available && (
      <section className="vendor-panel">
        <div className="m08-panel-head">
          <div>
            <h2>حالة الاشتراك وحصة المنتجات</h2>
            <div className="m08-meta-line">
              <span>الباقة: {sub.planName ?? 'دون باقة'}</span>
              <span>·</span>
              <span>الحالة: {SUBSCRIPTION_STATUS_LABELS[sub.effectiveStatus ?? sub.status ?? 'none'] ?? sub.status}</span>
              {sub.maxProducts !== null && sub.maxProducts !== undefined && (
                <>
                  <span>·</span>
                  <span className="m08-num">الاستهلاك: {formatNumber(sub.usedProducts ?? 0)} / {formatNumber(sub.maxProducts)}</span>
                </>
              )}
              {sub.daysRemaining !== null && sub.daysRemaining !== undefined && (
                <>
                  <span>·</span>
                  <span className="m08-num">المتبقي: {formatNumber(sub.daysRemaining)} يوم</span>
                </>
              )}
            </div>
          </div>
          <Link className="button button-outline" to="/seller/subscription">إدارة الاشتراك والتوثيق</Link>
        </div>
        {sub.blockReason && <p className="vendor-notice" role="alert">{sub.blockReason}</p>}
      </section>
    )}
    {data.store.reviewNote && <p className="vendor-notice">ملاحظة الإدارة: {data.store.reviewNote}</p>}{data.store.holdReason && <p className="vendor-notice">سبب التعليق: {data.store.holdReason}</p>}
    <section className="seller-metrics" aria-label="مؤشرات المتجر">{metrics.map(([label, key]) => <article className="seller-metric" key={key}><span>{label}</span><strong>{formatNumber(data.metrics[key!] ?? 0)}</strong></article>)}</section>
    <section className="vendor-panel"><h2>إدارة متجرك</h2><p>تابع اعتماد المنتجات، وحدّث ملف المتجر، وأدر باقة الاشتراك ووثائق التوثيق.</p><div className="vendor-button-row"><Link className="button" to="/seller/products">إدارة المنتجات</Link><Link className="button button-outline" to="/seller/subscription">الاشتراك والتوثيق</Link><Link to="/seller/store">ملف المتجر وقنوات التواصل</Link><Link to="/messages">المحادثات والإشعارات</Link></div></section>
    <VendorInquiries />
  </section>;
}
function VendorInquiries() {
  const [rows, setRows] = useState<Array<{ id: string; product: { title: string; slug: string }; channelType: string; createdAt: string; deliveryStatus: 'unknown' }>>([]);
  const [loading, setLoading] = useState(true), [error, setError] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => { let alive = true; setLoading(true); setError(false); api<{ inquiries: typeof rows }>('GET', '/api/vendor/inquiries?limit=20').then(result => { if (alive) setRows(result.inquiries); }).catch(() => { if (alive) setError(true); }).finally(() => { if (alive) setLoading(false); }); return () => { alive = false; }; }, [retry]);
  const labels: Record<string, string> = { whatsapp: 'واتساب', phone: 'هاتف', email: 'بريد إلكتروني', url: 'موقع خارجي' };
  return <section className="vendor-panel"><h2>سجل بدء التواصل</h2>{loading ? <p role="status">جارٍ تحميل سجلات التواصل…</p> : error ? <p role="alert">تعذر تحميل سجل التواصل. <button type="button" onClick={() => setRetry(value => value + 1)}>إعادة المحاولة</button></p> : !rows.length ? <p>لا توجد أحداث بدء تواصل مسجلة بعد.</p> : <><p className="vendor-help">سجلات النقر لفتح قناة خارجية فقط؛ لا تثبت إرسال الرسالة أو وصولها أو إتمام بيع.</p><div className="seller-inquiry-list">{rows.map(row => <article key={row.id}><Link to={`/products/${row.product.slug}`}>{row.product.title}</Link><span>{labels[row.channelType] ?? row.channelType}</span><time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString('ar-SA')}</time><small>الإرسال غير معلوم</small></article>)}</div></>}</section>;
}
export default function SellerDashboard({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [data, setData] = useState<DashboardData | null>(null), [error, setError] = useState('');
  const [revision, setRevision] = useState(0), [menuOpen, setMenuOpen] = useState(false), [loggingOut, setLoggingOut] = useState(false);
  const location = useLocation(), navigate = useNavigate();
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    let alive = true;
    api<DashboardData>('GET', '/api/vendor/dashboard').then(result => { if (alive) { setData(result); setError(''); } }).catch(cause => { if (alive) setError(cause instanceof Error ? cause.message : 'تعذر تحميل لوحة البائع.'); });
    setMenuOpen(false);
    return () => { alive = false; };
  }, [revision, location.pathname]);
  async function logout() {
    if (loggingOut || !allowVendorNavigation()) return;
    setLoggingOut(true);
    try { await api('POST', '/api/auth/logout'); onLogout(); navigate('/'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر تسجيل الخروج.'); }
    finally { setLoggingOut(false); }
  }
  return <div className="vendor-workspace seller-dashboard">
    <button type="button" className="vendor-mobile-navigation" aria-expanded={menuOpen} aria-controls="vendor-navigation" onClick={() => setMenuOpen(value => !value)}>قائمة لوحة البائع <span aria-hidden="true">☰</span></button>
    <aside className={`vendor-sidebar${menuOpen ? ' is-open' : ''}`} id="vendor-navigation"><div className="vendor-sidebar-brand"><span aria-hidden="true">M</span><div><strong>Marketplace</strong><small>إدارة المتجر</small></div></div><div className="vendor-sidebar-owner"><strong>{data?.store.name ?? user.displayName}</strong><small>{user.displayName}</small></div><nav aria-label="تنقل لوحة البائع"><NavLink to="/seller" end>نظرة عامة</NavLink><NavLink to="/seller/products">إدارة المنتجات</NavLink><NavLink to="/seller/subscription">الاشتراك والتوثيق</NavLink><NavLink to="/seller/store">ملف المتجر والإعدادات</NavLink><Link to="/messages">المحادثات والإشعارات</Link></nav><Link to="/">عرض السوق</Link><button type="button" disabled={loggingOut} onClick={() => void logout()}>تسجيل الخروج</button></aside>
    <div className="vendor-main-content">{error && <div className="error" role="alert">{error}<button type="button" onClick={reload}>إعادة المحاولة</button></div>}{!data ? <p role="status">جارٍ تحميل بيانات المتجر…</p> : <Routes><Route index element={<Overview data={data} />} /><Route path="products" element={<SellerProducts onSaved={reload} />} /><Route path="quick-product" element={<QuickProduct user={user} />} /><Route path="products/new" element={<SellerProductEditor onSaved={reload} />} /><Route path="products/:id/edit" element={<SellerProductEditor onSaved={reload} />} /><Route path="products/:id/preview" element={<SellerProductPreview store={data.store} />} /><Route path="subscription" element={<SellerSubscription />} /><Route path="store" element={<SellerStoreProfile store={data.store} onSaved={reload} />} /><Route path="*" element={<Navigate to="/seller" replace />} /></Routes>}</div>
  </div>;
}
