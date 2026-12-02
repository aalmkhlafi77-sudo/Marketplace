import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

export function allowVendorNavigation() {
  return window.dispatchEvent(new Event('marketplace:vendor-navigation', { cancelable: true }));
}
export function useVendorUnsaved(dirty: boolean, busy: boolean) {
  const routeLocation = useLocation();
  const state = useRef({ dirty, busy });
  state.current = { dirty, busy };
  useEffect(() => {
    const currentIndex = window.history.state?.idx as number | undefined;
    let restoring = false;
    function confirmLeave() {
      if (state.current.busy) { window.alert('جارٍ حفظ التغييرات. انتظر اكتمال العملية.'); return false; }
      return !state.current.dirty || window.confirm('لديك تغييرات غير محفوظة. هل تريد مغادرة الصفحة؟');
    }
    function beforeUnload(event: BeforeUnloadEvent) { if (state.current.dirty || state.current.busy) { event.preventDefault(); event.returnValue = ''; } }
    function click(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      const url = new URL(link.href, location.href);
      if (url.pathname + url.search === location.pathname + location.search) return;
      if (!confirmLeave()) { event.preventDefault(); event.stopImmediatePropagation(); }
    }
    function navigation(event: Event) { if (!confirmLeave()) event.preventDefault(); }
    function pop(event: PopStateEvent) {
      if (restoring) { restoring = false; return; }
      if (confirmLeave()) return;
      event.stopImmediatePropagation();
      const nextIndex = event.state?.idx as number | undefined;
      if (currentIndex !== undefined && nextIndex !== undefined && currentIndex !== nextIndex) { restoring = true; history.go(currentIndex - nextIndex); }
    }
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('popstate', pop, true);
    window.addEventListener('marketplace:vendor-navigation', navigation);
    document.addEventListener('click', click, true);
    return () => { window.removeEventListener('beforeunload', beforeUnload); window.removeEventListener('popstate', pop, true); window.removeEventListener('marketplace:vendor-navigation', navigation); document.removeEventListener('click', click, true); };
  }, [routeLocation.key]);
  return state;
}
