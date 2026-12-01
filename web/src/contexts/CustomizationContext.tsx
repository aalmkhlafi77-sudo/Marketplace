import { createContext, useCallback, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { api } from '../api';

export const DEFAULT_WHATSAPP_TEMPLATE = 'مرحباً، أستفسر عن {{productTitle}} في متجر {{storeName}}. {{variant}} {{note}} {{productUrl}}';
export type HeaderForeground = 'light' | 'dark';
export interface HeroMediaItem { type: 'image' | 'video'; path: string; alt: string; poster?: string | null }
export interface CustomizationSection {
  id: string;
  enabled: boolean;
  title: string;
  width: 'full' | 'wide' | 'boxed' | 'custom';
  customWidth: number;
  type: 'hero' | 'promo-banner' | 'category-grid' | 'category-carousel' | 'product-carousel' | 'partner-carousel' | 'banner-carousel' | 'announcement-ticker' | 'text';
  body?: string;
  image?: string | null;
  actionLabel?: string;
  actionPath?: string | null;
  categoryIds?: string[];
  categoryId?: string | null;
  limit?: number;
  startsAt?: string | null;
  endsAt?: string | null;
  mediaItems?: HeroMediaItem[];
  fullScreen?: boolean;
  heroMode?: 'split' | 'background' | 'carousel';
  heightDesktop?: number;
  heightTablet?: number;
  heightMobile?: number;
  focalX?: number;
  focalY?: number;
  overlayOpacity?: number;
  textTone?: 'light' | 'dark';
  titleSize?: number;
  contentAlign?: 'start' | 'center' | 'end';
  cornerRadius?: '0px' | '8px' | '16px' | '24px';
  gradient?: boolean;
  intervalSeconds?: number;
  speedSeconds?: '8' | '12' | '16' | '20' | '30' | '45';
  pauseOnHover?: boolean;
  itemsPerView?: string;
  gap?: string;
  autoplay?: boolean;
  slides?: Array<{ id: string; enabled: boolean; image: string | null; title: string; body: string; actionLabel: string; actionPath: string | null }>;
}
export interface CustomizationDocument {
  schemaVersion: 1;
  tokens: { brand: string; brandDark: string; accent: string; surface: string; surfaceSoft: string; ink: string; muted: string; radius: string; spacing: string; contentWidth: string; font: string };
  brandIdentity: { businessName: string; logoPath: string | null; iconPath: string | null; headerBackground: string; headerScrolledBackground: string; headerOpacity: number; headerScrolledOpacity: number; headerForeground: HeaderForeground; headerScrolledForeground: HeaderForeground; headerPosition: 'static' | 'sticky' | 'fixed'; headerAppearance: 'solid' | 'transparent' | 'glass'; headerBlur: number; logoHeight: number; headerZIndex: '10' | '20' | '30' | '50' | '100'; footerBackground: string; footerForeground: HeaderForeground };
  navigation: { showProducts: boolean; showStores: boolean; showCategories: boolean; megaMenu: boolean; rootLimit: number };
  footer: { tagline: string; links: Array<{ label: string; path: string }> };
  contact: { whatsappTemplate: string };
  sections: CustomizationSection[];
}
interface CustomizationContextValue {
  customization: CustomizationDocument | null;
  publishedRevision: number | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  cssVariables: CSSProperties;
  previewMode: boolean;
}
const Context = createContext<CustomizationContextValue | null>(null);
export const CUSTOMIZATION_PUBLISHED_EVENT = 'marketplace:customization-published';
export function notifyCustomizationPublished(): void {
  window.dispatchEvent(new Event(CUSTOMIZATION_PUBLISHED_EVENT));
  try { window.localStorage.setItem('marketplace:customization-published', String(Date.now())); } catch { /* storage may be disabled */ }
  if ('BroadcastChannel' in window) {
    const channel = new BroadcastChannel('marketplace-customization');
    channel.postMessage({ type: 'published', at: Date.now() });
    channel.close();
  }
}

function variablesFor(customization: CustomizationDocument | null): CSSProperties {
  if (!customization) return {};
  const { tokens } = customization;
  return {
    '--brand': tokens.brand,
    '--brand-dark': tokens.brandDark,
    '--brand-soft': `color-mix(in srgb, ${tokens.brand} 10%, ${tokens.surface})`,
    '--accent': tokens.accent,
    '--accent-soft': `color-mix(in srgb, ${tokens.accent} 13%, ${tokens.surface})`,
    '--surface': tokens.surface,
    '--surface-soft': tokens.surfaceSoft,
    '--ink': tokens.ink,
    '--muted': tokens.muted,
    '--radius-md': tokens.radius,
    '--space-4': tokens.spacing,
    '--content-width': tokens.contentWidth,
    '--focus': tokens.brand,
    '--ui-studio-font-family': tokens.font === 'noto-sans-arabic' ? '"Noto Sans Arabic", "IBM Plex Sans Arabic", sans-serif' : '"IBM Plex Sans Arabic", "Plus Jakarta Sans", system-ui, sans-serif',
    fontFamily: tokens.font === 'noto-sans-arabic' ? '"Noto Sans Arabic", Tahoma, sans-serif' : 'Tahoma, "Segoe UI", Arial, sans-serif',
  } as CSSProperties;
}

export function CustomizationProvider({ children, override }: { children: ReactNode; override?: CustomizationDocument }) {
  const [customization, setCustomization] = useState<CustomizationDocument | null>(override ?? null);
  const [publishedRevision, setPublishedRevision] = useState<number | null>(null);
  const [loading, setLoading] = useState(!override);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (override) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ customization: CustomizationDocument; publishedRevision?: number | null }>('GET', '/api/storefront/customization');
      setCustomization(result.customization);
      setPublishedRevision(result.publishedRevision ?? null);
    } catch {
      setCustomization(null);
      setPublishedRevision(null);
      setError('تعذر تحميل إعدادات واجهة المتجر. أعد المحاولة للتحقق من الإصدار المنشور.');
    } finally {
      setLoading(false);
    }
  }, [override]);

  useEffect(() => {
    if (override) return;
    void refresh();
    const onPublished = () => { void refresh(); };
    const onStorage = (event: StorageEvent) => { if (event.key === 'marketplace:customization-published') void refresh(); };
    window.addEventListener(CUSTOMIZATION_PUBLISHED_EVENT, onPublished);
    window.addEventListener('storage', onStorage);
    let channel: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel('marketplace-customization');
      channel.addEventListener('message', onPublished);
    }
    return () => {
      window.removeEventListener(CUSTOMIZATION_PUBLISHED_EVENT, onPublished);
      window.removeEventListener('storage', onStorage);
      channel?.removeEventListener('message', onPublished);
      channel?.close();
    };
  }, [override, refresh]);

  const value = useMemo<CustomizationContextValue>(() => {
    const active = override ?? customization;
    return {
      customization: active,
      publishedRevision: override ? null : publishedRevision,
      loading: override ? false : loading,
      error: override ? null : error,
      refresh,
      cssVariables: variablesFor(active),
      previewMode: Boolean(override),
    };
  }, [override, customization, publishedRevision, loading, error, refresh]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useCustomization(): CustomizationContextValue {
  const value = useContext(Context);
  if (!value) throw new Error('useCustomization must be used inside CustomizationProvider');
  return value;
}

export function useWhatsAppTemplate(): string {
  return useCustomization().customization?.contact.whatsappTemplate ?? DEFAULT_WHATSAPP_TEMPLATE;
}
