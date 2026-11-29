import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '../api';
import type { User } from '../App';
import { categoryBrowseHref, productSearchHref } from '../lib/navigation';

interface Category {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
}

export default function SiteHeader({
  user,
  authLoading,
  onLogout,
}: {
  user: User | null;
  authLoading: boolean;
  onLogout: () => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [categories, setCategories] = useState<Category[]>([]);
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get('q') ?? '');
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    api<{ categories: Category[] }>('GET', '/api/categories')
      .then((result) => active && setCategories(result.categories))
      .catch(() => active && setCategories([]));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setQuery(new URLSearchParams(location.search).get('q') ?? '');
  }, [location.pathname, location.search]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(productSearchHref(query));
  }

  async function logout() {
    try {
      await api<void>('POST', '/api/auth/logout');
      onLogout();
      navigate('/');
    } catch {
      // Keep the session state intact when the server did not confirm logout.
    }
  }

  const roots = categories.filter((category) => category.parentId === null).slice(0, 8);

  return (
    <header className="site-header">
      <div className="utility-bar">
        <div className="site-container utility-inner">
          <span>اكتشف منتجات المتاجر المحلية</span>
          <Link to="/products">تصفح الكتالوج</Link>
        </div>
      </div>
      <div className="site-container header-main">
        <Link to="/" className="brand-lockup" aria-label="Marketplace — الصفحة الرئيسية">
          <span className="brand-mark" aria-hidden="true">M</span>
          <span className="brand-name">Marketplace</span>
        </Link>

        <form className="header-search" role="search" onSubmit={search}>
          <label className="sr-only" htmlFor="site-search">ابحث عن منتج أو متجر</label>
          <input
            id="site-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ابحث عن منتج أو متجر"
          />
          <button type="submit" aria-label="بحث">
            <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>
            <span>بحث</span>
          </button>
        </form>

        <div className={`header-actions${user?.role === 'admin' ? ' is-admin' : ''}`}>
          {authLoading ? (
            <span className="header-auth-placeholder" aria-label="جارٍ التحقق من الحساب" />
          ) : user ? (
            <>
              <Link className="account-link" to="/account">حسابي</Link>
              {user.role === 'admin' && <Link className="account-link admin-shortcut" to="/admin">الإدارة</Link>}
              <button type="button" className="text-button" onClick={() => void logout()}>خروج</button>
            </>
          ) : (
            <>
              <Link className="account-link" to="/login">دخول</Link>
              <Link className="button button-compact" to="/register">إنشاء حساب</Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="menu-toggle"
          aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span aria-hidden="true" />
          <span aria-hidden="true" />
          <span aria-hidden="true" />
        </button>
      </div>

      <div className={`navigation-wrap${menuOpen ? ' is-open' : ''}`}>
        <nav id="primary-navigation" className="site-container primary-navigation" aria-label="التنقل الرئيسي">
          <Link to="/" className={location.pathname === '/' ? 'is-current' : undefined} aria-current={location.pathname === '/' ? 'page' : undefined}>الرئيسية</Link>
          <Link to="/products" className={location.pathname.startsWith('/products') ? 'is-current' : undefined} aria-current={location.pathname.startsWith('/products') ? 'page' : undefined}>المنتجات</Link>
          <Link to="/stores" className={location.pathname.startsWith('/stores') ? 'is-current' : undefined} aria-current={location.pathname.startsWith('/stores') ? 'page' : undefined}>المتاجر</Link>
          {roots.length > 0 ? (
            <details className="category-menu">
              <summary>التصنيفات</summary>
              <div className="category-popover">
                {roots.map((category) => (
                  <Link key={category.id} to={categoryBrowseHref(category.slug)}>
                    {category.name}
                  </Link>
                ))}
              </div>
            </details>
          ) : (
            <Link to="/products">استكشف التصنيفات</Link>
          )}
          {!authLoading && !user && <Link to="/register">إنشاء حساب عميل</Link>}
          {!authLoading && user?.role !== 'vendor' && <Link to="/register/vendor">التسجيل كتاجر</Link>}
        </nav>
      </div>
    </header>
  );
}
