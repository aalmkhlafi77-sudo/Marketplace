import { ContactLink } from './ContactDialog';
import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '../api';
import type { User } from '../App';
import { useCustomization } from '../contexts/CustomizationContext';
import { isSectionActive } from '../lib/customization';
import { categoryBrowseHref, productSearchHref } from '../lib/navigation';
import AnnouncementTicker from './AnnouncementTicker';
import SocialLinksBar from './SocialLinksBar';

interface Category {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  icon?: string | null;
  imagePath?: string | null;
}
interface NavigationSettings { showProducts: boolean; showStores: boolean; showCategories: boolean; megaMenu: boolean; rootLimit: number }
interface BrandIdentity {
  businessName: string;
  logoPath: string | null;
  iconPath: string | null;
  headerBackground: string;
  headerScrolledBackground: string;
  headerOpacity: number;
  headerScrolledOpacity: number;
  headerForeground: 'light' | 'dark';
  headerScrolledForeground: 'light' | 'dark';
  headerPosition: 'static' | 'sticky' | 'fixed';
  headerAppearance: 'solid' | 'transparent' | 'glass';
  headerBlur: number;
  logoHeight: number;
  headerZIndex: '10' | '20' | '30' | '50' | '100';
  footerBackground: string;
  footerForeground: 'light' | 'dark';
}
const defaultNavigation: NavigationSettings = { showProducts: true, showStores: true, showCategories: true, megaMenu: true, rootLimit: 8 };
const defaultIdentity: BrandIdentity = {
  businessName: 'Marketplace',
  logoPath: null,
  iconPath: null,
  headerBackground: '#ffffff',
  headerScrolledBackground: '#ffffff',
  headerOpacity: 100,
  headerScrolledOpacity: 100,
  headerForeground: 'dark',
  headerScrolledForeground: 'dark',
  headerPosition: 'static',
  headerAppearance: 'solid',
  headerBlur: 12,
  logoHeight: 44,
  headerZIndex: '30',
  footerBackground: '#183f33',
  footerForeground: 'light',
};

function rgba(hex: string, opacityPercent: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return '#ffffff';
  const value = match[1]!;
  return `rgba(${Number.parseInt(value.slice(0, 2), 16)}, ${Number.parseInt(value.slice(2, 4), 16)}, ${Number.parseInt(value.slice(4, 6), 16)}, ${Math.max(0, Math.min(100, opacityPercent)) / 100})`;
}

function MobileDrawerIcon({ kind }: { kind: 'home' | 'products' | 'stores' | 'categories' | 'login' | 'vendor' }) {
  if (kind === 'home') {
    return (
      <svg className="mobile-drawer-link-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z" />
      </svg>
    );
  }
  if (kind === 'products') {
    return (
      <svg className="mobile-drawer-link-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
      </svg>
    );
  }
  if (kind === 'stores') {
    return (
      <svg className="mobile-drawer-link-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M3.5 9.5L5.2 4h13.6l1.7 5.5A3 3 0 0 1 17.5 13a3 3 0 0 1-2.8-2 3 3 0 0 1-5.4 0 3 3 0 0 1-5.8-1.5Z" />
        <path d="M5 13v7h14v-7" />
      </svg>
    );
  }
  if (kind === 'categories') {
    return (
      <svg className="mobile-drawer-link-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 3L3 8l9 5 9-5-9-5Z" />
        <path d="M3 12.5l9 5 9-5" />
        <path d="M3 17l9 5 9-5" />
      </svg>
    );
  }
  if (kind === 'login') {
    return (
      <svg className="mobile-drawer-link-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="12" cy="8.2" r="3.6" />
        <path d="M4.8 19.6c1.5-3.2 4.1-4.8 7.2-4.8s5.7 1.6 7.2 4.8" />
      </svg>
    );
  }
  return (
    <svg className="mobile-drawer-link-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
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
  const currentCategory = location.pathname === '/products' ? new URLSearchParams(location.search).get('category') : null;
  const [categories, setCategories] = useState<Category[]>([]);
  const { customization, previewMode } = useCustomization();
  const navigation = customization?.navigation ?? defaultNavigation;
  const identity = customization?.brandIdentity ?? defaultIdentity;
  const [isScrolled, setIsScrolled] = useState(false);
  const [scrollY, setScrollY] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(84);
  const [tickerHeight, setTickerHeight] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const headerRef = useRef<HTMLElement>(null);
  const tickerWrapRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get('q') ?? '');
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [megaOpen, setMegaOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [activeRootId, setActiveRootId] = useState<string | null>(null);
  const [activeMobileRootId, setActiveMobileRootId] = useState<string | null>(null);

  const isHomeRoute = previewHome || location.pathname === '/';
  const enabledSections = customization?.sections.filter((section) => section.enabled) ?? [];
  const topTicker = enabledSections.find(
    (section) =>
      section.type === 'announcement-ticker' &&
      (previewMode || isSectionActive(section, clock)) &&
      (section.body ?? '').trim().length > 0,
  ) ?? null;
  const hasHomeHero = isHomeRoute && (enabledSections.length === 0 || enabledSections.some((section) => section.type === 'hero'));
  const headerOverHero = hasHomeHero && (identity.headerAppearance === 'transparent' || identity.headerAppearance === 'glass');

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    api<{ categories: Category[] }>('GET', '/api/categories')
      .then((result) => active && setCategories(result.categories))
      .catch(() => active && setCategories([]));
    return () => {
      active = false;
    };
  }, []);

  const roots = categories.filter((category) => category.parentId === null).slice(0, navigation.rootLimit);



  useEffect(() => {
    if (!roots.length) {
      setActiveRootId(null);
      setActiveMobileRootId(null);
      return;
    }
    if (!activeRootId || !roots.some((cat) => cat.id === activeRootId)) {
      setActiveRootId(roots[0]!.id);
    }
    if (!activeMobileRootId || !roots.some((cat) => cat.id === activeMobileRootId)) {
      setActiveMobileRootId(roots[0]!.id);
    }
  }, [roots, activeRootId, activeMobileRootId]);

  useEffect(() => {
    if (!currentCategory) return;
    let current = categories.find(category => category.slug === currentCategory);
    const visited = new Set<string>();
    while (current?.parentId && !visited.has(current.id)) {
      visited.add(current.id);
      current = categories.find(category => category.id === current!.parentId);
    }
    if (current) setActiveMobileRootId(current.id);
  }, [currentCategory, categories]);

  useEffect(() => {
    const frameWindow = headerRef.current?.ownerDocument.defaultView ?? window;
    const updateScrollState = () => {
      const y = frameWindow.scrollY;
      setScrollY(y);
      setIsScrolled(y > 18);
    };
    updateScrollState();
    frameWindow.addEventListener('scroll', updateScrollState, { passive: true });
    return () => frameWindow.removeEventListener('scroll', updateScrollState);
  }, []);

  useLayoutEffect(() => {
    const element = headerRef.current;
    if (!element) return;
    const measuredElement = element.querySelector<HTMLElement>('.header-main') ?? element;
    const frameWindow = element.ownerDocument.defaultView ?? window;
    let animationFrame = 0;
    const updateHeight = () => {
      const measured = measuredElement.offsetHeight;
      setHeaderHeight((previous) => previous === measured ? previous : measured);
      const frame = element.closest('.app-frame, .customization-preview-storefront') as HTMLElement | null;
      if (frame) {
        const value = `${measured}px`;
        if (frame.style.getPropertyValue('--site-header-height') !== value) frame.style.setProperty('--site-header-height', value);
      }
    };
    updateHeight();
    const scheduleMeasurement = () => {
      frameWindow.cancelAnimationFrame(animationFrame);
      animationFrame = frameWindow.requestAnimationFrame(updateHeight);
    };
    frameWindow.addEventListener('resize', scheduleMeasurement);
    scheduleMeasurement();
    return () => {
      frameWindow.removeEventListener('resize', scheduleMeasurement);
      frameWindow.cancelAnimationFrame(animationFrame);
    };
  }, [headerOverHero, identity.headerPosition, identity.logoHeight, menuOpen, navigation, isScrolled, roots.length]);

  useLayoutEffect(() => {
    const element = tickerWrapRef.current;
    const frame = headerRef.current?.closest('.app-frame, .customization-preview-storefront') as HTMLElement | null;
    if (!element || !topTicker) {
      setTickerHeight(0);
      frame?.style.setProperty('--site-ticker-height', '0px');
      return;
    }
    const frameWindow = element.ownerDocument.defaultView ?? window;
    let animationFrame = 0;
    const updateTickerHeight = () => {
      const measured = Math.round(element.getBoundingClientRect().height);
      setTickerHeight((previous) => previous === measured ? previous : measured);
      const activeFrame = element.closest('.app-frame, .customization-preview-storefront') as HTMLElement | null;
      const value = `${measured}px`;
      if (activeFrame && activeFrame.style.getPropertyValue('--site-ticker-height') !== value) activeFrame.style.setProperty('--site-ticker-height', value);
    };
    updateTickerHeight();
    const observer = typeof frameWindow.ResizeObserver === 'undefined' ? null : new frameWindow.ResizeObserver(() => {
      frameWindow.cancelAnimationFrame(animationFrame);
      animationFrame = frameWindow.requestAnimationFrame(updateTickerHeight);
    });
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      frameWindow.cancelAnimationFrame(animationFrame);
    };
  }, [topTicker?.id, topTicker?.body]);

  useEffect(() => {
    const headerDocument = headerRef.current?.ownerDocument ?? document;
    let link = headerDocument.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = headerDocument.createElement('link');
      link.rel = 'icon';
      headerDocument.head.appendChild(link);
    }
    if (identity.iconPath) link.href = identity.iconPath;
    else link.removeAttribute('href');
  }, [identity.iconPath]);

  useEffect(() => {
    setMenuOpen(false);
    setMegaOpen(false);
    setAccountOpen(false);
    if (detailsRef.current) detailsRef.current.open = false;
    setQuery(new URLSearchParams(location.search).get('q') ?? '');
  }, [location.pathname, location.search]);

  useEffect(() => {
    const doc = headerRef.current?.ownerDocument ?? document;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (detailsRef.current && !detailsRef.current.contains(target)) {
        setMegaOpen(false);
        detailsRef.current.open = false;
      }
      if (accountRef.current && !accountRef.current.contains(target)) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMegaOpen(false);
        setMenuOpen(false);
        setAccountOpen(false);
        if (detailsRef.current) detailsRef.current.open = false;
      }
    };
    doc.addEventListener('mousedown', onPointerDown);
    doc.addEventListener('keydown', onKeyDown);
    return () => {
      doc.removeEventListener('mousedown', onPointerDown);
      doc.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMenuOpen(false);
    setAccountOpen(false);
    navigate(productSearchHref(query));
  }

  function closeMenus() {
    setMenuOpen(false);
    setMegaOpen(false);
    setAccountOpen(false);
    if (detailsRef.current) detailsRef.current.open = false;
  }

  const foreground = headerOverHero && !isScrolled
    ? identity.headerForeground
    : isScrolled
      ? identity.headerScrolledForeground
      : identity.headerForeground;
  const effectiveOpacity = isScrolled ? identity.headerScrolledOpacity : identity.headerOpacity;
  const effectiveBg = isScrolled ? identity.headerScrolledBackground : identity.headerBackground;
  const useBackdropBlur = identity.headerAppearance === 'glass' || (identity.headerAppearance === 'transparent' && isScrolled);

  const computedBg = identity.headerAppearance === 'transparent' && !isScrolled && headerOverHero
    ? 'transparent'
    : rgba(effectiveBg, effectiveOpacity);

  const headerStyle = {
    backgroundColor: computedBg,
    backdropFilter: useBackdropBlur ? `blur(${identity.headerBlur}px)` : undefined,
    WebkitBackdropFilter: useBackdropBlur ? `blur(${identity.headerBlur}px)` : undefined,
    zIndex: menuOpen || megaOpen || accountOpen ? Math.max(120, Number(identity.headerZIndex)) : Number(identity.headerZIndex),
    position: headerOverHero && identity.headerPosition === 'static'
      ? 'relative'
      : identity.headerPosition === 'static'
        ? undefined
        : identity.headerPosition,
    top: identity.headerPosition === 'fixed'
      ? (topTicker ? Math.max(0, tickerHeight - scrollY) : 0)
      : identity.headerPosition === 'sticky'
        ? 0
        : undefined,
    insetInline: identity.headerPosition === 'fixed' ? 0 : undefined,
    marginBottom: headerOverHero && identity.headerPosition !== 'fixed' ? -headerHeight : undefined,
  } as const;

  const childrenByParent = new Map<string, Category[]>();
  for (const cat of categories) {
    if (!cat.parentId) continue;
    const list = childrenByParent.get(cat.parentId) ?? [];
    list.push(cat);
    childrenByParent.set(cat.parentId, list);
  }
  const getChildren = (parentId: string) => childrenByParent.get(parentId) ?? [];
  const mediaSrc = (path?: string | null) => {
    if (!path) return '';
    return path.startsWith('/') || path.startsWith('http://') || path.startsWith('https://') ? path : `/${path}`;
  };

  function renderDeepCategories(nodes: Category[], visited = new Set<string>()): React.ReactNode {
    return nodes.filter(node => !visited.has(node.id)).map(node => {
      const descendants = getChildren(node.id);
      const next = new Set(visited); next.add(node.id);
      return <div className="mega-deep-branch" key={node.id}>
        <Link to={categoryBrowseHref(node.slug)} className={currentCategory === node.slug ? 'is-current' : undefined} aria-current={currentCategory === node.slug ? 'page' : undefined} onClick={closeMenus}>{node.name}</Link>
        {descendants.length > 0 && <div className="mega-deep-children">{renderDeepCategories(descendants, next)}</div>}
      </div>;
    });
  }

  function renderSubtreeLinks(parentId: string, depth = 3) {
    const subItems = getChildren(parentId);
    if (!subItems.length || depth > categories.length) return null;

  return (
      <ul className={`mega-sub-tree depth-${depth}`} role="list">
        {subItems.map((sub) => {
          const nested = getChildren(sub.id);
          return (
            <li key={sub.id}>
              <Link to={categoryBrowseHref(sub.slug)} className="mega-sub-leaf" onClick={closeMenus}>
                {sub.name}
              </Link>
              {nested.length > 0 && renderSubtreeLinks(sub.id, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  }

  const activeRoot = roots.find((cat) => cat.id === activeRootId) ?? roots[0] ?? null;
  const activeChildren = activeRoot ? getChildren(activeRoot.id) : [];

  const mobileActiveRoot = roots.find((cat) => cat.id === activeMobileRootId) ?? roots[0] ?? null;
  const mobileActiveChildren = mobileActiveRoot ? getChildren(mobileActiveRoot.id) : [];

  return (
    <>
      {topTicker && (
        <div ref={tickerWrapRef} className="site-top-ticker-slot ui-studio-storefront">
          <AnnouncementTicker
            text={topTicker.body ?? ''}
            speedSeconds={topTicker.speedSeconds}
            pauseOnHover={topTicker.pauseOnHover}
            sectionClass="custom-home-block custom-home-block-full"
            topPinned
          />
        </div>
      )}
      {identity.headerPosition === 'fixed' && !headerOverHero && (
        <div className="site-header-spacer" style={{ height: headerHeight }} aria-hidden="true" />
      )}
      <header
        ref={headerRef}
        className={`site-header ui-studio-storefront brand-header-${foreground}${identity.headerPosition === 'sticky' ? ' is-sticky' : identity.headerPosition === 'fixed' ? ' is-fixed' : ''}${headerOverHero && !isScrolled ? ' is-over-hero' : ''}${identity.headerAppearance === 'transparent' && !isScrolled && headerOverHero ? ' is-transparent-over-hero' : ''}${identity.headerAppearance === 'glass' ? ' is-glass' : ''}${isScrolled ? ' is-scrolled' : ''}`}
        style={headerStyle}
      >
        <div className="site-container header-main">
          <Link to="/" className="brand-lockup" aria-label={`${identity.businessName} — الصفحة الرئيسية`} onClick={closeMenus}>
            {identity.logoPath ? (
              <img className="brand-logo" style={{ height: identity.logoHeight }} src={identity.logoPath} alt="" />
            ) : (
              <span className="brand-mark" aria-hidden="true">
                <svg viewBox="0 0 24 24" focusable="false">
                  <path d="M4 18V7.5L12 13l8-5.5V18" />
                </svg>
              </span>
            )}
            <span className="brand-name">{identity.businessName}</span>
          </Link>

          {/* Compact Single-Row Navigation */}
          <nav id="primary-navigation" className="site-navigation-inline" aria-label="التنقل الرئيسي"><ContactLink onOpen={closeMenus} />
            <Link to="/" className={location.pathname === '/' ? 'is-current' : undefined} aria-current={location.pathname === '/' ? 'page' : undefined} onClick={closeMenus}>الرئيسية</Link>
            {navigation.showProducts && (
              <Link to="/products" className={location.pathname.startsWith('/products') ? 'is-current' : undefined} aria-current={location.pathname.startsWith('/products') ? 'page' : undefined} onClick={closeMenus}>المنتجات</Link>
            )}
            {navigation.showStores && (
              <Link to="/stores" className={location.pathname.startsWith('/stores') ? 'is-current' : undefined} aria-current={location.pathname.startsWith('/stores') ? 'page' : undefined} onClick={closeMenus}>المتاجر</Link>
            )}
            {navigation.showCategories && roots.length > 0 && (
              <details
                ref={detailsRef}
                open={megaOpen}
                className={`category-menu${navigation.megaMenu ? ' has-mega-menu' : ''}`}
                onToggle={(event) => {
                  const isOpen = event.currentTarget.open;
                  setMegaOpen(isOpen);
                  if (isOpen && !activeRootId && roots[0]) {
                    setActiveRootId(roots[0].id);
                  }
                }}
              >
                <summary>التصنيفات</summary>
                {navigation.megaMenu ? (
                  <div className="category-popover is-mega-menu" role="region" aria-label="قائمة التصنيفات البصرية">
                    {/* Desktop Multi-Level Visual Mega Menu */}
                    <div className="mega-menu-zones">
                      <ul className="mega-zone-roots" role="list" aria-label="التصنيفات الرئيسية">
                        {roots.map((root) => {
                          const isSelected = activeRoot?.id === root.id;
                          return (
                            <li key={root.id}>
                              <button
                                type="button"
                                className={`mega-root-btn${isSelected ? ' is-active' : ''}`}
                                onMouseEnter={() => setActiveRootId(root.id)}
                                onFocus={() => setActiveRootId(root.id)}
                                onClick={() => setActiveRootId(root.id)}
                              >
                                <span className="mega-root-icon" aria-hidden="true">
                                  {root.icon || root.name.slice(0, 1)}
                                </span>
                                <span className="mega-root-name">{root.name}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>

                      <div className="mega-zone-subgrid-area">
                        {activeRoot && (
                          <>
                            <div className="mega-subgrid-header">
                              <strong>{activeRoot.name}</strong>
                              <Link to={categoryBrowseHref(activeRoot.slug)} onClick={closeMenus}>
                                عرض كل المنتجات <span aria-hidden="true">←</span>
                              </Link>
                            </div>

                            {activeChildren.length > 0 ? (
                              <div className="mega-sub-grid">
                                {activeChildren.map((child) => {
                                  const grandchildren = getChildren(child.id);
                                  return (
                                    <div key={child.id} className={`mega-sub-group${grandchildren.length > 0 ? ' has-children' : ''}`}>
                                      <Link
                                        to={categoryBrowseHref(child.slug)}
                                        className="mega-sub-card"
                                        onClick={closeMenus}
                                      >
                                        <div className="mega-sub-thumb">
                                          {child.imagePath ? (
                                            <img src={mediaSrc(child.imagePath)} alt={child.name} loading="lazy" />
                                          ) : (
                                            <span aria-hidden="true">{child.icon || child.name.slice(0, 1)}</span>
                                          )}
                                        </div>
                                        <span className="mega-sub-title">{child.name}</span>
                                      </Link>
                                      {grandchildren.length > 0 && renderSubtreeLinks(child.id, 3)}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="mega-subgrid-empty">
                                <p>تصفّح تشكيلة منتجات {activeRoot.name} مباشرة.</p>
                                <Link className="button button-outline button-compact" to={categoryBrowseHref(activeRoot.slug)} onClick={closeMenus}>
                                  تصفح القسم <span aria-hidden="true">←</span>
                                </Link>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Mobile / Tablet 2-Zone Visual Explorer (Full Tree Hierarchy) */}
                    <div className="mega-mobile-explorer">
                      <div className="mega-mobile-roots-col">
                        {roots.map((root) => (
                          <button
                            key={root.id}
                            type="button"
                            className={`mega-mobile-root-tab${mobileActiveRoot?.id === root.id ? ' is-active' : ''}`}
                            onClick={() => setActiveMobileRootId(root.id)}
                          >
                            <span>{root.name}</span>
                          </button>
                        ))}
                      </div>
                      <div className="mega-mobile-subgrid-col">
                        {mobileActiveRoot && (
                          <>
                            <div className="mega-mobile-subhead">
                              <Link to={categoryBrowseHref(mobileActiveRoot.slug)} className={currentCategory === mobileActiveRoot.slug ? 'is-current' : undefined} aria-current={currentCategory === mobileActiveRoot.slug ? 'page' : undefined} onClick={closeMenus}>
                                <strong>{mobileActiveRoot.name}</strong>
                                <span aria-hidden="true">←</span>
                              </Link>
                            </div>
                            {mobileActiveChildren.length > 0 ? (
                              <div className="mega-mobile-sub-grid">
                                {mobileActiveChildren.map((child) => {
                                  const grandchildren = getChildren(child.id);
                                  return (
                                    <div key={child.id} className="mega-mobile-sub-group">
                                      <Link to={categoryBrowseHref(child.slug)} className={`mega-mobile-sub-card${currentCategory === child.slug ? ' is-current' : ''}`} aria-current={currentCategory === child.slug ? 'page' : undefined} onClick={closeMenus}>
                                        <div className="mega-sub-thumb">
                                          {child.imagePath ? (
                                            <img src={mediaSrc(child.imagePath)} alt={child.name} loading="lazy" />
                                          ) : (
                                            <span aria-hidden="true">{child.icon || child.name.slice(0, 1)}</span>
                                          )}
                                        </div>
                                        <span className="mega-mobile-sub-title">{child.name}</span>
                                      </Link>
                                      {grandchildren.length > 0 && (
                                        <div className="mega-mobile-sub-children">
                                          {renderDeepCategories(grandchildren)}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="mega-subgrid-empty">
                                <Link to={categoryBrowseHref(mobileActiveRoot.slug)} className={currentCategory === mobileActiveRoot.slug ? 'is-current' : undefined} aria-current={currentCategory === mobileActiveRoot.slug ? 'page' : undefined} onClick={closeMenus}>
                                  تصفح {mobileActiveRoot.name}
                                </Link>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    <div className="mega-menu-footer">
                      <span>استكشف الآلاف من المنتجات المحلية الموثوقة</span>
                      <Link to="/products" onClick={closeMenus}>كل المنتجات <span aria-hidden="true">←</span></Link>
                    </div>
                  </div>
                ) : (
                  <div className="category-popover is-simple">
                    <div className="category-popover-grid">
                      {roots.map((category) => (
                        <Link key={category.id} className="mega-menu-heading" to={categoryBrowseHref(category.slug)} onClick={closeMenus}>
                          <span className="mega-menu-title">{category.name}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </details>
            )}
            {!authLoading && !user && <Link to="/register" onClick={closeMenus}>حساب عميل</Link>}
          </nav>

          {/* Isolated Glass Circular Expandable Search Lens */}
          <form className={`glass-search-form${searchExpanded ? ' is-expanded' : ''}`} role="search" onSubmit={search}>
            <button
              type="button"
              className="glass-search-toggle"
              aria-label="بحث في السوق"
              onClick={() => setSearchExpanded((prev) => !prev)}
            >
              <svg viewBox="0 0 24 24" focusable="false"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>
            </button>
            <label className="sr-only" htmlFor="site-search">ابحث عن منتج أو متجر</label>
            <input
              id="site-search"
              className="glass-search-input"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ابحث عن منتج أو متجر…"
              onBlur={() => { if (!query) setSearchExpanded(false); }}
            />
            {searchExpanded && (
              <button type="submit" className="glass-search-submit" aria-label="تنفيذ البحث">
                <span>بحث</span>
              </button>
            )}
          </form>

          <div className={`header-actions${user?.role === 'admin' ? ' is-admin' : ''}`}>
            <SocialLinksBar placement="header" compact className="header-social-strip" />
            {authLoading ? (
              <span className="header-auth-placeholder" aria-label="جارٍ التحقق من الحساب" />
            ) : (
              <>
                {user?.role === 'admin' && (
                  <Link className="account-link admin-shortcut" to="/admin" onClick={closeMenus}>
                    لوحة الإدارة
                  </Link>
                )}
                <div className="account-dropdown-wrap" ref={accountRef}>
                  <button
                    type="button"
                    className={`header-account-trigger${accountOpen ? ' is-open' : ''}`}
                    aria-expanded={accountOpen}
                    aria-haspopup="menu"
                    aria-label={user ? `قائمة حساب ${user.displayName}` : 'قائمة الحساب والدخول'}
                    onClick={() => setAccountOpen((open) => !open)}
                  >
                    <svg className="header-account-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                      <circle cx="12" cy="8.2" r="3.7" />
                      <path d="M4.8 19.5c1.5-3.2 4.1-4.8 7.2-4.8s5.7 1.6 7.2 4.8" />
                    </svg>
                    <span className="header-account-label">
                      {user ? (user.role === 'admin' ? 'المدير' : 'حسابي') : 'الحساب'}
                    </span>
                    <svg className="header-account-caret" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                      <path d="M4 6l4 4 4-4" />
                    </svg>
                  </button>

                  {accountOpen && (
                    <div className="account-dropdown-menu" role="menu" aria-label="خيارات الحساب والإدارة">
                      {user ? (
                        <>
                          <div className="account-dropdown-user">
                            <strong>{user.displayName}</strong>
                            <small>{user.email}</small>
                          </div>
                          {user.role === 'admin' && (
                            <>
                              <Link role="menuitem" className="account-dropdown-item is-accent" to="/admin" onClick={closeMenus}>
                                <span>لوحة الإدارة</span>
                                <small>إدارة المنتجات والكتالوج</small>
                              </Link>
                              <Link role="menuitem" className="account-dropdown-item is-accent" to="/admin/customization" onClick={closeMenus}>
                                <span>تخصيص الواجهة</span>
                                <small>الهيرو، الألوان، والقائمة</small>
                              </Link>
                            </>
                          )}
                          <Link role="menuitem" className="account-dropdown-item is-accent" to={user.role === 'admin' ? '/admin/messages' : '/messages'} onClick={closeMenus}>
                            <span>صندوق المراسلات</span>
                            <small>المحادثات والإشعارات الداخلية</small>
                          </Link>
                          <Link role="menuitem" className="account-dropdown-item" to="/favorites" onClick={closeMenus}>
                            <span>المفضلة</span>
                          </Link>
                          <Link role="menuitem" className="account-dropdown-item" to="/account" onClick={closeMenus}>
                            <span>حسابي</span>
                          </Link>
                          {user.role !== 'vendor' && user.role !== 'admin' && (
                            <Link role="menuitem" className="account-dropdown-item" to="/register/vendor" onClick={closeMenus}>
                              <span>التسجيل كتاجر</span>
                            </Link>
                          )}
                          <button role="menuitem" type="button" className="account-dropdown-item is-danger" onClick={() => void api<void>('POST', '/api/auth/logout').then(() => { onLogout(); closeMenus(); navigate('/'); }).catch(() => {})}>
                            <span>تسجيل الخروج</span>
                          </button>
                        </>
                      ) : (
                        <>
                          <Link role="menuitem" className="account-dropdown-item" to="/favorites" onClick={closeMenus}>
                            <span>المفضلة</span>
                          </Link>
                          <Link role="menuitem" className="account-dropdown-item" to="/login" onClick={closeMenus}>
                            <span>تسجيل الدخول</span>
                            <small>حساب العميل أو البائع</small>
                          </Link>
                          <Link role="menuitem" className="account-dropdown-item" to="/register" onClick={closeMenus}>
                            <span>إنشاء حساب عميل</span>
                          </Link>
                          <Link role="menuitem" className="account-dropdown-item is-accent" to="/login?next=%2Fadmin" onClick={closeMenus}>
                            <span>دخول الإدارة وتخصيص الواجهة</span>
                            <small>للمشرفين والمدير العام</small>
                          </Link>
                          <Link role="menuitem" className="account-dropdown-item" to="/register/vendor" onClick={closeMenus}>
                            <span>التسجيل كتاجر</span>
                          </Link>
                        </>
                      )}
                    </div>
                  )}
                </div>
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

        {menuOpen && (
          <div className="mobile-dropdown-drawer">
            <div className="site-container">
              <nav className="mobile-drawer-nav" aria-label="التنقل عبر الجوال"><ContactLink className="mobile-drawer-link" onOpen={closeMenus} />
                <form className="mobile-drawer-search" role="search" onSubmit={search}>
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="ابحث عن منتج أو متجر…"
                    aria-label="ابحث عن منتج أو متجر"
                  />
                  <button type="submit" className="button button-compact">بحث</button>
                </form>
                <Link
                  to="/"
                  className={`mobile-drawer-link${location.pathname === '/' ? ' is-current' : ''}`}
                  aria-current={location.pathname === '/' ? 'page' : undefined}
                  onClick={closeMenus}
                >
                  <MobileDrawerIcon kind="home" />
                  <span className="mobile-drawer-link-text">الرئيسية</span>
                </Link>
                {navigation.showProducts && (
                  <Link
                    to="/products"
                    className={`mobile-drawer-link${location.pathname.startsWith('/products') && !new URLSearchParams(location.search).has('category') ? ' is-current' : ''}`}
                    aria-current={location.pathname.startsWith('/products') && !new URLSearchParams(location.search).has('category') ? 'page' : undefined}
                    onClick={closeMenus}
                  >
                    <MobileDrawerIcon kind="products" />
                    <span className="mobile-drawer-link-text">المنتجات</span>
                  </Link>
                )}
                {navigation.showStores && (
                  <Link
                    to="/stores"
                    className={`mobile-drawer-link${location.pathname.startsWith('/stores') ? ' is-current' : ''}`}
                    aria-current={location.pathname.startsWith('/stores') ? 'page' : undefined}
                    onClick={closeMenus}
                  >
                    <MobileDrawerIcon kind="stores" />
                    <span className="mobile-drawer-link-text">المتاجر</span>
                  </Link>
                )}
                {navigation.showCategories && roots.length > 0 && (
                  <div className="mobile-drawer-categories">
                    <div className={`mobile-drawer-cat-heading${location.pathname.startsWith('/products') && new URLSearchParams(location.search).has('category') ? ' is-current' : ''}`}>
                      <MobileDrawerIcon kind="categories" />
                      <strong>التصنيفات</strong>
                    </div>
                    <div className="mega-mobile-explorer is-inline">
                      <div className="mega-mobile-roots-col">
                        {roots.map((root) => (
                          <button
                            key={root.id}
                            type="button"
                            className={`mega-mobile-root-tab${mobileActiveRoot?.id === root.id ? ' is-active' : ''}`}
                            onClick={() => setActiveMobileRootId(root.id)}
                          >
                            <span>{root.name}</span>
                          </button>
                        ))}
                      </div>
                      <div className="mega-mobile-subgrid-col">
                        {mobileActiveRoot && (
                          <>
                            <div className="mega-mobile-subhead">
                              <Link to={categoryBrowseHref(mobileActiveRoot.slug)} className={currentCategory === mobileActiveRoot.slug ? 'is-current' : undefined} aria-current={currentCategory === mobileActiveRoot.slug ? 'page' : undefined} onClick={closeMenus}>
                                <strong>الكل في {mobileActiveRoot.name}</strong>
                                <span aria-hidden="true">←</span>
                              </Link>
                            </div>
                            <div className="mega-mobile-sub-grid">
                              {mobileActiveChildren.map((child) => {
                                const grandchildren = getChildren(child.id);
                                return (
                                  <div key={child.id} className="mega-mobile-sub-group">
                                    <Link to={categoryBrowseHref(child.slug)} className={`mega-mobile-sub-card${currentCategory === child.slug ? ' is-current' : ''}`} aria-current={currentCategory === child.slug ? 'page' : undefined} onClick={closeMenus}>
                                      <div className="mega-sub-thumb">
                                        {child.imagePath ? (
                                          <img src={mediaSrc(child.imagePath)} alt={child.name} loading="lazy" />
                                        ) : (
                                          <span aria-hidden="true">{child.icon || child.name.slice(0, 1)}</span>
                                        )}
                                      </div>
                                      <span className="mega-mobile-sub-title">{child.name}</span>
                                    </Link>
                                    {grandchildren.length > 0 && (
                                      <div className="mega-mobile-sub-children">
                                        {renderDeepCategories(grandchildren)}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                {!user && (
                  <Link
                    to="/login"
                    className={`mobile-drawer-link${location.pathname === '/login' ? ' is-current' : ''}`}
                    aria-current={location.pathname === '/login' ? 'page' : undefined}
                    onClick={closeMenus}
                  >
                    <MobileDrawerIcon kind="login" />
                    <span className="mobile-drawer-link-text">تسجيل الدخول</span>
                  </Link>
                )}
                {user?.role !== 'vendor' && (
                  <Link
                    to="/register/vendor"
                    className={`mobile-drawer-link${location.pathname === '/register/vendor' ? ' is-current' : ''}`}
                    aria-current={location.pathname === '/register/vendor' ? 'page' : undefined}
                    onClick={closeMenus}
                  >
                    <MobileDrawerIcon kind="vendor" />
                    <span className="mobile-drawer-link-text">افتح متجرك</span>
                  </Link>
                )}
              </nav>
            </div>
          </div>
        )}
      </header>
    </>
  );
}
