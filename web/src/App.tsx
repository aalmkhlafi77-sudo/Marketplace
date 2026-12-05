import ContactDialog from './components/ContactDialog';
import RouteScroll from './components/RouteScroll';
import { CatalogCityProvider } from './contexts/CatalogCity';
import QuickProductButton from './components/QuickProductButton';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router';
import { AdminGate } from './components/AdminShell';
import SiteFooter from './components/SiteFooter';
import SiteHeader from './components/SiteHeader';
import SpotlightBottomNav from './components/SpotlightBottomNav';
import { useUnreadMessages } from './lib/use-unread-messages';
import { api, RequestError } from './api';
import Account from './pages/Account';
import Browse from './pages/Browse';
import Home from './pages/Home';
import AdminHome from './pages/AdminHome';
import AdminProducts from './pages/AdminProducts';
import AdminCatalogResources from './pages/AdminCatalogResources';
import AdminVendors from './pages/AdminVendors';
import AdminCities from './pages/AdminCities';
import AdminCustomization from './pages/AdminCustomization';
import AdminProductReviews from './pages/AdminProductReviews';
import AdminReviews from './pages/AdminReviews';
import AdminContent from './pages/AdminContent';
import AdminSubscriptions from './pages/AdminSubscriptions';
import FavoritesPage from './pages/FavoritesPage';
import AboutPage from './pages/AboutPage';
import HelpCenterPage from './pages/HelpCenterPage';
import PoliciesPage from './pages/PoliciesPage';
import Login from './pages/Login';
import ProductPage from './pages/ProductPage';
import PublicPlans from './pages/PublicPlans';
import Register from './pages/Register';
import VendorRegister from './pages/VendorRegister';
import Setup from './pages/Setup';
import { useCustomization } from './contexts/CustomizationContext';
import { WishlistProvider, useWishlist } from './contexts/WishlistContext';
import StorePage from './pages/StorePage';
import Stores from './pages/Stores';
import SellerDashboard from './pages/SellerDashboard';
import Messaging from './pages/Messaging';

export interface User {
  id: string;
  email: string;
  role: string;
  displayName: string;
}

let inFlightMeRequest: Promise<{ user: User }> | null = null;

function fetchCurrentMe(): Promise<{ user: User }> {
  if (!inFlightMeRequest) {
    const request = api<{ user: User }>('GET', '/api/auth/me').finally(() => {
      if (inFlightMeRequest === request) inFlightMeRequest = null;
    });
    inFlightMeRequest = request;
  }
  return inFlightMeRequest;
}

export function useMe() {
  const [user, setResolvedUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authUnavailable, setAuthUnavailable] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const sessionVersion = useRef(0);
  const setUser = useCallback((next: User | null) => {
    sessionVersion.current += 1;
    inFlightMeRequest = null;
    setResolvedUser(next);
    setAuthUnavailable(false);
    setLoading(false);
  }, []);
  useEffect(() => {
    let alive = true;
    const version = sessionVersion.current;
    const current = () => alive && sessionVersion.current === version;
    setLoading(true);
    setAuthUnavailable(false);
    fetchCurrentMe()
      .then((r) => current() && setResolvedUser(r.user))
      .catch((error: unknown) => {
        if (!current()) return;
        if (error instanceof RequestError && error.status === 401) {
          setResolvedUser(null);
          if (error.sessionStatus && error.sessionStatus !== 'cookie_missing') window.dispatchEvent(new CustomEvent('marketplace:session-expired'));
        } else setAuthUnavailable(true);
      })
      .finally(() => current() && setLoading(false));
    return () => { alive = false; };
  }, [retryCount]);
  const retrySessionCheck = () => {
    sessionVersion.current += 1;
    inFlightMeRequest = null;
    setRetryCount((count) => count + 1);
  };
  return { user, loading, authUnavailable, retrySessionCheck, setUser };
}

function AdminPages({ user }: { user: User }) {
  const { pathname } = useLocation();
  if (pathname === '/admin/products') return <AdminProducts />;
  if (pathname === '/admin/categories') return <AdminCatalogResources key={pathname} kind="categories" />;
  if (pathname === '/admin/brands') return <AdminCatalogResources key={pathname} kind="brands" />;
  if (pathname === '/admin/attributes') return <AdminCatalogResources key={pathname} kind="attributes" />;
  if (pathname === '/admin/units') return <AdminCatalogResources key={pathname} kind="units" />;
  if (pathname === '/admin/cities') return <AdminCities />;
  if (pathname === '/admin/vendors') return <AdminVendors />;
  if (pathname === '/admin/subscriptions') return <AdminSubscriptions />;
  if (pathname === '/admin/product-reviews') return <AdminProductReviews />;
  if (pathname === '/admin/reviews') return <AdminReviews />;
  if (pathname === '/admin/content') return <AdminContent />;
  if (pathname === '/admin/customization') return <AdminCustomization />;
  if (pathname === '/admin/messages') return <Messaging user={user} adminMode />;
  return <AdminHome />;
}

function AppContent() {
  const { user, loading, authUnavailable, retrySessionCheck, setUser } = useMe();
  useEffect(() => {
    const expireSession = () => setUser(null);
    window.addEventListener('marketplace:session-expired', expireSession);
    return () => window.removeEventListener('marketplace:session-expired', expireSession);
  }, [setUser]);
  const location = useLocation();
  const isAdminArea = location.pathname.startsWith('/admin');
  const isDesignArea =
    location.pathname === '/' ||
    location.pathname.startsWith('/products') ||
    location.pathname.startsWith('/stores') ||
    location.pathname.startsWith('/favorites') ||
    location.pathname.startsWith('/wishlist') ||
    location.pathname.startsWith('/about') ||
    location.pathname.startsWith('/help') ||
    location.pathname.startsWith('/faq') ||
    location.pathname.startsWith('/policies');
  const { customization, loading: customizationLoading, error: customizationError, refresh: refreshCustomization, cssVariables } = useCustomization();

  return (
    <WishlistProvider user={user}>
      <AppLayout
        user={user}
        loading={loading}
        authUnavailable={authUnavailable}
        retrySessionCheck={retrySessionCheck}
        setUser={setUser}
        isAdminArea={isAdminArea}
        isDesignArea={isDesignArea}
        customization={customization}
        customizationLoading={customizationLoading}
        customizationError={customizationError}
        refreshCustomization={refreshCustomization}
        cssVariables={cssVariables}
      />
    </WishlistProvider>
  );
}

function AppLayout({
  user,
  loading,
  authUnavailable,
  retrySessionCheck,
  setUser,
  isAdminArea,
  isDesignArea,
  customization,
  customizationLoading,
  customizationError,
  refreshCustomization,
  cssVariables,
}: {
  user: User | null;
  loading: boolean;
  authUnavailable: boolean;
  retrySessionCheck: () => void;
  setUser: (u: User | null) => void;
  isAdminArea: boolean;
  isDesignArea: boolean;
  customization: ReturnType<typeof useCustomization>['customization'];
  customizationLoading: boolean;
  customizationError: string | null;
  refreshCustomization: () => Promise<void>;
  cssVariables: ReturnType<typeof useCustomization>['cssVariables'];
}) {
  const location = useLocation();
  const { count: wishlistCount } = useWishlist();
  const inMessaging = location.pathname === '/messages';
  const openConversation = inMessaging && new URLSearchParams(location.search).has('thread');
  const unreadMessages = useUnreadMessages(user && user.role !== 'admin' ? user.id : null, !inMessaging && !isAdminArea && customization?.bottomNav?.enabled !== false);

  const routes = (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/products" element={<Browse />} />
      <Route path="/products/:slug" element={<ProductPage user={user} />} />
      <Route path="/stores" element={<Stores />} />
      <Route path="/stores/:slug" element={<StorePage user={user} />} />
      <Route path="/favorites" element={<FavoritesPage user={user} />} />
      <Route path="/wishlist" element={<Navigate to="/favorites" replace />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/help" element={<HelpCenterPage />} />
      <Route path="/faq" element={<HelpCenterPage />} />
      <Route path="/policies" element={<PoliciesPage />} />
      <Route path="/policies/:slug" element={<PoliciesPage />} />
      <Route path="/plans" element={<PublicPlans />} />
      <Route path="/setup" element={<Setup />} />
      <Route path="/login" element={<Login onLogin={setUser} />} />
      <Route path="/register" element={<Register onLogin={setUser} />} />
      <Route path="/register/vendor" element={<VendorRegister onLogin={setUser} />} />
      <Route path="/seller/*" element={loading ? <section className="site-container page-content" role="status">جارٍ التحقق من حساب البائع…</section> : user?.role === 'vendor' ? <SellerDashboard user={user} onLogout={() => setUser(null)} /> : !user ? <Navigate to="/login?next=%2Fseller" replace /> : <section className="site-container page-content state-panel state-error"><h1>هذه المساحة للبائعين</h1><p>سجّل الدخول بحساب بائع لإدارة متجرك.</p><Link className="button" to="/account">العودة إلى حسابي</Link></section>} />
      <Route path="/messages" element={loading ? <section className="site-container page-content" role="status">جارٍ التحقق من الحساب…</section> : !user ? <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace /> : user.role === 'admin' ? <Navigate to="/admin/messages" replace /> : <Messaging user={user} unreadCount={unreadMessages.count} refreshUnread={unreadMessages.refresh} />} />
      <Route path="/admin/*" element={<AdminGate user={user} loading={loading} authUnavailable={authUnavailable} onRetry={retrySessionCheck} onLogout={() => setUser(null)}><AdminPages user={user!} /></AdminGate>} />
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

  const storefrontReady = Boolean(customization) && !customizationLoading;
  return (
    <div className={`app-frame${isAdminArea ? ' is-admin-area' : isDesignArea ? ' ui-studio-storefront' : ''}`} style={cssVariables}>
      <RouteScroll />
      <a className="skip-link" href="#main-content">تجاوز إلى المحتوى</a>
      {!isAdminArea && storefrontReady && <SiteHeader user={user} authLoading={loading} onLogout={() => setUser(null)} />}
      {isAdminArea
        ? <div id="main-content" className="admin-route-content">{routes}</div>
        : customizationLoading
          ? <main id="main-content" className="site-main"><section className="site-container page-content" role="status" aria-live="polite">جارٍ تحميل إعدادات المتجر المنشورة…</section></main>
          : customizationError || !customization
            ? <main id="main-content" className="site-main"><section className="site-container page-content state-panel state-error" role="alert"><h1>تعذر تحميل واجهة المتجر</h1><p>{customizationError ?? 'لا توجد إعدادات منشورة قابلة للقراءة حالياً.'}</p><button className="button button-outline" type="button" onClick={() => void refreshCustomization()}>إعادة المحاولة</button></section></main>
            : <main id="main-content" className="site-main">{routes}</main>}
      {!isAdminArea && storefrontReady && <SiteFooter />}
      {!isAdminArea && storefrontReady && <ContactDialog />}
      {!isAdminArea && storefrontReady && <QuickProductButton user={user} />}
      {!isAdminArea && !openConversation && storefrontReady && <SpotlightBottomNav user={user} wishlistCount={wishlistCount} unreadCount={unreadMessages.count} />}
    </div>
  );
}

export default function App() {
  return <CatalogCityProvider><AppContent /></CatalogCityProvider>;
}

export { RequestError };
