import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../api';
import type { User } from '../App';
import type { ProductListItem } from '../components/ProductCard';

const GUEST_STORAGE_KEY = 'marketplace:guest_wishlist_v1';

function readGuestIds(): string[] {
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 50)
      : [];
  } catch {
    return [];
  }
}

function writeGuestIds(ids: string[]): void {
  try {
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify([...new Set(ids)].slice(0, 50)));
  } catch {
    // ignore storage quota failures
  }
}

interface WishlistContextValue {
  items: ProductListItem[];
  productIds: string[];
  guestPendingIds: string[];
  count: number;
  loading: boolean;
  isGuest: boolean;
  has: (productIdOrSlug: string) => boolean;
  toggle: (productIdOrSlug: string) => Promise<boolean>;
  remove: (productIdOrSlug: string) => Promise<void>;
  syncGuestItems: () => Promise<void>;
  refresh: () => Promise<void>;
}

const WishlistContext = createContext<WishlistContextValue | null>(null);

export function WishlistProvider({
  user,
  children,
}: {
  user: User | null;
  children: ReactNode;
}) {
  const [items, setItems] = useState<ProductListItem[]>([]);
  const [productIds, setProductIds] = useState<string[]>(() => readGuestIds());
  const [guestPendingIds, setGuestPendingIds] = useState<string[]>(() => readGuestIds());
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!user) {
      const guestIds = readGuestIds();
      setProductIds(guestIds);
      setGuestPendingIds(guestIds);
      if (guestIds.length === 0) {
        setItems([]);
        return;
      }
      setLoading(true);
      try {
        const query = new URLSearchParams(guestIds.map(id => ['id', id]));
        const res = await api<{ items: ProductListItem[] }>('GET', `/api/wishlist/guest-items?${query}`);
        setItems(res.items);
      } catch {
        setItems([]);
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const res = await api<{ items: ProductListItem[]; productIds: string[] }>('GET', '/api/wishlist');
      setItems(res.items);
      setProductIds(res.productIds);
      const savedSet = new Set(res.productIds);
      const guestIds = readGuestIds().filter((id) => !savedSet.has(id));
      setGuestPendingIds(guestIds);
    } catch {
      setItems([]);
      setProductIds([]);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const has = useCallback(
    (productIdOrSlug: string) => {
      if (!productIdOrSlug) return false;
      if (productIds.includes(productIdOrSlug)) return true;
      return items.some((it) => it.id === productIdOrSlug || it.slug === productIdOrSlug);
    },
    [items, productIds],
  );

  const toggle = useCallback(
    async (productIdOrSlug: string): Promise<boolean> => {
      if (!productIdOrSlug) return false;
      if (!user) {
        const current = readGuestIds();
        const exists = current.includes(productIdOrSlug);
        const next = exists
          ? current.filter((x) => x !== productIdOrSlug)
          : [...current, productIdOrSlug];
        writeGuestIds(next);
        setProductIds(next);
        setGuestPendingIds(next);
        if (exists) {
          setItems((prev) => prev.filter((it) => it.id !== productIdOrSlug && it.slug !== productIdOrSlug));
        } else {
          void refresh();
        }
        return !exists;
      }

      const currentlySaved = has(productIdOrSlug);
      if (currentlySaved) {
        setProductIds((prev) => prev.filter((x) => x !== productIdOrSlug));
        setItems((prev) => prev.filter((it) => it.id !== productIdOrSlug && it.slug !== productIdOrSlug));
        await api('DELETE', `/api/wishlist/${encodeURIComponent(productIdOrSlug)}`);
        await refresh();
        return false;
      } else {
        setProductIds((prev) => [...new Set([...prev, productIdOrSlug])]);
        await api('POST', `/api/wishlist/${encodeURIComponent(productIdOrSlug)}`, {});
        await refresh();
        return true;
      }
    },
    [has, refresh, user],
  );

  const remove = useCallback(
    async (productIdOrSlug: string) => {
      if (!user) {
        const next = readGuestIds().filter((x) => x !== productIdOrSlug);
        writeGuestIds(next);
        setProductIds(next);
        setGuestPendingIds(next);
        setItems((prev) => prev.filter((it) => it.id !== productIdOrSlug && it.slug !== productIdOrSlug));
        return;
      }
      await api('DELETE', `/api/wishlist/${encodeURIComponent(productIdOrSlug)}`);
      await refresh();
    },
    [refresh, user],
  );

  const syncGuestItems = useCallback(async () => {
    if (!user) return;
    const guestIds = readGuestIds();
    if (guestIds.length === 0) return;
    const res = await api<{ items: ProductListItem[]; productIds: string[] }>('POST', '/api/wishlist/sync', {
      productIds: guestIds,
    });
    writeGuestIds([]);
    setGuestPendingIds([]);
    setItems(res.items);
    setProductIds(res.productIds);
  }, [user]);

  const value = useMemo<WishlistContextValue>(
    () => ({
      items,
      productIds,
      guestPendingIds,
      count: user ? productIds.length : items.length,
      loading,
      isGuest: !user,
      has,
      toggle,
      remove,
      syncGuestItems,
      refresh,
    }),
    [items, productIds, guestPendingIds, loading, user, has, toggle, remove, syncGuestItems, refresh],
  );

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist(): WishlistContextValue {
  const ctx = useContext(WishlistContext);
  if (!ctx) {
    return {
      items: [],
      productIds: [],
      guestPendingIds: [],
      count: 0,
      loading: false,
      isGuest: true,
      has: () => false,
      toggle: async () => false,
      remove: async () => {},
      syncGuestItems: async () => {},
      refresh: async () => {},
    };
  }
  return ctx;
}
