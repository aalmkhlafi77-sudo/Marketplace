import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '../api';
import type { User } from '../App';

const CATALOG_AREAS = [
  { label: 'المنتجات', path: '/admin/products', icon: 'products' },
  { label: 'التصنيفات', path: '/admin/categories', icon: 'categories' },
  { label: 'العلامات التجارية', path: '/admin/brands', icon: 'brand' },
  { label: 'السمات', path: '/admin/attributes', icon: 'attributes' },
  { label: 'وحدات القياس', path: '/admin/units', icon: 'units' },
];
const OPERATIONS_AREAS = [
  { label: 'المدن والمواقع', path: '/admin/cities', icon: 'stores' },
  { label: 'البائعون والمتاجر', path: '/admin/vendors', icon: 'stores' },
  { label: 'الباقات والاشتراكات', path: '/admin/subscriptions', icon: 'subscriptions' },
  { label: 'تخصيص الواجهة', path: '/admin/customization', icon: 'palette' },
  { label: 'مراجعة المنتجات', path: '/admin/product-reviews', icon: 'review' },
  { label: 'إدارة التقييمات', path: '/admin/reviews', icon: 'review' },
  { label: 'المحتوى والسياسات', path: '/admin/content', icon: 'review' },
  { label: 'مراسلات الدعم والبلاغات', path: '/admin/messages', icon: 'inbox' },
];
const FUTURE_AREAS = [
  { label: 'الإعدادات', icon: 'settings' },
];

type AdminIconName = 'overview' | 'products' | 'categories' | 'brand' | 'attributes' | 'units' | 'stores' | 'subscriptions' | 'review' | 'palette' | 'inbox' | 'settings';
const ADMIN_ICON_PATHS: Record<AdminIconName, string> = {
  overview: 'M3 10.5 12 3l9 7.5M5.5 9v11h13V9M9 20v-6h6v6',
  products: 'M4 7.5 12 3l8 4.5v9L12 21l-8-4.5zM4 7.5l8 4.5m8-4.5-8 4.5m0 0V21m-4-10.5v4m8-4v4',
  categories: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  brand: 'M4 7h16v13H4zM7 7V4h10v3M8 11h8M8 15h5',
  attributes: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
  units: 'M4 19V5m0 14h16M8 16v-3m4 3V8m4 8v-5m4 5V6',
  stores: 'M3 10 5 4h14l2 6M4 10v10h16V10M3 10h18M9 20v-6h6v6',
  subscriptions: 'M3 7h18v12H3zM3 11h18M7 15h4M15 15h2',
  palette: 'M12 3a9 9 0 1 0 0 18c2 0 2-3 1-4h3a5 5 0 0 0 5-5A9 9 0 0 0 12 3ZM7 9h.01M11 6h.01M16 7h.01M18 11h.01',
  review: 'M5 3h14v18H5zM8 8h8M8 12h5m-5 4 2 2 5-5',
  inbox: 'M4 4h16v16H4zM4 13h4l2 3h4l2-3h4M8 8h8',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 12l-2-1 2-4 2 1 2-2-1-2 4-2 1 2h3l1-2 4 2-1 2 2 2 2-1 2 4-2 1v3l2 1-2 4-2-1-2 2 1 2-4 2-1-2h-3l-1 2-4-2 1-2-2-2-2 1-2-4 2-1z',
};

function AdminNavIcon({ name }: { name: AdminIconName }) {
  return <svg className="admin-nav-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={ADMIN_ICON_PATHS[name]} /></svg>;
}

export function AdminGate({
  user,
  loading,
  children,
  onLogout,
  authUnavailable,
  onRetry,
}: {
  user: User | null;
  loading: boolean;
  children: ReactNode;
  onLogout: () => void;
  authUnavailable: boolean;
  onRetry: () => void;
}) {
  const [sessionExpired, setSessionExpired] = useState(false);
  useEffect(() => {
    const markExpired = () => setSessionExpired(true);
    window.addEventListener('marketplace:session-expired', markExpired);
    return () => window.removeEventListener('marketplace:session-expired', markExpired);
  }, []);
  if (loading) return <div className="admin-loading" role="status">جارٍ التحقق من صلاحيات الإدارة…</div>;
  if (!user && authUnavailable) return <div className="admin-denied"><h1>تعذر الاتصال بالخادم</h1><p>لم يتم تسجيل خروجك. تعذر التحقق من الجلسة بسبب مشكلة اتصال مؤقتة.</p><button className="button" type="button" onClick={onRetry}>إعادة المحاولة</button></div>;
  if (!user) return <div className="admin-denied"><h1>{sessionExpired ? 'انتهت جلسة الإدارة' : 'تسجيل الدخول مطلوب'}</h1><p>{sessionExpired ? 'انتهت صلاحية الجلسة أو لم يعد رمزها صالحاً. سجّل الدخول مجدداً للمتابعة.' : 'سجّل الدخول بحساب مخوّل للوصول إلى الإدارة.'}</p><Link className="button" to="/login?next=%2Fadmin">تسجيل الدخول</Link></div>;
  if (user.role !== 'admin') return <div className="admin-denied"><h1>لا تملك صلاحية الإدارة</h1><p>هذه المساحة مخصصة لحساب مدير المنصة.</p><Link className="button button-outline" to="/">العودة إلى السوق</Link></div>;
  return <AdminShell user={user} onLogout={onLogout}>{children}</AdminShell>;
}

export default function AdminShell({
  user,
  onLogout,
  children,
}: {
  user: User;
  onLogout: () => void;
  children: ReactNode;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const currentTitle = location.pathname === '/admin' ? 'نظرة عامة' : [...CATALOG_AREAS, ...OPERATIONS_AREAS].find((area) => area.path === location.pathname)?.label ?? 'إدارة الكتالوج';

  async function logout() {
    setLoggingOut(true);
    setLogoutError(null);
    try {
      await api<void>('POST', '/api/auth/logout');
      onLogout();
      navigate('/login');
    } catch {
      setLogoutError('تعذر تسجيل الخروج. حاول مرة أخرى.');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="admin-layout" dir="rtl">
      <aside id="admin-side-panel" className={`admin-sidebar${menuOpen ? ' is-open' : ''}`} aria-label="قائمة الإدارة">
        <Link className="admin-brand" to="/admin"><span className="brand-mark" aria-hidden="true">M</span><span><strong>Marketplace</strong><small>إدارة المنصة</small></span></Link>
        <nav className="admin-nav">
          <Link className={`admin-nav-link${location.pathname === '/admin' ? ' is-active' : ''}`} aria-current={location.pathname === '/admin' ? 'page' : undefined} to="/admin" onClick={() => setMenuOpen(false)}><AdminNavIcon name="overview" />نظرة عامة</Link>
          <div className="admin-nav-heading">إدارة الكتالوج</div>
          {CATALOG_AREAS.map((area) => <Link className={`admin-nav-link${location.pathname === area.path ? ' is-active' : ''}`} aria-current={location.pathname === area.path ? 'page' : undefined} key={area.path} to={area.path} onClick={() => setMenuOpen(false)}><AdminNavIcon name={area.icon as AdminIconName} />{area.label}</Link>)}
          <div className="admin-nav-heading">التشغيل</div>
          {OPERATIONS_AREAS.map((area) => <Link className={`admin-nav-link${location.pathname === area.path ? ' is-active' : ''}`} aria-current={location.pathname === area.path ? 'page' : undefined} key={area.path} to={area.path} onClick={() => setMenuOpen(false)}><AdminNavIcon name={area.icon as AdminIconName} />{area.label}</Link>)}
          <div className="admin-nav-heading">المنصة</div>
          {FUTURE_AREAS.map((area) => <span className="admin-nav-link is-disabled" key={area.label} aria-disabled="true" title={`واجهة ${area.label} ستتوفر في تحديث لاحق`}><AdminNavIcon name={area.icon as AdminIconName} />{area.label}<small>قريباً</small></span>)}
        </nav>
        <div className="admin-sidebar-note">الأقسام المؤجلة موضّحة بوضوح وستظهر عند جاهزيتها.</div>
      </aside>
      {menuOpen && <button type="button" className="admin-scrim" aria-label="إغلاق القائمة" onClick={() => setMenuOpen(false)} />}
      <div className="admin-main-column">
        <header className="admin-topbar">
          <button type="button" className="admin-menu-toggle" aria-label={menuOpen ? 'إغلاق قائمة الإدارة' : 'فتح قائمة الإدارة'} aria-expanded={menuOpen} aria-controls="admin-side-panel" onClick={() => setMenuOpen((value) => !value)}><span aria-hidden="true">☰</span></button>
          <div className="admin-breadcrumb"><span>لوحة الإدارة</span><span aria-hidden="true">/</span><strong>{currentTitle}</strong></div>
          <div className="admin-user"><span className="admin-user-avatar" aria-hidden="true">{user.displayName.slice(0, 1)}</span><span className="admin-user-name"><strong>{user.displayName}</strong><small>{user.email}</small></span></div>
          <Link className="admin-market-link" to="/">عرض السوق</Link>
          {logoutError && <span className="admin-logout-error" role="alert">{logoutError}</span>}
          <button type="button" className="text-button" onClick={() => void logout()} disabled={loggingOut}>{loggingOut ? 'جارٍ الخروج…' : 'تسجيل الخروج'}</button>
        </header>
        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}
