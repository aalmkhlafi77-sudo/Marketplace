import { DEFAULT_PRODUCT_IMAGE_MOTION, type ProductImageMotionConfig } from '../../../src/modules/customization/product-image-motion';
import type { PlatformContactChannel } from '../../../src/modules/customization/platform-contact';
import { DEFAULT_FILTER_BUTTON, type FilterButtonConfig } from '../../../src/modules/customization/filter-button';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { api } from '../api';
import { DEFAULT_HOME_PAGE, type HomePageConfig } from '../../../src/modules/customization/home-page';

export const DEFAULT_WHATSAPP_TEMPLATE = 'مرحباً، أستفسر عن {{productTitle}} في متجر {{storeName}}. {{variant}} {{note}} {{productUrl}}';
export type HeaderForeground = 'light' | 'dark';
export interface HeroMediaItem { type: 'image' | 'video'; path: string; alt: string; poster?: string | null }

export type SocialPlatform = 'whatsapp' | 'instagram' | 'x' | 'facebook' | 'tiktok' | 'snapchat' | 'youtube' | 'linkedin' | 'email';
export type SocialPlacement = 'footer' | 'about' | 'header';

export interface SocialLinkItem {
  id: string;
  platform: SocialPlatform;
  label: string;
  url: string;
  enabled: boolean;
  sortOrder: number;
  placements: SocialPlacement[];
}

export interface BottomNavConfig {
  enabled: boolean;
  showLabels: boolean;
  backgroundColor: string;
  backgroundOpacity: number;
  textColor: string;
  activeColor: string;
  glowColor: string;
  blur: number;
}

export type AboutSectionKey = 'hero' | 'intro' | 'vision_mission' | 'goals' | 'value' | 'how_it_works' | 'social' | 'cta';

export interface AboutPageConfig {
  title: string;
  subtitle: string;
  coverImage: string | null;
  introTitle: string;
  introBody: string;
  visionTitle: string;
  visionBody: string;
  missionTitle: string;
  missionBody: string;
  goals: string[];
  buyerValueTitle: string;
  buyerValueBody: string;
  vendorValueTitle: string;
  vendorValueBody: string;
  howItWorksSteps: Array<{ title: string; body: string }>;
  primaryCtaLabel: string;
  primaryCtaPath: string | null;
  secondaryCtaLabel: string;
  secondaryCtaPath: string | null;
  showContactLinks: boolean;
  sectionOrder: AboutSectionKey[];
  hiddenSections: AboutSectionKey[];
}

export const DEFAULT_BOTTOM_NAV_CONFIG: BottomNavConfig = {
  enabled: true,
  showLabels: true,
  backgroundColor: '#0f241d',
  backgroundOpacity: 92,
  textColor: '#d7e6df',
  activeColor: '#ffffff',
  glowColor: '#4fe3c1',
  blur: 16,
};

export const DEFAULT_ABOUT_PAGE_CONFIG: AboutPageConfig = {
  title: 'من نحن',
  subtitle: 'منصة تجارة متعددة المتاجر تجمع المتاجر المحلية والحرفيين المعتمدين في مساحة واضحة للتصفح والتواصل المباشر.',
  coverImage: null,
  introTitle: 'سوق يجمع الأصالة بالوضوح',
  introBody: 'تأسست المنصة لتسهيل وصول المتسوقين إلى منتجات المتاجر المحلية المتخصصة بوضوح تام في المواصفات والأسعار وقنوات التواصل المباشرة دون وسطاء مبهمين.',
  visionTitle: 'رؤيتنا',
  visionBody: 'بناء بيئة تسوق رقمية موثوقة تبرز جودة المنتجات المحلية وتمنح كل متجر حضوراً مهنياً منظماً.',
  missionTitle: 'رسالتنا',
  missionBody: 'ربط الباحثين عن المنتجات المميزة بالمتاجر المعتمدة عبر واجهات سريعة، وفلاتر دقيقة، وقنوات تواصل مباشرة وشفافة.',
  goals: [
    'تسهيل اكتشاف المنتجات حسب المدينة والمتجر والسمات الدقيقة.',
    'تمكين المتاجر المستقلة من عرض كتالوجها بصورة احترافية ومحدّثة.',
    'توفير تجربة استخدام متسقة ومريحة على الجوال وسطح المكتب.',
  ],
  buyerValueTitle: 'للمتسوقين',
  buyerValueBody: 'تصفح متاجر متعددة، قارن الألوان والمقاسات والمواصفات بوضوح، واحفظ المفضلة، وتواصل مباشرة مع المتجر عبر القنوات المعلنة.',
  vendorValueTitle: 'للتجار والبائعين',
  vendorValueBody: 'واجهة متجر مستقلة داخل السوق، إدارة منتجات بسيطة ومتغيرة، ومتابعة تقييمات العملاء واستفساراتهم من لوحة واحدة.',
  howItWorksSteps: [
    { title: 'اكتشف المنتجات والمتاجر', body: 'استخدم البحث والفلاتر أو تصفح التصنيفات والمدن للوصول لما يناسبك.' },
    { title: 'قارن الخيارات والتقييمات', body: 'راجع الصور والمقاسات والألوان وآراء المستخدمين المنشورة قبل التواصل.' },
    { title: 'تواصل مباشرة مع البائع', body: 'ابدأ المحادثة عبر واتساب أو نظام المراسلات الداخلي لإتمام الاتفاق مع المتجر.' },
  ],
  primaryCtaLabel: 'استكشف الكتالوج',
  primaryCtaPath: '/products',
  secondaryCtaLabel: 'افتح متجرك معنا',
  secondaryCtaPath: '/register/vendor',
  showContactLinks: true,
  sectionOrder: ['hero', 'intro', 'vision_mission', 'goals', 'value', 'how_it_works', 'social', 'cta'],
  hiddenSections: [],
};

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
  circleSize?: number;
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
  contact: { whatsappTemplate: string; channels?: PlatformContactChannel[] };
  bottomNav: BottomNavConfig;
  filterButton?: FilterButtonConfig;
  productImageMotion?: ProductImageMotionConfig;
  socialLinks: SocialLinkItem[];
  aboutPage: AboutPageConfig;
  homePage?: HomePageConfig;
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

function normalizeDoc(doc: CustomizationDocument | null): CustomizationDocument | null {
  if (!doc) return null;
  return {
    ...doc,
    bottomNav: { ...DEFAULT_BOTTOM_NAV_CONFIG, ...(doc.bottomNav ?? {}) },
    filterButton: { ...DEFAULT_FILTER_BUTTON, ...doc.filterButton },
    productImageMotion: { ...DEFAULT_PRODUCT_IMAGE_MOTION, ...doc.productImageMotion },
    socialLinks: Array.isArray(doc.socialLinks) ? doc.socialLinks : [],
    aboutPage: { ...DEFAULT_ABOUT_PAGE_CONFIG, ...(doc.aboutPage ?? {}) },
    homePage: { ...DEFAULT_HOME_PAGE, ...doc.homePage, gallery: { ...DEFAULT_HOME_PAGE.gallery, ...doc.homePage?.gallery } },
  };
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
  const [customization, setCustomization] = useState<CustomizationDocument | null>(normalizeDoc(override ?? null));
  const [publishedRevision, setPublishedRevision] = useState<number | null>(null);
  const [loading, setLoading] = useState(!override);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (override) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ customization: CustomizationDocument; publishedRevision?: number | null }>('GET', '/api/storefront/customization');
      setCustomization(normalizeDoc(result.customization));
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
    const active = normalizeDoc(override ?? customization);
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
