import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';

// The site's route viewport is the document, including on mobile. Drawers,
// carousels and message streams manage their own scroll independently.
function scrollPage(top: number) {
  document.scrollingElement?.scrollTo({ top, behavior: 'instant' });
}

function anchorTarget(hash: string) {
  try { return document.getElementById(decodeURIComponent(hash.slice(1))); }
  catch { return null; }
}

export default function RouteScroll() {
  const location = useLocation();
  const action = useNavigationType();
  const previous = useRef<typeof location | null>(null);
  const positions = useRef(new Map<string, number>());
  const waiting = useRef(false);

  useLayoutEffect(() => {
    const historyMode = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    function remember() {
      const key = previous.current?.key;
      if (key === undefined || waiting.current) return;
      const entries = positions.current;
      entries.delete(key);
      entries.set(key, document.scrollingElement?.scrollTop ?? 0);
      if (entries.size > 150) entries.delete(entries.keys().next().value!);
    }
    function onLink(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('.app-frame a[href]') : null;
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const target = new URL(link.href, window.location.href);
      if (target.origin !== window.location.origin) return;
      if (!target.hash && target.pathname === window.location.pathname &&
          (target.search === window.location.search || (!target.search && link.closest('header, footer, nav')))) {
        scrollPage(0);
      }
      remember();
    }
    document.addEventListener('click', onLink, true);
    window.addEventListener('scroll', remember, { passive: true });
    window.addEventListener('popstate', remember);
    return () => {
      document.removeEventListener('click', onLink, true);
      window.removeEventListener('scroll', remember);
      window.removeEventListener('popstate', remember);
      window.history.scrollRestoration = historyMode;
    };
  }, []);

  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = location;
    const catalogKey = location.state?.restoreCatalogKey;
    const returnKey = (last?.pathname.startsWith('/products/') && location.pathname === '/products' && typeof catalogKey === 'string') ? catalogKey : null;
    const saved = action === 'POP' ? positions.current.get(location.key) : returnKey ? positions.current.get(returnKey) : undefined;
    const changedPage = Boolean(last && last.pathname !== location.pathname);
    const returning = changedPage && saved !== undefined;
    const hash = !last || last === location || changedPage || location.hash !== last.hash ? location.hash : '';
    if (!returning && !hash) {
      if (changedPage) scrollPage(0);
      return;
    }

    // Rendered catalog results determine the scrollable height. Wait for them
    // before restoring, then scroll once, including on slow responses.
    function restore(): boolean {
      if (returning) {
        if (location.pathname === '/products' && !document.querySelector('[data-catalog-scroll-ready]')) return false;
        scrollPage(saved!);
        return true;
      }
      const target = anchorTarget(hash);
      if (!target) return false;
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
      return true;
    }
    if (restore()) return;
    waiting.current = true;
    const observer = new MutationObserver(() => { if (restore()) finish(); });
    const timeout = window.setTimeout(finish, 8000);
    function finish() {
      observer.disconnect();
      window.clearTimeout(timeout);
      window.removeEventListener('wheel', finish);
      window.removeEventListener('touchstart', finish);
      waiting.current = false;
    }
    observer.observe(document.getElementById('main-content')?.parentElement ?? document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-catalog-scroll-ready'] });
    window.addEventListener('wheel', finish, { passive: true });
    window.addEventListener('touchstart', finish, { passive: true });
    return finish;
  }, [location, action]);

  return null;
}
