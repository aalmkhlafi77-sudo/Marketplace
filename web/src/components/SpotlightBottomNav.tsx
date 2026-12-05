import { useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useVendorAccess } from '../lib/use-vendor-access';
import type { User } from '../App';
import { DEFAULT_BOTTOM_NAV_CONFIG, useCustomization } from '../contexts/CustomizationContext';
import { formatNumber } from '../lib/catalog';

interface NavTabItem {
  key: 'home' | 'products' | 'favorites' | 'vendor' | 'account';
  label: string;
  to: string;
  badge?: number;
}

function rgba(hex: string, opacityPercent: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return 'rgba(15, 36, 29, 0.92)';
  const value = match[1]!;
  return `rgba(${Number.parseInt(value.slice(0, 2), 16)}, ${Number.parseInt(value.slice(2, 4), 16)}, ${Number.parseInt(value.slice(4, 6), 16)}, ${Math.max(0, Math.min(100, opacityPercent)) / 100})`;
}

function hexBrightness(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return 30;
  const v = match[1]!;
  const r = Number.parseInt(v.slice(0, 2), 16);
  const g = Number.parseInt(v.slice(2, 4), 16);
  const b = Number.parseInt(v.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000;
}

function TabIcon({ kind }: { kind: NavTabItem['key'] }) {
  if (kind === 'home') {
    return (
      <svg className="spotlight-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z" />
      </svg>
    );
  }
  if (kind === 'products') {
    return (
      <svg className="spotlight-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M3.5 9.5L5.2 4h13.6l1.7 5.5A3 3 0 0 1 17.5 13a3 3 0 0 1-2.8-2 3 3 0 0 1-5.4 0 3 3 0 0 1-5.8-1.5Z" />
        <path d="M5 13v7h14v-7" />
      </svg>
    );
  }
  if (kind === 'favorites') {
    return (
      <svg className="spotlight-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M20.8 5.6a5.2 5.2 0 0 0-7.5 0L12 7l-1.3-1.4a5.2 5.2 0 0 0-7.5 7.2L12 21.3l8.8-8.5a5.2 5.2 0 0 0 0-7.2z" />
      </svg>
    );
  }
  if (kind === 'vendor') {
    return (
      <svg className="spotlight-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4 10h16M5 10v10h14V10M3 10l2-6h14l2 6M12 13v5m-2.5-2.5h5" />
      </svg>
    );
  }
  return (
    <svg className="spotlight-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="8.2" r="3.6" />
      <path d="M4.8 19.6c1.5-3.2 4.1-4.8 7.2-4.8s5.7 1.6 7.2 4.8" />
    </svg>
  );
}

export default function SpotlightBottomNav({
  user,
  wishlistCount = 0,
}: {
  user: User | null;
  wishlistCount?: number;
  unreadCount?: number;
}) {
  const { pathname } = useLocation();
  const { approved, options } = useVendorAccess(user);
  const navigate = useNavigate();
  const { customization } = useCustomization();
  const navRef = useRef<HTMLElement>(null);
  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);
  const [beamX, setBeamX] = useState<number | null>(null);

  const config = customization?.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG;

  const tabs: NavTabItem[] = useMemo(
    () => [
      { key: 'home', label: 'الرئيسية', to: '/' },
      { key: 'products', label: 'المنتجات', to: '/products' },
      { key: 'favorites', label: 'المفضلة', to: '/favorites', badge: wishlistCount > 0 ? wishlistCount : undefined },
      { key: 'vendor', label: user?.role === 'vendor' ? (approved ? 'لوحة البائع' : options?.storeStatus === 'pending_review' ? 'الطلب قيد المراجعة' : 'حالة طلب البائع') : 'التسجيل كبائع', to: user?.role === 'vendor' ? '/seller' : '/register/vendor' },
      {
        key: 'account',
        label: 'حسابي',
        to: user?.role === 'admin' ? '/admin' : user ? '/account' : '/login',
      },
    ],
    [user, approved, options?.storeStatus, wishlistCount],
  );

  const activeIndex = useMemo(() => {
    if (pathname === '/') return 0;
    if (pathname.startsWith('/products')) return 1;
    if (pathname.startsWith('/favorites') || pathname.startsWith('/wishlist')) return 2;
    if (pathname.startsWith('/seller') || pathname === '/register/vendor') return 3;
    if (
      pathname.startsWith('/account') ||
      pathname.startsWith('/login') ||
      pathname.startsWith('/register')
    ) {
      return 4;
    }
    return -1;
  }, [pathname]);

  const recalcSpot = useCallback(
    () => {
      const nav = navRef.current;
      const item = itemRefs.current[activeIndex];
      if (!nav || !item) { setBeamX(null); return; }
      const navRect = nav.getBoundingClientRect();
      const itemRect = item.getBoundingClientRect();
      if (navRect.width === 0 || itemRect.width === 0) return;
      const center = itemRect.left - navRect.left + itemRect.width / 2;
      setBeamX(center);
    },
    [activeIndex],
  );

  useLayoutEffect(() => {
    recalcSpot();
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(recalcSpot);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [recalcSpot, config.enabled]);

  if (!config.enabled || pathname.startsWith('/admin')) return null;

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const count = tabs.length;
    const focused = itemRefs.current.findIndex(item => item?.contains(event.target as Node));
    const origin = Math.max(0, focused);
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (origin - 1 + count) % count;
    else if (event.key === 'ArrowLeft') nextIndex = (origin + 1) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const targetTab = tabs[nextIndex];
    if (targetTab) {
      navigate(targetTab.to);
      const anchor = itemRefs.current[nextIndex]?.querySelector('a');
      anchor?.focus();
    }
  };

  const isLightSurface = hexBrightness(config.backgroundColor) >= 145;
  const navStyle = {
    '--spot-bg': rgba(config.backgroundColor, config.backgroundOpacity),
    '--spot-blur': `${config.blur}px`,
    '--spot-accent': config.glowColor,
    '--spot-fg': config.activeColor,
    '--spot-muted': config.textColor,
    '--spot-border': isLightSurface ? 'rgba(23, 35, 29, 0.14)' : 'rgba(255, 255, 255, 0.18)',
  } as CSSProperties;

  return (
    <div className="spotlight-nav-shell" aria-label="التنقل السريع للجوال">
      <nav
        ref={navRef}
        className="spotlight-bar"
        style={navStyle}
        aria-label="شريط التنقل السفلي"
        onKeyDown={handleKeyDown}
      >
        <div className="spotlight-light" aria-hidden="true"
          style={{ transform: `translateX(${beamX ?? 0}px)`, opacity: beamX === null ? 0 : 1 }} />

        <ul className="spotlight-list" role="list">
          {tabs.map((tab, index) => {
            const isActive = index === activeIndex;
            return (
              <li
                key={tab.key}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                className="spotlight-item"
              >
                <Link
                  to={tab.to}
                  className={`spotlight-tab${isActive ? ' on' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={tab.badge ? `${tab.label}، ${formatNumber(tab.badge)} ${tab.key === 'vendor' ? 'غير مقروءة' : 'محفوظة'}` : tab.label}
                >
                  <span className="spotlight-ic-wrap">
                    <TabIcon kind={tab.key} />
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span className="spotlight-badge" aria-label={`${formatNumber(tab.badge)} عنصر`}>
                        {tab.badge > 99 ? '99+' : formatNumber(tab.badge)}
                      </span>
                    )}
                  </span>
                  {config.showLabels !== false && <span className="spotlight-label">{tab.label}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
