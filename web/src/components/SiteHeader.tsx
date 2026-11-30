import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '../api';
import type { User } from '../App';
import { useCustomization } from '../contexts/CustomizationContext';
import { categoryBrowseHref, productSearchHref } from '../lib/navigation';

interface Category {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
}
interface NavigationSettings { showProducts: boolean; showStores: boolean; showCategories: boolean; megaMenu: boolean; rootLimit: number }
interface BrandIdentity { businessName: string; logoPath: string | null; iconPath: string | null; headerBackground: string; headerScrolledBackground: string; headerOpacity: number; headerScrolledOpacity: number; headerForeground: 'light' | 'dark'; headerScrolledForeground: 'light' | 'dark'; headerPosition: 'static' | 'sticky' | 'fixed'; headerAppearance: 'solid' | 'transparent' | 'glass'; headerBlur: number; logoHeight: number; headerZIndex: '10' | '20' | '30' | '50' | '100'; footerBackground: string; footerForeground: 'light' | 'dark' }
const defaultNavigation: NavigationSettings = { showProducts: true, showStores: true, showCategories: true, megaMenu: true, rootLimit: 8 };
const defaultIdentity: BrandIdentity = { businessName: 'Marketplace', logoPath: null, iconPath: null, headerBackground: '#ffffff', headerScrolledBackground: '#ffffff', headerOpacity: 100, headerScrolledOpacity: 100, headerForeground: 'dark', headerScrolledForeground: 'dark', headerPosition: 'static', headerAppearance: 'solid', headerBlur: 12, logoHeight: 48, headerZIndex: '30', footerBackground: '#183f33', footerForeground: 'light' };

function rgba(hex: string, opacityPercent: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return '#ffffff';
  const value = match[1]!;
  return `rgba(${Number.parseInt(value.slice(0, 2), 16)}, ${Number.parseInt(value.slice(2, 4), 16)}, ${Number.parseInt(value.slice(4, 6), 16)}, ${Math.max(0, Math.min(100, opacityPercent)) / 100})`;
}

function CategoryBranch({ category, all, ancestors = new Set<string>() }: { category: Category; all: Category[]; ancestors?: Set<string> }) {
  if (ancestors.has(category.id)) return null;
  const nextAncestors = new Set(ancestors).add(category.id);
  const children = all.filter((item) => item.parentId === category.id);
  return <div className="mega-menu-branch"><Link to={categoryBrowseHref(category.slug)}>{category.name}</Link>{children.length > 0 && <div className="mega-menu-children">{children.map((child) => <CategoryBranch key={child.id} category={child} all={all} ancestors={nextAncestors} />)}</div>}</div>;
}

export default function SiteHeader({
  user,
  authLoading,
  onLogout,
  previewHome = false,
}: {
  user: User | null;
  authLoading: boolean;
  onLogout: () => void;
  previewHome?: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [categories, setCategories] = useState<Category[]>([]);
  const { customization } = useCustomization();
  const navigation = customization?.navigation ?? defaultNavigation;
  const identity = customization?.brandIdentity ?? defaultIdentity;
  const [isScrolled, setIsScrolled] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(174);
  const headerRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get('q') ?? '');
  const [menuOpen, setMenuOpen] = useState(false);
  const headerOverHero = identity.headerAppearance === 'transparent' && (previewHome || location.pathname === '/');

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
    const frameWindow = headerRef.current?.ownerDocument.defaultView ?? window;
    const updateScrollState = () => setIsScrolled(frameWindow.scrollY > 12);
    updateScrollState();
    frameWindow.addEventListener('scroll', updateScrollState, { passive: true });
    return () => frameWindow.removeEventListener('scroll', updateScrollState);
  }, []);

  useLayoutEffect(() => {
    const overlaysHero = headerOverHero && identity.headerPosition === 'sticky';
    if ((identity.headerPosition !== 'fixed' && !overlaysHero) || !headerRef.current) return;
    const element = headerRef.current;
    const updateHeight = () => setHeaderHeight(element.getBoundingClientRect().height);
    updateHeight();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateHeight);
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [headerOverHero, identity.headerPosition, menuOpen, navigation]);

  useEffect(() => {
    const headerDocument = headerRef.current?.ownerDocument ?? document;
    let link = headerDocument.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) { link = headerDocument.createElement('link'); link.rel = 'icon'; headerDocument.head.appendChild(link); }
    if (identity.iconPath) link.href = identity.iconPath;
    else link.removeAttribute('href');
  }, [identity.iconPath]);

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

  const roots = categories.filter((category) => category.parentId === null).slice(0, navigation.rootLimit);
  const foreground = isScrolled ? identity.headerScrolledForeground : identity.headerForeground;
  const headerStyle = {
    backgroundColor: identity.headerAppearance === 'transparent' && !isScrolled
      ? 'transparent'
      : rgba(isScrolled ? identity.headerScrolledBackground : identity.headerBackground, isScrolled ? identity.headerScrolledOpacity : identity.headerOpacity),
    backdropFilter: identity.headerAppearance === 'glass' ? `blur(${identity.headerBlur}px)` : undefined,
    WebkitBackdropFilter: identity.headerAppearance === 'glass' ? `blur(${identity.headerBlur}px)` : undefined,
    zIndex: Number(identity.headerZIndex),
    position: headerOverHero && identity.headerPosition === 'static' ? 'absolute' : identity.headerPosition === 'static' ? undefined : identity.headerPosition,
    top: headerOverHero || identity.headerPosition !== 'static' ? 0 : undefined,
    insetInline: (headerOverHero && identity.headerPosition === 'static') || identity.headerPosition === 'fixed' ? 0 : undefined,
    marginBottom: headerOverHero && identity.headerPosition === 'sticky' ? -headerHeight : undefined,
  } as const;

  return (
    <>
    {identity.headerPosition === 'fixed' && <div className="site-header-spacer" style={{ height: headerHeight }} aria-hidden="true" />}
    <header ref={headerRef} className={`site-header brand-header-${foreground}${identity.headerPosition === 'sticky' ? ' is-sticky' : identity.headerPosition === 'fixed' ? ' is-fixed' : ''}${identity.headerAppearance === 'transparent' && !isScrolled ? ' is-transparent-over-hero' : ''}${identity.headerAppearance === 'glass' ? ' is-glass' : ''}${isScrolled ? ' is-scrolled' : ''}`} style={headerStyle}>
      <div className="utility-bar">
        <div className="site-container utility-inner">
          <span>اكتشف منتجات المتاجر المحلية</span>
          <Link to="/products">تصفح الكتالوج</Link>
        </div>
      </div>
      <div className="site-container header-main">
        <Link to="/" className="brand-lockup" aria-label={`${identity.businessName} — الصفحة الرئيسية`}>
          {identity.logoPath ? <img className="brand-logo" style={{ height: identity.logoHeight }} src={identity.logoPath} alt="" /> : <span className="brand-mark" aria-hidden="true">{identity.businessName.slice(0, 1).toUpperCase()}</span>}
          <span className="brand-name">{identity.businessName}</span>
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
          {navigation.showProducts && <Link to="/products" className={location.pathname.startsWith('/products') ? 'is-current' : undefined} aria-current={location.pathname.startsWith('/products') ? 'page' : undefined}>المنتجات</Link>}
          {navigation.showStores && <Link to="/stores" className={location.pathname.startsWith('/stores') ? 'is-current' : undefined} aria-current={location.pathname.startsWith('/stores') ? 'page' : undefined}>المتاجر</Link>}
          {navigation.showCategories && roots.length > 0 && (
            <details className={`category-menu${navigation.megaMenu ? ' has-mega-menu' : ''}`}>
              <summary>التصنيفات</summary>
              <div className={`category-popover${navigation.megaMenu ? ' is-mega-menu' : ' is-simple'}`}>
                {roots.map((category) => <CategoryBranch key={category.id} category={category} all={categories} />)}
              </div>
            </details>
          )}
          {!authLoading && !user && <Link to="/register">إنشاء حساب عميل</Link>}
          {!authLoading && user?.role !== 'vendor' && <Link to="/register/vendor">التسجيل كتاجر</Link>}
        </nav>
      </div>
    </header>
    </>
  );
}
