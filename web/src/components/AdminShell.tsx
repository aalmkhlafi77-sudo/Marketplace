import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '../api';
import type { User } from '../App';

const ADMIN_AREAS = [
  { label: 'المنتجات', stage: 'M02' },
  { label: 'التصنيفات', stage: 'M02' },
  { label: 'العلامات التجارية', stage: 'M02' },
  { label: 'السمات', stage: 'M02' },
  { label: 'وحدات القياس', stage: 'M02' },
  { label: 'الوسائط', stage: 'M02' },
  { label: 'المتاجر', stage: 'M04' },
  { label: 'الإعدادات', stage: 'M05' },
];

export function AdminGate({
  user,
  loading,
  children,
  onLogout,
}: {
  user: User | null;
  loading: boolean;
  children: ReactNode;
  onLogout: () => void;
}) {
  if (loading) return <div className="admin-loading" role="status">جارٍ التحقق من صلاحيات الإدارة…</div>;
  if (!user) return <div className="admin-denied"><h1>تسجيل الدخول مطلوب</h1><p>سجّل الدخول بحساب مخوّل للوصول إلى الإدارة.</p><Link className="button" to="/login?next=%2Fadmin">تسجيل الدخول</Link></div>;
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
          <Link className={`admin-nav-link${location.pathname === '/admin' ? ' is-active' : ''}`} to="/admin" onClick={() => setMenuOpen(false)}><span className="admin-nav-icon" aria-hidden="true">⌂</span>نظرة عامة</Link>
          <div className="admin-nav-heading">إدارة الكتالوج</div>
          {ADMIN_AREAS.slice(0, 6).map((area) => <span className="admin-nav-link is-disabled" key={area.label} aria-disabled="true" title={`واجهة ${area.label} ضمن ${area.stage}`}><span className="admin-nav-icon" aria-hidden="true">·</span>{area.label}<small>{area.stage}</small></span>)}
          <div className="admin-nav-heading">المنصة</div>
          {ADMIN_AREAS.slice(6).map((area) => <span className="admin-nav-link is-disabled" key={area.label} aria-disabled="true" title={`واجهة ${area.label} ضمن ${area.stage}`}><span className="admin-nav-icon" aria-hidden="true">·</span>{area.label}<small>{area.stage}</small></span>)}
        </nav>
        <div className="admin-sidebar-note">الأقسام غير المتاحة تظهر بوضوح ولا تنفذ عمليات خلفية.</div>
      </aside>
      {menuOpen && <button className="admin-scrim" aria-label="إغلاق القائمة" onClick={() => setMenuOpen(false)} />}
      <div className="admin-main-column">
        <header className="admin-topbar">
          <button type="button" className="admin-menu-toggle" aria-expanded={menuOpen} aria-controls="admin-side-panel" onClick={() => setMenuOpen((value) => !value)}><span aria-hidden="true">☰</span><span className="sr-only">فتح قائمة الإدارة</span></button>
          <div className="admin-breadcrumb"><span>لوحة الإدارة</span><span aria-hidden="true">/</span><strong>نظرة عامة</strong></div>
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
