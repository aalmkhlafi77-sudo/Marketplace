import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router';
import { AdminGate } from './components/AdminShell';
import SiteFooter from './components/SiteFooter';
import SiteHeader from './components/SiteHeader';
import { api, RequestError } from './api';
import Account from './pages/Account';
import Browse from './pages/Browse';
import Home from './pages/Home';
import AdminHome from './pages/AdminHome';
import AdminProducts from './pages/AdminProducts';
import AdminCatalogResources from './pages/AdminCatalogResources';
import AdminVendors from './pages/AdminVendors';
import AdminCustomization from './pages/AdminCustomization';
import Login from './pages/Login';
import ProductPage from './pages/ProductPage';
import Register from './pages/Register';
import VendorRegister from './pages/VendorRegister';
import Setup from './pages/Setup';
import { CustomizationProvider, DEFAULT_WHATSAPP_TEMPLATE } from './contexts/CustomizationContext';
import StorePage from './pages/StorePage';
import Stores from './pages/Stores';

export interface User {
  id: string;
  email: string;
  role: string;
  displayName: string;
}

export function useMe() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authUnavailable, setAuthUnavailable] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setAuthUnavailable(false);
    api<{ user: User }>('GET', '/api/auth/me')
      .then((r) => alive && setUser(r.user))
      .catch((error: unknown) => {
        if (!alive) return;
        if (error instanceof RequestError && error.status === 401) {
          setUser(null);
          if (error.sessionStatus && error.sessionStatus !== 'cookie_missing') window.dispatchEvent(new CustomEvent('marketplace:session-expired'));
        } else setAuthUnavailable(true);
      })
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [retryCount]);
  return { user, loading, authUnavailable, retrySessionCheck: () => setRetryCount((count) => count + 1), setUser };
}

function AdminPages() {
  const { pathname } = useLocation();
  if (pathname === '/admin/products') return <AdminProducts />;
  if (pathname === '/admin/categories') return <AdminCatalogResources key={pathname} kind="categories" />;
  if (pathname === '/admin/brands') return <AdminCatalogResources key={pathname} kind="brands" />;
  if (pathname === '/admin/attributes') return <AdminCatalogResources key={pathname} kind="attributes" />;
  if (pathname === '/admin/units') return <AdminCatalogResources key={pathname} kind="units" />;
  if (pathname === '/admin/vendors') return <AdminVendors />;
  if (pathname === '/admin/customization') return <AdminCustomization />;
  return <AdminHome />;
}

export default function App() {
  const { user, loading, authUnavailable, retrySessionCheck, setUser } = useMe();
  useEffect(() => {
    const expireSession = () => setUser(null);
    window.addEventListener('marketplace:session-expired', expireSession);
    return () => window.removeEventListener('marketplace:session-expired', expireSession);
  }, [setUser]);
  const location = useLocation();
  const isAdminArea = location.pathname.startsWith('/admin');
  const [whatsappTemplate, setWhatsappTemplate] = useState(DEFAULT_WHATSAPP_TEMPLATE);

  useEffect(() => {
    let active = true;
    api<{ customization: { tokens: { brand: string; brandDark: string; accent: string; surface: string; surfaceSoft: string; ink: string; muted: string; radius: string; spacing: string; contentWidth: string; font: string }; contact: { whatsappTemplate: string } } }>('GET', '/api/storefront/customization')
      .then(({ customization }) => {
        if (!active) return;
        setWhatsappTemplate(customization.contact.whatsappTemplate);
        const root = document.documentElement;
        const tokens = customization.tokens;
        root.style.setProperty('--brand', tokens.brand);
        root.style.setProperty('--brand-dark', tokens.brandDark);
        root.style.setProperty('--accent', tokens.accent);
        root.style.setProperty('--surface', tokens.surface);
        root.style.setProperty('--surface-soft', tokens.surfaceSoft);
        root.style.setProperty('--ink', tokens.ink);
        root.style.setProperty('--muted', tokens.muted);
        root.style.setProperty('--radius-md', tokens.radius);
        root.style.setProperty('--space-4', tokens.spacing);
        root.style.setProperty('--content-width', tokens.contentWidth);
        root.style.setProperty('--brand-soft', `color-mix(in srgb, ${tokens.brand} 10%, white)`);
        root.style.setProperty('--accent-soft', `color-mix(in srgb, ${tokens.accent} 12%, white)`);
        root.style.fontFamily = tokens.font === 'noto-sans-arabic' ? '"Noto Sans Arabic", Tahoma, sans-serif' : 'Tahoma, "Segoe UI", Arial, sans-serif';
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);
  const routes = (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/products" element={<Browse />} />
      <Route path="/products/:slug" element={<ProductPage />} />
      <Route path="/stores" element={<Stores />} />
      <Route path="/stores/:slug" element={<StorePage />} />
      <Route path="/setup" element={<Setup />} />
      <Route path="/login" element={<Login onLogin={setUser} />} />
      <Route path="/register" element={<Register onLogin={setUser} />} />
      <Route path="/register/vendor" element={<VendorRegister onLogin={setUser} />} />
      <Route path="/admin/*" element={<AdminGate user={user} loading={loading} authUnavailable={authUnavailable} onRetry={retrySessionCheck} onLogout={() => setUser(null)}><AdminPages /></AdminGate>} />
      <Route
        path="/account"
        element={loading
          ? <section className="site-container page-content" role="status">جارٍ التحقق من حالة الحساب…</section>
          : user
            ? <Account user={user} onLogout={() => setUser(null)} />
            : authUnavailable
              ? <section className="site-container page-content state-panel state-error" role="alert"><h1>تعذر التحقق من الحساب</h1><p>لم يتم تسجيل خروجك. تحقق من الاتصال ثم أعد المحاولة.</p><button className="button button-outline" type="button" onClick={retrySessionCheck}>إعادة المحاولة</button></section>
              : <Navigate to="/login" replace />}
      />
      <Route
        path="*"
        element={<section className="site-container page-content not-found-page"><span className="not-found-code" dir="ltr">404</span><span className="eyebrow">لم نعثر على ما تبحث عنه</span><h1>هذه الصفحة غير متاحة</h1><p className="muted">قد يكون الرابط غير صحيح أو نُقل المحتوى إلى مكان آخر.</p><div className="btn-row"><Link className="button" to="/">العودة إلى الرئيسية</Link><Link className="button button-outline" to="/products">استكشاف المنتجات</Link></div></section>}
      />
    </Routes>
  );

  return (
    <CustomizationProvider value={whatsappTemplate}>
    <div className={`app-frame${isAdminArea ? ' is-admin-area' : ''}`}>
      <a className="skip-link" href="#main-content">تجاوز إلى المحتوى</a>
      {!isAdminArea && <SiteHeader user={user} authLoading={loading} onLogout={() => setUser(null)} />}
      {isAdminArea ? <div id="main-content" className="admin-route-content">{routes}</div> : <main id="main-content" className="site-main">{routes}</main>}
      {!isAdminArea && <SiteFooter />}
    </div>
    </CustomizationProvider>
  );
}

export { RequestError };
