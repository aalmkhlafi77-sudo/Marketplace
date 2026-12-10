import { DEFAULT_PRODUCT_IMAGE_MOTION, type ProductImageMotionConfig } from '../../../src/modules/customization/product-image-motion';
import type { PlatformContactChannel } from '../../../src/modules/customization/platform-contact';
import { DEFAULT_FILTER_BUTTON, type FilterButtonConfig } from '../../../src/modules/customization/filter-button';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { api } from '../api';
import { applyUiStudioPreset } from '../lib/ui-studio-preset';
import HeroMedia, { type HeroMediaItem } from '../components/HeroMedia';
import { fromLocalDateTimeInput, isSectionActive, toLocalDateTimeInput } from '../lib/customization';
import { CustomizationProvider, DEFAULT_ABOUT_PAGE_CONFIG, DEFAULT_BOTTOM_NAV_CONFIG, notifyCustomizationPublished, useCustomization, type AboutPageConfig, type AboutSectionKey, type BottomNavConfig, type SocialLinkItem, type SocialPlacement, type SocialPlatform } from '../contexts/CustomizationContext';
import { SOCIAL_PLATFORM_LABELS } from '../components/SocialLinksBar';
import SiteHeader from '../components/SiteHeader';
import SiteFooter from '../components/SiteFooter';
import SpotlightBottomNav from '../components/SpotlightBottomNav';
import Home from './Home';
import { DEFAULT_HOME_PAGE, type HomePageConfig } from '../../../src/modules/customization/home-page';

interface Section {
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
interface Document {
  schemaVersion: 1;
  tokens: {
    brand: string; brandDark: string; accent: string; surface: string;
    surfaceSoft: string; ink: string; muted: string; radius: string; spacing: string; contentWidth: string; font: string;
  };
  brandIdentity: { businessName: string; logoPath: string | null; iconPath: string | null; headerBackground: string; headerScrolledBackground: string; headerOpacity: number; headerScrolledOpacity: number; headerForeground: 'light' | 'dark'; headerScrolledForeground: 'light' | 'dark'; headerPosition: 'static' | 'sticky' | 'fixed'; headerAppearance: 'solid' | 'transparent' | 'glass'; headerBlur: number; logoHeight: number; headerZIndex: '10' | '20' | '30' | '50' | '100'; footerBackground: string; footerForeground: 'light' | 'dark' };
  navigation: { showProducts: boolean; showStores: boolean; showCategories: boolean; megaMenu: boolean; rootLimit: number };
  footer: { tagline: string; links: Array<{ label: string; path: string }> };
  contact: { whatsappTemplate: string; channels?: PlatformContactChannel[] };
  bottomNav: BottomNavConfig;
  filterButton?: FilterButtonConfig;
  productImageMotion?: ProductImageMotionConfig;
  socialLinks: SocialLinkItem[];
  aboutPage: AboutPageConfig;
  homePage?: HomePageConfig;
  sections: Section[];
}
interface HistoryItem { id: string; revision: number; status: string; createdAt: string; publishedAt: string | null }
interface Category { id: string; name: string; slug: string; parentId: string | null; icon?: string | null; imagePath?: string | null }
interface State {
  draft: Document | null; draftRevision: number | null;
  published: Document | null; publishedRevision: number | null;
  history: HistoryItem[];
}

const fallback: Document = {
  schemaVersion: 1,
  tokens: { brand: '#245b48', brandDark: '#183f33', accent: '#c38b55', surface: '#ffffff', surfaceSoft: '#f3f5f1', ink: '#202a25', muted: '#65736b', radius: '16px', spacing: '16px', contentWidth: '1200px', font: 'system' },
  brandIdentity: { businessName: 'Marketplace', logoPath: null, iconPath: null, headerBackground: '#ffffff', headerScrolledBackground: '#ffffff', headerOpacity: 100, headerScrolledOpacity: 100, headerForeground: 'dark', headerScrolledForeground: 'dark', headerPosition: 'static', headerAppearance: 'solid', headerBlur: 12, logoHeight: 48, headerZIndex: '30', footerBackground: '#183f33', footerForeground: 'light' },
  navigation: { showProducts: true, showStores: true, showCategories: true, megaMenu: true, rootLimit: 8 },
  footer: { tagline: 'اكتشف منتجات المتاجر وتواصل معها مباشرة.', links: [] },
  contact: { whatsappTemplate: 'مرحباً، أستفسر عن {{productTitle}} في متجر {{storeName}}. {{variant}} {{note}} {{productUrl}}' },
  bottomNav: DEFAULT_BOTTOM_NAV_CONFIG,
  productImageMotion: DEFAULT_PRODUCT_IMAGE_MOTION,
  socialLinks: [],
  aboutPage: DEFAULT_ABOUT_PAGE_CONFIG,
  sections: [],
};

function normalizeAdminDocument(doc: Partial<Document> | null | undefined): Document {
  if (!doc) return fallback;
  return {
    ...fallback,
    ...doc,
    tokens: { ...fallback.tokens, ...(doc.tokens ?? {}) },
    brandIdentity: { ...fallback.brandIdentity, ...(doc.brandIdentity ?? {}) },
    navigation: { ...fallback.navigation, ...(doc.navigation ?? {}) },
    footer: { ...fallback.footer, ...(doc.footer ?? {}) },
    contact: { ...fallback.contact, ...(doc.contact ?? {}) },
    bottomNav: { ...DEFAULT_BOTTOM_NAV_CONFIG, ...(doc.bottomNav ?? {}) },
    filterButton: { ...DEFAULT_FILTER_BUTTON, ...doc.filterButton },
    productImageMotion: { ...DEFAULT_PRODUCT_IMAGE_MOTION, ...doc.productImageMotion },
    socialLinks: Array.isArray(doc.socialLinks) ? doc.socialLinks : [],
    aboutPage: { ...DEFAULT_ABOUT_PAGE_CONFIG, ...(doc.aboutPage ?? {}) },
    sections: Array.isArray(doc.sections) ? doc.sections : [],
  };
}

function DraftStorefrontPreview() {
  const { cssVariables, previewMode } = useCustomization();
  return <div className="customization-preview-storefront app-frame ui-studio-storefront" data-preview-mode={previewMode ? 'draft' : 'published'} style={cssVariables} onClickCapture={(event) => {
    if ((event.target as HTMLElement).closest('a')) event.preventDefault();
  }} onSubmitCapture={(event) => event.preventDefault()}>
    <SiteHeader user={null} authLoading={false} onLogout={() => undefined} previewHome />
    <Home />
    <SiteFooter />
    <SpotlightBottomNav user={null} />
  </div>;
}

async function uploadMediaFile(file: File): Promise<string> {
  const form = new FormData(); form.append('file', file);
  const response = await fetch('/api/admin/storefront-customization/media', { method: 'POST', credentials: 'same-origin', body: form });
  const result = await response.json() as { imagePath?: string; error?: { message?: string } };
  if (!response.ok || !result.imagePath) throw new Error(result.error?.message || 'upload failed');
  return result.imagePath;
}
async function uploadVideoMedia(file: File): Promise<string> {
  const form = new FormData(); form.append('file', file);
  const response = await fetch('/api/admin/storefront-customization/media/video', { method: 'POST', credentials: 'same-origin', body: form });
  const result = await response.json() as { videoPath?: string; error?: { message?: string } };
  if (!response.ok || !result.videoPath) throw new Error(result.error?.message || 'upload failed');
  return result.videoPath;
}

const tokenLabels: Array<[keyof Document['tokens'], string]> = [
  ['brand', 'اللون الرئيسي'], ['brandDark', 'اللون الرئيسي الداكن'], ['accent', 'لون الإبراز'],
  ['surface', 'لون الخلفية'], ['surfaceSoft', 'الخلفية الثانوية'], ['ink', 'لون النص'], ['muted', 'لون النص الثانوي'],
];

export default function AdminCustomization() {
  const [state, setState] = useState<State | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [document, setDocument] = useState<Document>(fallback);
  const [beforePreset, setBeforePreset] = useState<Document | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [previewScrolled, setPreviewScrolled] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'mobile' | 'tablet' | 'desktop'>('mobile');
  const previewFrameRef = useRef<HTMLIFrameElement>(null);
  const [previewFrameDocument, setPreviewFrameDocument] = useState<Window['document'] | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [result, catalog] = await Promise.all([
        api<State>('GET', '/api/admin/storefront-customization'),
        api<{ categories: Category[] }>('GET', '/api/categories'),
      ]);
      setState(result);
      setCategories(catalog.categories);
      const current = normalizeAdminDocument(result.draft ?? result.published ?? fallback);
      setDocument(current);
      setBeforePreset(null);
    } catch {
      setError('تعذر تحميل إعدادات الواجهة. تحقق من اتصالك وصلاحية الحساب ثم أعد المحاولة.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  function previewStudioPreset() {
    if (busy || loading || !state) return;
    setBeforePreset(document);
    setDocument(applyUiStudioPreset(document));
    setNotice('تم تطبيق قالب UI Studio على المعاينة فقط. راجع التصميم قبل حفظ المسودة أو النشر.');
  }
  function undoStudioPreset() {
    if (!beforePreset) return;
    setDocument(beforePreset);
    setBeforePreset(null);
    setNotice('تم الرجوع إلى إعدادات المعاينة السابقة.');
  }

  function updateToken(key: keyof Document['tokens'], value: string) {
    setDocument((current) => ({ ...current, tokens: { ...current.tokens, [key]: value } }));
  }
  function updateSection(id: string, patch: Partial<Section>) {
    setDocument((current) => ({ ...current, sections: current.sections.map((section) => section.id === id ? { ...section, ...patch } : section) }));
  }
  function updateHeroMedia(sectionId: string, mediaIndex: number, patch: Partial<HeroMediaItem>) {
    setDocument((current) => ({ ...current, sections: current.sections.map((item) => item.id === sectionId && item.type === 'hero'
      ? { ...item, mediaItems: (item.mediaItems ?? []).map((entry, index) => index === mediaIndex ? { ...entry, ...patch } : entry) }
      : item) }));
  }
  function updateBannerSlide(sectionId: string, slideId: string, patch: Partial<NonNullable<Section['slides']>[number]>) {
    setDocument((current) => ({ ...current, sections: current.sections.map((section) => section.id === sectionId && section.type === 'banner-carousel'
      ? { ...section, slides: (section.slides ?? []).map((slide) => slide.id === slideId ? { ...slide, ...patch } : slide) }
      : section) }));
  }
  function addBannerSlide(sectionId: string) {
    setDocument((current) => ({ ...current, sections: current.sections.map((section) => section.id === sectionId && section.type === 'banner-carousel' && (section.slides?.length ?? 0) < 12
      ? { ...section, slides: [...(section.slides ?? []), { id: crypto.randomUUID(), enabled: true, image: null, title: '', body: '', actionLabel: '', actionPath: null }] }
      : section) }));
  }

  function addSection(type: Section['type']) {
    const id = crypto.randomUUID();
    const common = { id, enabled: true, width: 'wide' as const, customWidth: 1200, title: type === 'hero' ? 'عنوان رئيسي' : type === 'promo-banner' ? 'إعلان ترويجي' : type === 'category-grid' ? 'تصفح حسب التصنيف' : type === 'category-carousel' ? 'تصنيفات مختارة' : type === 'product-carousel' ? 'منتجات مختارة' : type === 'partner-carousel' ? 'متاجر السوق' : type === 'banner-carousel' ? 'بنرات ترويجية' : type === 'announcement-ticker' ? 'إعلان متحرك' : 'محتوى نصي' };
    const section: Section = type === 'hero'
      ? { ...common, width: 'full', type, body: '', image: null, mediaItems: [], heroMode: 'split', intervalSeconds: 8, heightDesktop: 620, heightTablet: 480, heightMobile: 380, focalX: 50, focalY: 50, overlayOpacity: 48, textTone: 'light', titleSize: 56, contentAlign: 'start', cornerRadius: '0px', gradient: true, actionLabel: 'تصفح المنتجات', actionPath: '/products' }
      : type === 'promo-banner' ? { ...common, type, body: '', image: null, actionLabel: 'تصفح المنتجات', actionPath: '/products' }
        : type === 'category-grid' ? { ...common, type, categoryIds: [] }
          : type === 'category-carousel' ? { ...common, type, categoryIds: [], limit: 12, itemsPerView: '4', gap: '16', intervalSeconds: 8, autoplay: false }
            : type === 'product-carousel' ? { ...common, type, categoryId: null, limit: 8, itemsPerView: '4', gap: '16', intervalSeconds: 8, autoplay: false }
              : type === 'partner-carousel' ? { ...common, type, limit: 12, itemsPerView: '4', gap: '16', intervalSeconds: 10, autoplay: false }
                : type === 'banner-carousel' ? { ...common, type, slides: [{ id: crypto.randomUUID(), enabled: true, image: null, title: '', body: '', actionLabel: '', actionPath: null }], itemsPerView: '1', gap: '16', intervalSeconds: 8, autoplay: true }
                  : type === 'announcement-ticker' ? { ...common, type, body: 'رسالة إعلانية قصيرة', speedSeconds: '20', pauseOnHover: true }
                    : { ...common, type, body: '' };
    setDocument((current) => ({ ...current, sections: [...current.sections, section] }));
  }

  function moveSection(index: number, delta: -1 | 1) {
    setDocument((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.sections.length) return current;
      const sections = [...current.sections];
      [sections[index], sections[target]] = [sections[target]!, sections[index]!];
      return { ...current, sections };
    });
  }

  async function uploadImage(id: string, file: File) {
    setBusy(true); setError(''); setNotice('');
    try {
      const imagePath = await uploadMediaFile(file);
      updateSection(id, { image: imagePath });
      setNotice('حُفظت الصورة في مساحة الوسائط الدائمة؛ احفظ المسودة لحفظ رابطها.');
    } catch { setError('تعذر رفع الصورة. اقبل PNG أو JPEG أو WebP بحجم أقصى 5 ميغابايت.'); }
    finally { setBusy(false); }
  }
  async function uploadBannerImage(sectionId: string, slideId: string, file: File) {
    setBusy(true); setError(''); setNotice('');
    try {
      const imagePath = await uploadMediaFile(file);
      updateBannerSlide(sectionId, slideId, { image: imagePath });
      setNotice('رُفعت صورة البنر إلى مساحة التخزين الدائمة؛ احفظ المسودة لتثبيت التغيير.');
    } catch { setError('تعذر رفع الصورة. اقبل PNG أو JPEG أو WebP بحجم أقصى 5 ميغابايت.'); }
    finally { setBusy(false); }
  }
  async function uploadHeroMedia(id: string, file: File) {
    setBusy(true); setError(''); setNotice('');
    try {
      const type = file.type.startsWith('video/') ? 'video' as const : 'image' as const;
      const path = type === 'video' ? await uploadVideoMedia(file) : await uploadMediaFile(file);
      setDocument((current) => ({ ...current, sections: current.sections.map((section) => section.id === id && section.type === 'hero'
        ? { ...section, mediaItems: [...(section.mediaItems ?? []), { type, path, alt: '' }] }
        : section) }));
      setNotice('رُفعت الوسائط إلى مساحة التخزين الدائمة؛ احفظ المسودة لتثبيت التغيير.');
    } catch { setError('تعذر رفع الوسائط. الصور PNG/JPEG/WebP حتى 5 ميغابايت، والفيديو MP4/WebM حتى 40 ميغابايت.'); }
    finally { setBusy(false); }
  }
  async function uploadHeroPoster(sectionId: string, mediaIndex: number, file: File) {
    setBusy(true); setError(''); setNotice('');
    try {
      const poster = await uploadMediaFile(file);
      updateHeroMedia(sectionId, mediaIndex, { poster });
      setNotice('تم ربط صورة Poster بالفيديو؛ احفظ المسودة لتثبيت التغيير.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر رفع صورة Poster.'); }
    finally { setBusy(false); }
  }

  async function uploadBrandAsset(key: 'logoPath' | 'iconPath', file: File) {
    setBusy(true); setError(''); setNotice('');
    try {
      const imagePath = await uploadMediaFile(file);
      setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, [key]: imagePath } }));
      setNotice('تم رفع الأصل إلى مساحة الوسائط الدائمة؛ احفظ المسودة لتثبيت التغيير.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر رفع الصورة. اقبل PNG أو JPEG أو WebP بحجم أقصى 5 ميغابايت.'); }
    finally { setBusy(false); }
  }

  async function saveDraft() {
    setBusy(true); setError(''); setNotice('');
    try {
      await api('PUT', '/api/admin/storefront-customization/draft', document);
      setNotice('حُفظت المسودة. التغييرات غير منشورة بعد.');
      await refresh();
    } catch { setError('لم تُحفظ المسودة. راجع ألوانك وأقسامك ثم حاول مجدداً.'); }
    finally { setBusy(false); }
  }
  async function publish() {
    setBusy(true); setError(''); setNotice('');
    try {
      await api('PUT', '/api/admin/storefront-customization/draft', document);
      await api('POST', '/api/admin/storefront-customization/publish');
      notifyCustomizationPublished();
      setNotice('نُشرت الإعدادات الجديدة وأصبحت ظاهرة للزوار.');
      await refresh();
    } catch { setError('تعذر النشر. لم تتغير الواجهة العامة؛ أعد المحاولة بعد التحقق من المسودة.'); }
    finally { setBusy(false); }
  }
  async function restore(id: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      await api('POST', `/api/admin/storefront-customization/restore/${id}`);
      setNotice('استُعيد الإصدار كمسودة جديدة. راجع المعاينة قبل النشر.');
      await refresh();
    } catch { setError('تعذر استعادة هذا الإصدار.'); }
    finally { setBusy(false); }
  }

  const hasUnsavedChanges = JSON.stringify(document) !== JSON.stringify(state?.draft ?? state?.published ?? fallback);
  const previewWidth = previewViewport === 'mobile' ? '390px' : previewViewport === 'tablet' ? '768px' : '1200px';
  const previewHeight = previewViewport === 'mobile' ? '844px' : previewViewport === 'tablet' ? '1024px' : '900px';

  function initializePreviewFrame() {
    const frameDocument = previewFrameRef.current?.contentDocument;
    if (!frameDocument) return;
    frameDocument.documentElement.lang = 'ar';
    frameDocument.documentElement.dir = 'rtl';
    frameDocument.head.replaceChildren();
    window.document.head.querySelectorAll('link[rel="stylesheet"], style').forEach((stylesheet) => frameDocument.head.append(stylesheet.cloneNode(true)));
    const frameBaseStyle = frameDocument.createElement('style');
    frameBaseStyle.textContent = 'html,body{width:100%;min-width:0!important;margin:0}body{overflow-x:hidden}';
    frameDocument.head.append(frameBaseStyle);
    frameDocument.body.replaceChildren();
    setPreviewFrameDocument(frameDocument);
  }

  useEffect(() => {
    previewFrameDocument?.defaultView?.scrollTo({ top: previewScrolled ? 320 : 0, behavior: 'instant' as ScrollBehavior });
  }, [previewFrameDocument, previewScrolled]);


  return (
    <div className="admin-dashboard customization-page">
      <div className="admin-page-intro"><div><span className="eyebrow">مظهر السوق</span><h1>تخصيص الواجهة</h1><p>عدّل ألوان العرض وأقسام الصفحة الرئيسية، ثم راجع المعاينة قبل النشر.</p></div><span className="customization-version">{state?.publishedRevision ? `المنشور ${state.publishedRevision}` : 'الإعداد الافتراضي'}</span></div>
      {error && <div className="error" role="alert"><strong>لم تكتمل العملية</strong><p>{error}</p><button className="button button-outline" onClick={() => void refresh()}>إعادة التحميل</button></div>}
      {notice && <p className="success" role="status">{notice}</p>}
      <nav className="customization-group-nav" aria-label="مجموعات إعدادات التخصيص">
        <a href="#customization-gallery">معرض المنتجات</a>
        <a href="#customization-identity">الهوية</a><a href="#customization-header">الهيدر</a>
        <a href={document.sections.some((section) => section.type === 'hero') ? '#customization-hero' : '#customization-home'}>الهيرو</a>
        <a href={document.sections.some((section) => section.type === 'announcement-ticker') ? '#customization-ticker' : '#customization-home'}>الشريط الإعلاني</a>
        <a href={document.sections.some((section) => section.type === 'category-grid' || section.type === 'category-carousel') ? '#customization-categories' : '#customization-home'}>التصنيفات</a>
        <a href={document.sections.some((section) => section.type === 'promo-banner' || section.type === 'banner-carousel') ? '#customization-banners' : '#customization-home'}>البنرات</a>
        <a href={document.sections.some((section) => ['category-carousel', 'product-carousel', 'partner-carousel', 'banner-carousel'].includes(section.type)) ? '#customization-carousels' : '#customization-home'}>الكروسيلات</a>
        <a href={document.sections.some((section) => section.type === 'product-carousel') ? '#customization-products' : '#customization-home'}>المنتجات</a>
        <a href="#customization-filters">الفلاتر والسمات</a><a href="#customization-home">الصفحة الرئيسية</a><a href="#customization-bottom-nav">الشريط السفلي</a><a href="#customization-social-links">التواصل الاجتماعي</a><a href="#customization-about">من نحن</a><a href="#customization-footer">الفوتر</a>
      </nav>
      {loading ? <div className="panel" role="status">جارٍ تحميل إعدادات الواجهة…</div> : (
        <div className="customization-layout">
          <section className="panel customization-controls" aria-labelledby="customization-identity">
            <div className="panel" aria-label="قالب UI Studio">
              <h2>قالب UI Studio</h2>
              <p className="muted">استعد أسلوب Gemini البصري باستخدام محتوى السوق الحالي. لا يحذف القالب أي قسم أو وسائط ولا ينشر التغييرات تلقائياً.</p>
              <div className="btn-row"><button type="button" className="button button-outline" disabled={busy || !state || Boolean(beforePreset)} onClick={previewStudioPreset}>معاينة قالب UI Studio</button>{beforePreset && <button type="button" className="button button-outline" disabled={busy} onClick={undoStudioPreset}>التراجع عن القالب</button>}</div>
            </div>
            <h2 id="customization-identity" data-customization-group="identity">هوية المتجر</h2>
            <p className="muted">اسم وشعار وأيقونة المتجر، مع ألوان خلفية مستقلة للهيدر والفوتر.</p>
            <label className="form-field"><span>الاسم التجاري</span><input maxLength={100} value={document.brandIdentity.businessName} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, businessName: event.target.value } }))} /></label>
            <div className="customization-brand-assets">
              {([['logoPath', 'الشعار', 'يفضل صورة أفقية شفافة.'], ['iconPath', 'أيقونة المتجر', 'تظهر كأيقونة تبويب المتصفح.']] as const).map(([key, label, hint]) => <div className="customization-brand-asset" key={key}>
                <label className="form-field"><span>{label}</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadBrandAsset(key, file); event.currentTarget.value = ''; }} /></label>
                <small className="muted">{hint} PNG أو JPEG أو WebP، حتى 5 ميغابايت.</small>
                {document.brandIdentity[key] && <div className={`brand-asset-preview ${key === 'iconPath' ? 'is-icon' : ''}`}><img src={document.brandIdentity[key]!} alt={`معاينة ${label}`} /><button type="button" className="text-button" onClick={() => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, [key]: null } }))}>إزالة</button></div>}
              </div>)}
            </div>
            <h3 className="customization-subheading" id="customization-header">الهيدر</h3>
            <div className="customization-settings-grid">
              <label className="customization-color-field"><span>لون قبل التمرير</span><span className="color-field-control"><input type="color" value={document.brandIdentity.headerBackground} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, headerBackground: event.target.value } }))} /><code dir="ltr">{document.brandIdentity.headerBackground}</code></span></label>
              <label className="form-field"><span>شفافية قبل التمرير · {document.brandIdentity.headerOpacity}%</span><input type="range" min="0" max="100" value={document.brandIdentity.headerOpacity} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, headerOpacity: Number(event.target.value) } }))} /></label>
              <label className="form-field"><span>لون النص قبل التمرير</span><select value={document.brandIdentity.headerForeground} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, headerForeground: event.target.value as 'light' | 'dark' } }))}><option value="dark">داكن</option><option value="light">فاتح</option></select></label>
              <label className="customization-color-field"><span>لون بعد التمرير</span><span className="color-field-control"><input type="color" value={document.brandIdentity.headerScrolledBackground} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, headerScrolledBackground: event.target.value } }))} /><code dir="ltr">{document.brandIdentity.headerScrolledBackground}</code></span></label>
              <label className="form-field"><span>شفافية بعد التمرير · {document.brandIdentity.headerScrolledOpacity}%</span><input type="range" min="0" max="100" value={document.brandIdentity.headerScrolledOpacity} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, headerScrolledOpacity: Number(event.target.value) } }))} /></label>
              <label className="form-field"><span>لون النص بعد التمرير</span><select value={document.brandIdentity.headerScrolledForeground} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, headerScrolledForeground: event.target.value as 'light' | 'dark' } }))}><option value="dark">داكن</option><option value="light">فاتح</option></select></label>
              <label className="form-field"><span>موضع الهيدر</span><select value={document.brandIdentity.headerPosition} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, headerPosition: event.target.value as 'static' | 'sticky' | 'fixed' } }))}><option value="static">عادي — يتحرك مع الصفحة</option><option value="sticky">مثبت عند أعلى التمرير</option><option value="fixed">ثابت فوق المحتوى</option></select></label>
              <label className="form-field"><span>مستوى التراكب</span><select value={document.brandIdentity.headerZIndex} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, headerZIndex: event.target.value as Document['brandIdentity']['headerZIndex'] } }))}>{(['10', '20', '30', '50', '100'] as const).map((level) => <option key={level} value={level}>{level}</option>)}</select></label>
              <label className="form-field"><span>نمط الهيدر</span><select value={document.brandIdentity.headerAppearance} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, headerAppearance: event.target.value as Document['brandIdentity']['headerAppearance'] } }))}><option value="solid">مصمت</option><option value="transparent">شفاف فوق الهيرو</option><option value="glass">زجاجي ضبابي</option></select></label>
              <label className="form-field"><span>ضبابية الزجاج · {document.brandIdentity.headerBlur}px</span><input type="range" min="0" max="24" value={document.brandIdentity.headerBlur} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, headerBlur: Number(event.target.value) } }))} /></label>
              <label className="form-field"><span>ارتفاع الشعار · {document.brandIdentity.logoHeight}px</span><input type="range" min="24" max="96" value={document.brandIdentity.logoHeight} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, logoHeight: Number(event.target.value) } }))} /></label>
            </div>
            <p className="muted small">يُتحقق تباين النص مع الخلفية المختارة فوق محتوى فاتح وداكن قبل السماح بالحفظ.</p>
            <h3 className="customization-subheading">الفوتر</h3>
            <div className="customization-settings-grid">
              <label className="customization-color-field"><span>الخلفية</span><span className="color-field-control"><input type="color" value={document.brandIdentity.footerBackground} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, footerBackground: event.target.value } }))} /><code dir="ltr">{document.brandIdentity.footerBackground}</code></span></label>
              <label className="form-field"><span>لون النص</span><select value={document.brandIdentity.footerForeground} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, footerForeground: event.target.value as 'light' | 'dark' } }))}><option value="light">فاتح</option><option value="dark">داكن</option></select></label>
            </div>
            <h2 className="customization-subheading">ألوان الواجهة</h2>
            <p className="muted">ألوان صريحة ومتحقق منها؛ لا تُغيّر إعدادات الكتالوج أو التشغيل.</p>
            <div className="customization-token-grid">
              {tokenLabels.map(([key, label]) => <label className="customization-color-field" key={key}><span>{label}</span><span className="color-field-control"><input type="color" value={document.tokens[key]} onChange={(event) => updateToken(key, event.target.value)} aria-label={label} /><code dir="ltr">{document.tokens[key]}</code></span></label>)}
            </div>
            <label className="form-field"><span>استدارة البطاقات</span><select value={document.tokens.radius} onChange={(event) => updateToken('radius', event.target.value)}><option value="8px">ناعمة — 8</option><option value="12px">متوسطة — 12</option><option value="16px">واسعة — 16</option><option value="20px">بارزة — 20</option></select></label>
            <label className="form-field"><span>الخط</span><select value={document.tokens.font} onChange={(event) => updateToken('font', event.target.value)}><option value="system">خط النظام</option><option value="noto-sans-arabic">Noto Sans Arabic</option></select></label>
            <label className="form-field"><span>المسافة بين العناصر</span><select value={document.tokens.spacing} onChange={(event) => updateToken('spacing', event.target.value)}>{['12px', '16px', '20px', '24px'].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <label className="form-field"><span>عرض محتوى الصفحة</span><select value={document.tokens.contentWidth} onChange={(event) => updateToken('contentWidth', event.target.value)}>{['1100px', '1200px', '1320px'].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <h2 className="customization-subheading">التنقل الرئيسي</h2>
            <div className="customization-settings-grid">
              {([['showProducts', 'إظهار رابط المنتجات'], ['showStores', 'إظهار رابط المتاجر'], ['showCategories', 'إظهار التصنيفات'], ['megaMenu', 'استخدام القائمة متعددة الأعمدة']] as const).map(([key, label]) => <label className="checkbox-field" key={key}><input type="checkbox" checked={document.navigation[key]} onChange={(event) => setDocument((current) => ({ ...current, navigation: { ...current.navigation, [key]: event.target.checked } }))} /><span>{label}</span></label>)}
            </div>
            <label className="form-field"><span>عدد التصنيفات الرئيسية في القائمة</span><select value={document.navigation.rootLimit} onChange={(event) => setDocument((current) => ({ ...current, navigation: { ...current.navigation, rootLimit: Number(event.target.value) } }))}>{[4, 6, 8, 10, 12].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <h2 className="customization-subheading" id="customization-footer">تذييل السوق</h2>
            <label className="form-field"><span>وصف السوق</span><textarea maxLength={240} value={document.footer.tagline} onChange={(event) => setDocument((current) => ({ ...current, footer: { ...current.footer, tagline: event.target.value } }))} /></label>
            {document.footer.links.map((link, index) => <div className="customization-footer-link" key={index}><label className="form-field"><span>عنوان الرابط</span><input maxLength={60} value={link.label} onChange={(event) => setDocument((current) => ({ ...current, footer: { ...current.footer, links: current.footer.links.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item) } }))} /></label><label className="form-field"><span>مسار داخلي</span><input dir="ltr" maxLength={300} value={link.path} onChange={(event) => setDocument((current) => ({ ...current, footer: { ...current.footer, links: current.footer.links.map((item, itemIndex) => itemIndex === index ? { ...item, path: event.target.value } : item) } }))} /></label><button type="button" className="text-button" onClick={() => setDocument((current) => ({ ...current, footer: { ...current.footer, links: current.footer.links.filter((_, itemIndex) => itemIndex !== index) } }))}>حذف الرابط</button></div>)}
            <button className="button button-outline" type="button" disabled={document.footer.links.length >= 8} onClick={() => setDocument((current) => ({ ...current, footer: { ...current.footer, links: [...current.footer.links, { label: '', path: '/products' }] } }))}>إضافة رابط داخلي</button>
            <h2 className="customization-subheading" id="customization-bottom-nav">شريط التنقل السفلي (Spotlight للجوال)</h2>
            <p className="muted">يظهر شريط التنقل السفلي بتوهج Spotlight على شاشات الجوال فقط، ويمكن ضبط ألوانه وتفعيل إظهاره أو إخفائه.</p>
            <div className="customization-settings-grid">
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).enabled}
                  onChange={(event) => setDocument((current) => ({ ...current, bottomNav: { ...(current.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG), enabled: event.target.checked } }))}
                />
                <span>تفعيل الشريط السفلي على الجوال</span>
              </label>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).showLabels}
                  onChange={(event) => setDocument((current) => ({ ...current, bottomNav: { ...(current.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG), showLabels: event.target.checked } }))}
                />
                <span>إظهار أسماء الأزرار أسفل الأيقونات</span>
              </label>
              <label className="customization-color-field">
                <span>خلفية الشريط</span>
                <span className="color-field-control">
                  <input
                    type="color"
                    value={(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).backgroundColor}
                    onChange={(event) => setDocument((current) => ({ ...current, bottomNav: { ...(current.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG), backgroundColor: event.target.value } }))}
                  />
                  <code dir="ltr">{(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).backgroundColor}</code>
                </span>
              </label>
              <label className="customization-color-field">
                <span>لون النص والأيقونات</span>
                <span className="color-field-control">
                  <input
                    type="color"
                    value={(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).textColor}
                    onChange={(event) => setDocument((current) => ({ ...current, bottomNav: { ...(current.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG), textColor: event.target.value } }))}
                  />
                  <code dir="ltr">{(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).textColor}</code>
                </span>
              </label>
              <label className="customization-color-field">
                <span>لون العنصر النشط</span>
                <span className="color-field-control">
                  <input
                    type="color"
                    value={(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).activeColor}
                    onChange={(event) => setDocument((current) => ({ ...current, bottomNav: { ...(current.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG), activeColor: event.target.value } }))}
                  />
                  <code dir="ltr">{(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).activeColor}</code>
                </span>
              </label>
              <label className="customization-color-field">
                <span>لون توهج Spotlight</span>
                <span className="color-field-control">
                  <input
                    type="color"
                    value={(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).glowColor}
                    onChange={(event) => setDocument((current) => ({ ...current, bottomNav: { ...(current.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG), glowColor: event.target.value } }))}
                  />
                  <code dir="ltr">{(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).glowColor}</code>
                </span>
              </label>
              <label className="form-field">
                <span>شفافية الشريط · {(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).backgroundOpacity}%</span>
                <input
                  type="range"
                  min="50"
                  max="100"
                  value={(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).backgroundOpacity}
                  onChange={(event) => setDocument((current) => ({ ...current, bottomNav: { ...(current.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG), backgroundOpacity: Number(event.target.value) } }))}
                />
              </label>
              <label className="form-field">
                <span>ضبابية الزجاج · {(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).blur}px</span>
                <input
                  type="range"
                  min="0"
                  max="24"
                  value={(document.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG).blur}
                  onChange={(event) => setDocument((current) => ({ ...current, bottomNav: { ...(current.bottomNav ?? DEFAULT_BOTTOM_NAV_CONFIG), blur: Number(event.target.value) } }))}
                />
              </label>
            </div>

            <h2 className="customization-subheading" id="customization-social-links">روابط التواصل الاجتماعي الرسمية للمنصة</h2>
            <p className="muted">روابط المنصة الرسمية فقط (تُعرض حسب الأماكن المحددة؛ منفصلة تماماً عن قنوات تواصل المتاجر). يُقبل فقط http/https/mailto.</p>
            <div className="customization-section-list">
              {(document.socialLinks ?? []).length === 0 && (
                <p className="muted small">لا توجد روابط اجتماعية مضافة بعد.</p>
              )}
              {(document.socialLinks ?? []).map((item, idx) => (
                <div className="customization-section-item" key={item.id}>
                  <div className="customization-section-heading">
                    <strong>رابط #{idx + 1}: {item.label || SOCIAL_PLATFORM_LABELS[item.platform]}</strong>
                    <button
                      type="button"
                      className="text-button danger-text"
                      onClick={() => setDocument((current) => ({ ...current, socialLinks: (current.socialLinks ?? []).filter((x) => x.id !== item.id) }))}
                    >
                      حذف
                    </button>
                  </div>
                  <div className="customization-settings-grid">
                    <label className="form-field">
                      <span>المنصة</span>
                      <select
                        value={item.platform}
                        onChange={(e) => {
                          const platform = e.target.value as SocialPlatform;
                          setDocument((current) => ({
                            ...current,
                            socialLinks: (current.socialLinks ?? []).map((x) => x.id === item.id ? { ...x, platform, label: x.label || SOCIAL_PLATFORM_LABELS[platform] } : x),
                          }));
                        }}
                      >
                        {(Object.keys(SOCIAL_PLATFORM_LABELS) as SocialPlatform[]).map((p) => (
                          <option key={p} value={p}>{SOCIAL_PLATFORM_LABELS[p]}</option>
                        ))}
                      </select>
                    </label>
                    <label className="form-field">
                      <span>الاسم الظاهر</span>
                      <input
                        maxLength={60}
                        value={item.label}
                        onChange={(e) => setDocument((current) => ({
                          ...current,
                          socialLinks: (current.socialLinks ?? []).map((x) => x.id === item.id ? { ...x, label: e.target.value } : x),
                        }))}
                      />
                    </label>
                    <label className="form-field">
                      <span>الرابط</span>
                      <input
                        dir="ltr"
                        maxLength={400}
                        placeholder="https://instagram.com/yourmarket"
                        value={item.url}
                        onChange={(e) => setDocument((current) => ({
                          ...current,
                          socialLinks: (current.socialLinks ?? []).map((x) => x.id === item.id ? { ...x, url: e.target.value } : x),
                        }))}
                      />
                    </label>
                    <label className="form-field">
                      <span>الترتيب</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={item.sortOrder}
                        onChange={(e) => setDocument((current) => ({
                          ...current,
                          socialLinks: (current.socialLinks ?? []).map((x) => x.id === item.id ? { ...x, sortOrder: Number(e.target.value) || 0 } : x),
                        }))}
                      />
                    </label>
                  </div>
                  <div className="customization-settings-grid">
                    <label className="checkbox-field">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={(e) => setDocument((current) => ({
                          ...current,
                          socialLinks: (current.socialLinks ?? []).map((x) => x.id === item.id ? { ...x, enabled: e.target.checked } : x),
                        }))}
                      />
                      <span>مفعل</span>
                    </label>
                    {([['footer', 'إظهار في الفوتر'], ['about', 'إظهار في من نحن'], ['header', 'إظهار في الهيدر']] as Array<[SocialPlacement, string]>).map(([place, label]) => (
                      <label className="checkbox-field" key={place}>
                        <input
                          type="checkbox"
                          checked={item.placements.includes(place)}
                          onChange={(e) => setDocument((current) => ({
                            ...current,
                            socialLinks: (current.socialLinks ?? []).map((x) => {
                              if (x.id !== item.id) return x;
                              const next = e.target.checked
                                ? [...new Set([...x.placements, place])]
                                : x.placements.filter((p) => p !== place);
                              return { ...x, placements: next.length > 0 ? next : ['footer'] };
                            }),
                          }))}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="button button-outline"
              disabled={(document.socialLinks ?? []).length >= 15}
              onClick={() => setDocument((current) => ({
                ...current,
                socialLinks: [
                  ...(current.socialLinks ?? []),
                  {
                    id: crypto.randomUUID(),
                    platform: 'instagram',
                    label: 'إنستغرام',
                    url: 'https://instagram.com/',
                    enabled: true,
                    sortOrder: (current.socialLinks ?? []).length,
                    placements: ['footer', 'about'],
                  },
                ],
              }))}
            >
              إضافة رابط تواصل اجتماعي
            </button>

            <h2 className="customization-subheading" id="customization-about">صفحة من نحن (/about)</h2>
            <p className="muted">تحكم كامل في محتوى وترتيب وإظهار أقسام صفحة من نحن دون أرقام أو إحصائيات مختلقة.</p>
            {(() => {
              const about = document.aboutPage ?? DEFAULT_ABOUT_PAGE_CONFIG;
              const patchAbout = (patch: Partial<AboutPageConfig>) =>
                setDocument((current) => ({
                  ...current,
                  aboutPage: { ...(current.aboutPage ?? DEFAULT_ABOUT_PAGE_CONFIG), ...patch },
                }));
              const aboutLabels: Array<[AboutSectionKey, string]> = [
                ['hero', 'العنوان والغلاف'],
                ['intro', 'المقدمة'],
                ['vision_mission', 'الرؤية والرسالة'],
                ['goals', 'الأهداف'],
                ['value', 'القيمة للمتسوق والتاجر'],
                ['how_it_works', 'آلية العمل'],
                ['social', 'روابط التواصل الرسمية'],
                ['cta', 'أزرار الإجراءات'],
              ];
              return (
                <div className="customization-section-item">
                  <div className="customization-settings-grid">
                    <label className="form-field"><span>العنوان الرئيسي</span><input maxLength={120} value={about.title} onChange={(e) => patchAbout({ title: e.target.value })} /></label>
                    <label className="form-field"><span>صورة الغلاف (اختيارية)</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { const p = await uploadMediaFile(f); patchAbout({ coverImage: p }); } catch { setError('تعذر رفع صورة الغلاف.'); } e.currentTarget.value = ''; }} /></label>
                  </div>
                  <label className="form-field"><span>الوصف التعريفي المختصر</span><textarea maxLength={320} value={about.subtitle} onChange={(e) => patchAbout({ subtitle: e.target.value })} /></label>
                  <div className="customization-settings-grid">
                    <label className="form-field"><span>عنوان المقدمة</span><input maxLength={120} value={about.introTitle} onChange={(e) => patchAbout({ introTitle: e.target.value })} /></label>
                    <label className="form-field"><span>نص المقدمة</span><textarea maxLength={1500} value={about.introBody} onChange={(e) => patchAbout({ introBody: e.target.value })} /></label>
                    <label className="form-field"><span>عنوان الرؤية</span><input maxLength={100} value={about.visionTitle} onChange={(e) => patchAbout({ visionTitle: e.target.value })} /></label>
                    <label className="form-field"><span>نص الرؤية</span><textarea maxLength={600} value={about.visionBody} onChange={(e) => patchAbout({ visionBody: e.target.value })} /></label>
                    <label className="form-field"><span>عنوان الرسالة</span><input maxLength={100} value={about.missionTitle} onChange={(e) => patchAbout({ missionTitle: e.target.value })} /></label>
                    <label className="form-field"><span>نص الرسالة</span><textarea maxLength={600} value={about.missionBody} onChange={(e) => patchAbout({ missionBody: e.target.value })} /></label>
                    <label className="form-field"><span>عنوان قسم المتسوقين</span><input maxLength={100} value={about.buyerValueTitle} onChange={(e) => patchAbout({ buyerValueTitle: e.target.value })} /></label>
                    <label className="form-field"><span>وصف قسم المتسوقين</span><textarea maxLength={600} value={about.buyerValueBody} onChange={(e) => patchAbout({ buyerValueBody: e.target.value })} /></label>
                    <label className="form-field"><span>عنوان قسم التجار</span><input maxLength={100} value={about.vendorValueTitle} onChange={(e) => patchAbout({ vendorValueTitle: e.target.value })} /></label>
                    <label className="form-field"><span>وصف قسم التجار</span><textarea maxLength={600} value={about.vendorValueBody} onChange={(e) => patchAbout({ vendorValueBody: e.target.value })} /></label>
                    <label className="form-field"><span>زر الإجراء الأول</span><input maxLength={60} value={about.primaryCtaLabel} onChange={(e) => patchAbout({ primaryCtaLabel: e.target.value })} /></label>
                    <label className="form-field"><span>مسار الزر الأول</span><input dir="ltr" maxLength={300} value={about.primaryCtaPath ?? ''} onChange={(e) => patchAbout({ primaryCtaPath: e.target.value || null })} /></label>
                    <label className="form-field"><span>زر الإجراء الثاني</span><input maxLength={60} value={about.secondaryCtaLabel} onChange={(e) => patchAbout({ secondaryCtaLabel: e.target.value })} /></label>
                    <label className="form-field"><span>مسار الزر الثاني</span><input dir="ltr" maxLength={300} value={about.secondaryCtaPath ?? ''} onChange={(e) => patchAbout({ secondaryCtaPath: e.target.value || null })} /></label>
                  </div>
                  <label className="form-field">
                    <span>الأهداف (سطر لكل هدف)</span>
                    <textarea
                      rows={3}
                      value={about.goals.join('\n')}
                      onChange={(e) => patchAbout({ goals: e.target.value.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 8) })}
                    />
                  </label>
                  <fieldset className="customization-category-options">
                    <legend>إظهار / إخفاء أقسام صفحة من نحن</legend>
                    {aboutLabels.map(([sectionKey, label]) => {
                      const isHidden = (about.hiddenSections ?? []).includes(sectionKey);
                      return (
                        <label className="checkbox-field" key={sectionKey}>
                          <input
                            type="checkbox"
                            checked={!isHidden}
                            onChange={(e) => {
                              const nextHidden = e.target.checked
                                ? (about.hiddenSections ?? []).filter((x) => x !== sectionKey)
                                : [...new Set([...(about.hiddenSections ?? []), sectionKey])];
                              patchAbout({ hiddenSections: nextHidden });
                            }}
                          />
                          <span>{label}</span>
                        </label>
                      );
                    })}
                  </fieldset>
                </div>
              );
            })()}
            {(() => {
              const home = document.homePage ?? DEFAULT_HOME_PAGE;
              const gallery = home.gallery;
              const patchHome = (patch: Partial<HomePageConfig>) => setDocument(current => ({ ...current, homePage: { ...(current.homePage ?? DEFAULT_HOME_PAGE), ...patch } }));
              const patchGallery = (patch: Partial<HomePageConfig['gallery']>) => setDocument(current => ({ ...current, homePage: { ...(current.homePage ?? DEFAULT_HOME_PAGE), gallery: { ...(current.homePage?.gallery ?? DEFAULT_HOME_PAGE.gallery), ...patch } } }));
              return <section id="customization-gallery" aria-labelledby="customization-gallery-heading">
                <h2 id="customization-gallery-heading" className="customization-subheading">معرض المنتجات وأقسام الرئيسية</h2>
                <div className="form-grid">
                  <label className="checkbox-line"><input type="checkbox" checked={home.showPartnerStores} onChange={e => patchHome({ showPartnerStores: e.target.checked })} />إظهار أقسام المتاجر المفعّلة في الرئيسية</label>
                  <label className="checkbox-line"><input type="checkbox" checked={home.showCategoryDirectory} onChange={e => patchHome({ showCategoryDirectory: e.target.checked })} />إظهار دليل التصنيفات السفلي</label>
                  <label className="checkbox-line"><input type="checkbox" checked={gallery.enabled} onChange={e => patchGallery({ enabled: e.target.checked })} />إظهار معرض المنتجات</label>
                  <label className="form-field"><span>عنوان معرض المنتجات</span><input maxLength={120} value={gallery.title} onChange={e => patchGallery({ title: e.target.value })} /></label>
                  <label className="form-field"><span>عدد المنتجات الأولي</span><input type="number" min={1} max={24} value={gallery.initialCount} onChange={e => patchGallery({ initialCount: Number(e.target.value) })} /></label>
                  <label className="form-field"><span>عدد المنتجات عند عرض المزيد</span><input type="number" min={1} max={24} value={gallery.batchSize} onChange={e => patchGallery({ batchSize: Number(e.target.value) })} /></label>
                  <label className="form-field"><span>ترتيب معرض المنتجات</span><select aria-label="ترتيب معرض المنتجات" value={gallery.sort} onChange={e => patchGallery({ sort: e.target.value as HomePageConfig['gallery']['sort'] })}><option value="newest">الأحدث</option><option value="price_asc">السعر من الأقل</option><option value="price_desc">السعر من الأعلى</option></select></label>
                  <label className="form-field"><span>عرض معرض المنتجات</span><select aria-label="عرض معرض المنتجات" value={gallery.width} onChange={e => patchGallery({ width: e.target.value as HomePageConfig['gallery']['width'] })}><option value="full">عرض كامل</option><option value="wide">واسع</option><option value="boxed">داخل المحتوى</option><option value="custom">مخصص</option></select></label>
                  {gallery.width === 'custom' && <label className="form-field"><span>عرض المعرض المخصص بالبكسل</span><input type="number" min={320} max={1920} value={gallery.customWidth} onChange={e => patchGallery({ customWidth: Number(e.target.value) })} /></label>}
                  {(['Mobile', 'Tablet', 'Desktop'] as const).map((device, index) => <label className="form-field" key={device}><span>{['أعمدة المعرض على الجوال', 'أعمدة المعرض على التابلت', 'أعمدة المعرض على الكمبيوتر'][index]}</span><input type="number" min={device === 'Desktop' ? 2 : 1} max={device === 'Mobile' ? 2 : device === 'Tablet' ? 4 : 6} value={gallery[`columns${device}`]} onChange={e => patchGallery({ [`columns${device}`]: Number(e.target.value) })} /></label>)}
                </div>
              </section>;
            })()}
            <fieldset className="customization-category-options"><legend>تواصل معنا — بيانات المنصة</legend><p className="muted">تظهر البيانات المفعّلة فقط في نافذة التواصل. أدخل البيانات المعتمدة للمنصة.</p>
            {(['phone', 'whatsapp', 'email'] as const).map(type => {
              const label = { phone: 'رقم الاتصال المباشر', whatsapp: 'رقم واتساب', email: 'البريد الإلكتروني' }[type];
              const channel = document.contact.channels?.find(item => item.type === type) ?? { type, value: '', enabled: false };
              const patch = (changes: Partial<PlatformContactChannel>) => setDocument(current => ({ ...current, contact: { ...current.contact, channels: [...(current.contact.channels ?? []).filter(item => item.type !== type), { ...channel, ...changes }] } }));
              return <div key={type}><label className="form-field"><span>{label}</span><input dir="ltr" type={type === 'email' ? 'email' : 'tel'} maxLength={200} value={channel.value} onChange={event => patch({ value: event.target.value })} /></label><label><input type="checkbox" checked={channel.enabled} onChange={event => patch({ enabled: event.target.checked })} />إظهار {label}</label></div>;
            })}</fieldset>
            <h2 className="customization-subheading">رسالة واتساب للاستفسار</h2>
            <fieldset className="customization-category-options"><legend>أزرار التصفية والزجاج السائل</legend>
              {([['textColor', 'لون نص التصفية'], ['iconColor', 'لون أيقونة التصفية'], ['glowColor', 'لون توهج التصفية']] as const).map(([key, label]) => <label className="form-field" key={key}><span>{label}</span><input type="color" aria-label={label} value={(document.filterButton ?? DEFAULT_FILTER_BUTTON)[key]} onChange={event => setDocument(current => ({ ...current, filterButton: { ...DEFAULT_FILTER_BUTTON, ...current.filterButton, [key]: event.target.value } }))} /></label>)}
              <label className="form-field"><span>عتامة الزجاج % (الأقل أكثر شفافية)</span><input aria-label="عتامة زجاج التصفية" type="number" min="0" max="75" value={(document.filterButton ?? DEFAULT_FILTER_BUTTON).glassOpacity} onChange={event => setDocument(current => ({ ...current, filterButton: { ...DEFAULT_FILTER_BUTTON, ...current.filterButton, glassOpacity: Number(event.target.value) } }))} /></label>
              <label><input type="checkbox" checked={(document.filterButton ?? DEFAULT_FILTER_BUTTON).effectsEnabled} onChange={event => setDocument(current => ({ ...current, filterButton: { ...DEFAULT_FILTER_BUTTON, ...current.filterButton, effectsEnabled: event.target.checked } }))} />تفعيل حركة وتوهج التصفية</label>
            </fieldset>
            <fieldset className="customization-category-options">
              <legend>حركة صور بطاقات المنتجات</legend>
              <p className="muted">تطبق على صور المنتجات في المتجر. الدوران يعمل عند استخدام الماوس؛ وتبقى الروابط واللمس كما هي.</p>
              {(() => {
                const motion = { ...DEFAULT_PRODUCT_IMAGE_MOTION, ...document.productImageMotion };
                const patch = (changes: Partial<ProductImageMotionConfig>) => setDocument(current => ({ ...current, productImageMotion: { ...DEFAULT_PRODUCT_IMAGE_MOTION, ...current.productImageMotion, ...changes } }));
                return <>
                  <label><input type="checkbox" checked={motion.enabled} onChange={event => patch({ enabled: event.target.checked })} />تفعيل حركة صور المنتجات</label>
                  <label className="form-field"><span>تأثير تبديل الصورة</span><select value={motion.effect} disabled={!motion.enabled} onChange={event => patch({ effect: event.target.value as ProductImageMotionConfig['effect'] })}><option value="fade">التلاشي</option><option value="flip">الدوران الأفقي 180°</option></select></label>
                  <label className="form-field"><span>اتجاه الدوران</span><select value={motion.direction} disabled={!motion.enabled || motion.effect !== 'flip'} onChange={event => patch({ direction: event.target.value as ProductImageMotionConfig['direction'] })}><option value="right">اليمين</option><option value="left">اليسار</option></select></label>
                  <label className="form-field"><span>سرعة الدوران</span><select value={motion.speed} disabled={!motion.enabled || motion.effect !== 'flip'} onChange={event => patch({ speed: event.target.value as ProductImageMotionConfig['speed'] })}><option value="slow">بطيئة (900 مللي ثانية)</option><option value="medium">متوسطة (650 مللي ثانية)</option><option value="fast">سريعة (400 مللي ثانية)</option></select></label>
                </>;
              })()}
            </fieldset>
            <label className="form-field"><span>قالب الرسالة الموحد</span><textarea dir="auto" maxLength={500} value={document.contact.whatsappTemplate} onChange={(event) => setDocument((current) => ({ ...current, contact: { ...current.contact, whatsappTemplate: event.target.value } }))} /></label>
            <p className="muted small">الحقول المسموح بها: {'{{productTitle}}'}, {'{{storeName}}'}, {'{{variant}}'}, {'{{note}}'}, {'{{productUrl}}'}. لا يتم إرسال الرسالة من المنصة؛ يفتح الرابط تطبيق واتساب للمستخدم.</p>
            <section id="customization-filters" className="customization-filter-note" aria-labelledby="customization-filters-title"><h2 id="customization-filters-title">الفلاتر والسمات</h2><p className="muted">تأتي خيارات فلاتر المتجر من السمات المفعلة في الكتالوج، حتى لا ينشر هذا المحرر خيارات لا تتوفر على المنتجات. إدارة تعريفات السمات وإسنادها للتصنيفات منفصلة عن تخصيص المظهر.</p><Link className="button button-outline button-compact" to="/admin/attributes" target="_blank" rel="noreferrer">فتح إدارة السمات في تبويب جديد</Link></section>
            <h2 className="customization-subheading" id="customization-home">أقسام الرئيسية</h2>
            <p className="muted">أضف أقساماً نصية أو بطاقات مهيكلة. لا يسمح بإدخال HTML أو سكربت.</p>
            <div className="customization-section-list">
              {document.sections.length === 0 && <p className="empty-state compact-empty">لا توجد أقسام مخصصة. أضف قسماً لمعاينته قبل النشر.</p>}
              {document.sections.map((section, index) => <article className="customization-section-item" key={section.id}>
                {section.type === 'hero' && document.sections.findIndex((item) => item.type === 'hero') === index && <span id="customization-hero" className="customization-anchor-target" />}
                {section.type === 'announcement-ticker' && document.sections.findIndex((item) => item.type === 'announcement-ticker') === index && <span id="customization-ticker" className="customization-anchor-target" />}
                {(section.type === 'category-grid' || section.type === 'category-carousel') && document.sections.findIndex((item) => item.type === 'category-grid' || item.type === 'category-carousel') === index && <span id="customization-categories" className="customization-anchor-target" />}
                {(section.type === 'promo-banner' || section.type === 'banner-carousel') && document.sections.findIndex((item) => item.type === 'promo-banner' || item.type === 'banner-carousel') === index && <span id="customization-banners" className="customization-anchor-target" />}
                {(['category-carousel', 'product-carousel', 'partner-carousel', 'banner-carousel'] as const).includes(section.type as 'category-carousel' | 'product-carousel' | 'partner-carousel' | 'banner-carousel') && document.sections.findIndex((item) => ['category-carousel', 'product-carousel', 'partner-carousel', 'banner-carousel'].includes(item.type)) === index && <span id="customization-carousels" className="customization-anchor-target" />}
                {section.type === 'product-carousel' && document.sections.findIndex((item) => item.type === 'product-carousel') === index && <span id="customization-products" className="customization-anchor-target" />}
                <div className="customization-section-heading"><strong>{index + 1}. {section.type === 'hero' ? 'واجهة رئيسية' : section.type === 'promo-banner' ? 'إعلان ترويجي' : section.type === 'category-grid' ? 'شبكة تصنيفات' : section.type === 'category-carousel' ? 'كروسيل تصنيفات' : section.type === 'product-carousel' ? 'كروسيل منتجات' : section.type === 'partner-carousel' ? 'كروسيل متاجر' : section.type === 'banner-carousel' ? 'كروسيل بنرات' : section.type === 'announcement-ticker' ? 'شريط إعلاني' : 'نص'}</strong><div className="customization-section-tools"><button className="text-button" type="button" aria-label="تحريك القسم لأعلى" disabled={index === 0} onClick={() => moveSection(index, -1)}>↑</button><button className="text-button" type="button" aria-label="تحريك القسم لأسفل" disabled={index === document.sections.length - 1} onClick={() => moveSection(index, 1)}>↓</button><button className="text-button" type="button" onClick={() => setDocument((current) => ({ ...current, sections: current.sections.filter((item) => item.id !== section.id) }))}>إزالة</button></div></div>
                <label className="form-field"><span>العنوان</span><input value={section.title} maxLength={120} onChange={(event) => updateSection(section.id, { title: event.target.value })} /></label>
                <div className="customization-section-layout-fields"><label className="form-field"><span>عرض القسم</span><select value={section.width} onChange={(event) => updateSection(section.id, { width: event.target.value as Section['width'] })}><option value="full">كامل الشاشة</option><option value="wide">ممتد</option><option value="boxed">مركزي</option><option value="custom">عرض مخصص</option></select></label>{section.width === 'custom' && <label className="form-field"><span>العرض المخصص · {section.customWidth}px</span><input type="range" min="320" max="1920" step="10" value={section.customWidth} onChange={(event) => updateSection(section.id, { customWidth: Number(event.target.value) })} /></label>}</div>
                {'body' in section && <label className="form-field"><span>النص</span><textarea value={section.body ?? ''} maxLength={section.type === 'text' ? 1200 : 500} onChange={(event) => updateSection(section.id, { body: event.target.value })} /></label>}
                {(section.type === 'hero' || section.type === 'promo-banner') && <>
                  {section.type === 'hero' ? <>
                    <label className="form-field"><span>إضافة صورة أو فيديو للهيرو</span><input type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm" disabled={busy || (section.mediaItems?.length ?? 0) >= 12} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadHeroMedia(section.id, file); event.currentTarget.value = ''; }} /><small>حتى 12 عنصراً؛ الصور حتى 5 ميغابايت والفيديو MP4/WebM حتى 40 ميغابايت.</small></label>
                    {section.image && <p className="muted">صورة محفوظة من إعداد سابق: <code dir="ltr">{section.image}</code></p>}
                    {section.mediaItems && section.mediaItems.length > 0 && <div className="customization-hero-media-list">{section.mediaItems.map((media, mediaIndex) => <div className="customization-hero-media-row" key={`${media.path}:${mediaIndex}`}>
                      {media.type === 'image' ? <img src={media.path} alt="" /> : <video src={media.path} poster={media.poster ?? undefined} muted controls playsInline />}
                      <div>{media.type === 'video' && <label className="form-field"><span>صورة Poster للفيديو (اختيارية)</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadHeroPoster(section.id, mediaIndex, file); event.currentTarget.value = ''; }} /></label>}{media.poster && <small className="muted">تم إعداد صورة Poster.</small>}<strong>{media.type === 'video' ? 'فيديو' : 'صورة'} {mediaIndex + 1}</strong><label className="form-field"><span>وصف بديل</span><input maxLength={160} value={media.alt} onChange={(event) => setDocument((current) => ({ ...current, sections: current.sections.map((item) => item.id === section.id && item.type === 'hero' ? { ...item, mediaItems: (item.mediaItems ?? []).map((entry, entryIndex) => entryIndex === mediaIndex ? { ...entry, alt: event.target.value } : entry) } : item) }))} /></label></div>
                      <button className="text-button" type="button" onClick={() => setDocument((current) => ({ ...current, sections: current.sections.map((item) => item.id === section.id && item.type === 'hero' ? { ...item, mediaItems: (item.mediaItems ?? []).filter((_, entryIndex) => entryIndex !== mediaIndex) } : item) }))}>إزالة</button>
                    </div>)}</div>}
                    <label className="form-field"><span>نمط عرض الهيرو</span><select value={section.heroMode ?? 'split'} onChange={(event) => updateSection(section.id, { heroMode: event.target.value as Section['heroMode'] })}><option value="split">مقسّم بجانب النص</option><option value="background">خلفية مع طبقة نص</option><option value="carousel">عارض متتابع</option></select></label>
                    <label className="checkbox-field"><input type="checkbox" checked={section.fullScreen ?? false} onChange={(event) => updateSection(section.id, { fullScreen: event.target.checked })} /><span>هيرو سينمائي بملء الشاشة (ألغِه لاستخدام الارتفاعات المحددة)</span></label>
                    {section.heroMode === 'carousel' && <label className="form-field"><span>زمن الانتقال بين الوسائط</span><select value={section.intervalSeconds ?? 8} onChange={(event) => updateSection(section.id, { intervalSeconds: Number(event.target.value) })}>{[3, 5, 7, 8, 12, 20, 30].map((seconds) => <option key={seconds} value={seconds}>{seconds} ثانية</option>)}</select></label>}
                    <div className="customization-settings-grid">
                      {([['heightDesktop', 'ارتفاع الهيرو — سطح المكتب', 300, 900], ['heightTablet', 'ارتفاع الهيرو — التابلت', 260, 800], ['heightMobile', 'ارتفاع الهيرو — الجوال', 240, 720], ['focalX', 'موضع التركيز الأفقي للصورة', 0, 100], ['focalY', 'موضع التركيز العمودي للصورة', 0, 100], ['overlayOpacity', 'تعتيم الصورة', 0, 90], ['titleSize', 'حجم العنوان', 24, 88]] as const).map(([key, label, min, max]) => <label className="form-field" key={key}><span>{label} · {section[key] ?? (key === 'heightDesktop' ? 620 : key === 'heightTablet' ? 480 : key === 'heightMobile' ? 380 : key === 'overlayOpacity' ? 48 : key === 'titleSize' ? 56 : 50)}{key.startsWith('height') || key === 'titleSize' ? 'px' : '%'}</span><input type="range" min={min} max={max} value={section[key] ?? (key === 'heightDesktop' ? 620 : key === 'heightTablet' ? 480 : key === 'heightMobile' ? 380 : key === 'overlayOpacity' ? 48 : key === 'titleSize' ? 56 : 50)} onChange={(event) => updateSection(section.id, { [key]: Number(event.target.value) })} /></label>)}
                      <label className="form-field"><span>لون نص الهيرو</span><select value={section.textTone ?? 'light'} onChange={(event) => updateSection(section.id, { textTone: event.target.value as Section['textTone'] })}><option value="light">فاتح</option><option value="dark">داكن</option></select></label>
                      <label className="form-field"><span>محاذاة المحتوى</span><select value={section.contentAlign ?? 'start'} onChange={(event) => updateSection(section.id, { contentAlign: event.target.value as Section['contentAlign'] })}><option value="start">بداية السطر</option><option value="center">وسط</option><option value="end">نهاية السطر</option></select></label>
                      <label className="form-field"><span>استدارة حواف الهيرو</span><select value={section.cornerRadius ?? '0px'} onChange={(event) => updateSection(section.id, { cornerRadius: event.target.value as Section['cornerRadius'] })}>{['0px', '8px', '16px', '24px'].map((radius) => <option key={radius} value={radius}>{radius}</option>)}</select></label>
                      <label className="checkbox-field"><input type="checkbox" checked={section.gradient ?? true} onChange={(event) => updateSection(section.id, { gradient: event.target.checked })} /><span>تدرج حماية للنص فوق الوسائط</span></label>
                    </div>
                  </> : <>
                    <label className="form-field"><span>صورة القسم (اختيارية)</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadImage(section.id, file); event.currentTarget.value = ''; }} /></label>
                    {section.image && <p className="muted">الصورة المرفوعة: <code dir="ltr">{section.image}</code></p>}
                  </>}
                  <label className="form-field"><span>نص الزر</span><input value={section.actionLabel ?? ''} maxLength={60} onChange={(event) => updateSection(section.id, { actionLabel: event.target.value })} /></label>
                  <label className="form-field"><span>مسار داخلي للزر</span><input dir="ltr" value={section.actionPath ?? ''} maxLength={300} placeholder="/products" onChange={(event) => updateSection(section.id, { actionPath: event.target.value || null })} /></label>
                  {section.type === 'promo-banner' && <fieldset className="customization-campaign-schedule"><legend>جدولة الحملة (اختيارية)</legend><div className="customization-settings-grid"><label className="form-field"><span>تبدأ في</span><input type="datetime-local" value={toLocalDateTimeInput(section.startsAt)} onChange={(event) => updateSection(section.id, { startsAt: fromLocalDateTimeInput(event.target.value) })} /></label><label className="form-field"><span>تنتهي في</span><input type="datetime-local" value={toLocalDateTimeInput(section.endsAt)} onChange={(event) => updateSection(section.id, { endsAt: fromLocalDateTimeInput(event.target.value) })} /></label></div><small className="muted">تُحفظ التواريخ بتوقيت UTC؛ البداية شاملة والنهاية غير شاملة. اترك الحقل فارغاً بلا حد زمني.</small></fieldset>}
                </>}
                {(section.type === 'category-grid' || section.type === 'category-carousel') && <fieldset className="customization-category-options"><legend>{section.type === 'category-carousel' ? 'تصنيفات الكروسيل' : 'التصنيفات الظاهرة'}</legend>{categories.map((category) => <label className="checkbox-field" key={category.id}><input type="checkbox" checked={section.categoryIds?.includes(category.id) ?? false} disabled={!(section.categoryIds?.includes(category.id) ?? false) && (section.categoryIds?.length ?? 0) >= 24} onChange={(event) => { const current = section.categoryIds ?? []; updateSection(section.id, { categoryIds: event.target.checked ? [...current, category.id] : current.filter((id) => id !== category.id) }); }} /><span>{category.name}</span></label>)}</fieldset>}
                {(section.type === 'category-carousel' || section.type === 'partner-carousel') && <label className="form-field"><span>عدد العناصر الأقصى</span><select value={section.limit ?? 12} onChange={(event) => updateSection(section.id, { limit: Number(event.target.value) })}>{[4, 8, 10, 12, 16, 24].map((limit) => <option key={limit} value={limit}>{limit}</option>)}</select></label>}
                {section.type === 'product-carousel' && <><label className="form-field"><span>قصر المنتجات على تصنيف (اختياري)</span><select value={section.categoryId ?? ''} onChange={(event) => updateSection(section.id, { categoryId: event.target.value || null })}><option value="">كل التصنيفات</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label className="form-field"><span>عدد المنتجات الأقصى</span><select value={section.limit ?? 8} onChange={(event) => updateSection(section.id, { limit: Number(event.target.value) })}>{[4, 8, 10, 12, 16, 24].map((limit) => <option key={limit} value={limit}>{limit}</option>)}</select></label></>}
                {section.type === 'banner-carousel' && <fieldset className="customization-category-options"><legend>عناصر البنر</legend>{(section.slides ?? []).map((slide, slideIndex) => <div className="customization-banner-slide" key={slide.id}><strong>بنر {slideIndex + 1}</strong><label className="form-field"><span>الصورة (اختيارية)</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadBannerImage(section.id, slide.id, file); event.currentTarget.value = ''; }} /></label>{slide.image && <img className="preview-section-image" src={slide.image} alt="" />}<label className="form-field"><span>العنوان</span><input maxLength={120} value={slide.title} onChange={(event) => updateBannerSlide(section.id, slide.id, { title: event.target.value })} /></label><label className="form-field"><span>النص</span><textarea maxLength={300} value={slide.body} onChange={(event) => updateBannerSlide(section.id, slide.id, { body: event.target.value })} /></label><label className="form-field"><span>نص الرابط</span><input maxLength={60} value={slide.actionLabel} onChange={(event) => updateBannerSlide(section.id, slide.id, { actionLabel: event.target.value })} /></label><label className="form-field"><span>مسار داخلي</span><input dir="ltr" maxLength={300} value={slide.actionPath ?? ''} onChange={(event) => updateBannerSlide(section.id, slide.id, { actionPath: event.target.value || null })} /></label><button className="text-button" type="button" disabled={(section.slides?.length ?? 0) <= 1} onClick={() => setDocument((current) => ({ ...current, sections: current.sections.map((item) => item.id === section.id && item.type === 'banner-carousel' ? { ...item, slides: (item.slides ?? []).filter((entry) => entry.id !== slide.id) } : item) }))}>إزالة البنر</button></div>)}<button type="button" className="button button-outline" disabled={(section.slides?.length ?? 0) >= 12} onClick={() => addBannerSlide(section.id)}>إضافة بنر</button></fieldset>}
                {section.type === 'category-carousel' && <label className="form-field"><span>حجم دوائر التصنيفات بالبكسل</span><input type="number" min={48} max={240} value={section.circleSize ?? 160} onChange={e => updateSection(section.id, { circleSize: Number(e.target.value) })} /></label>}
                {(['category-carousel', 'product-carousel', 'partner-carousel', 'banner-carousel'] as const).includes(section.type as 'category-carousel' | 'product-carousel' | 'partner-carousel' | 'banner-carousel') && <div className="customization-settings-grid"><label className="form-field"><span>العناصر الظاهرة معاً</span><select value={section.itemsPerView ?? (section.type === 'banner-carousel' ? '1' : '4')} onChange={(event) => updateSection(section.id, { itemsPerView: event.target.value })}>{(section.type === 'banner-carousel' ? ['1', '2', '3', '4'] : ['2', '3', '4', '5', '6']).map((count) => <option key={count} value={count}>{count}</option>)}</select></label><label className="form-field"><span>المسافة بين العناصر</span><select value={section.gap ?? '16'} onChange={(event) => updateSection(section.id, { gap: event.target.value })}>{['8', '12', '16', '20', '24'].map((gap) => <option key={gap} value={gap}>{gap} px</option>)}</select></label><label className="form-field"><span>سرعة الانتقال بالثواني</span><select value={section.intervalSeconds ?? 8} onChange={(event) => updateSection(section.id, { intervalSeconds: Number(event.target.value) })}>{[3, 5, 8, 10, 15, 20, 30].map((seconds) => <option key={seconds} value={seconds}>{seconds}</option>)}</select></label><label className="checkbox-field"><input type="checkbox" checked={section.autoplay ?? section.type === 'banner-carousel'} onChange={(event) => updateSection(section.id, { autoplay: event.target.checked })} /><span>تشغيل تلقائي (يتوقف مع تقليل الحركة أو التفاعل)</span></label></div>}
                {section.type === 'announcement-ticker' && <><label className="form-field"><span>سرعة الحركة</span><select value={section.speedSeconds ?? '20'} onChange={(event) => updateSection(section.id, { speedSeconds: event.target.value as Section['speedSeconds'] })}>{(['8', '12', '16', '20', '30', '45'] as const).map((seconds) => <option key={seconds} value={seconds}>{seconds} ثانية للدورة</option>)}</select></label><label className="checkbox-field"><input type="checkbox" checked={section.pauseOnHover ?? true} onChange={(event) => updateSection(section.id, { pauseOnHover: event.target.checked })} /><span>إيقاف الحركة عند مرور المؤشر</span></label></>}
                <label className="checkbox-field"><input type="checkbox" checked={section.enabled} onChange={(event) => updateSection(section.id, { enabled: event.target.checked })} /><span>إظهار في المعاينة والنشر</span></label>
              </article>)}
            </div>
            <div className="btn-row customization-actions customization-add-actions">{(['hero', 'promo-banner', 'category-grid', 'category-carousel', 'product-carousel', 'partner-carousel', 'banner-carousel', 'announcement-ticker', 'text'] as Section['type'][]).map((type) => <button className="button button-outline" type="button" key={type} onClick={() => addSection(type)} disabled={busy}>{type === 'hero' ? 'واجهة رئيسية' : type === 'promo-banner' ? 'إعلان' : type === 'category-grid' ? 'شبكة تصنيفات' : type === 'category-carousel' ? 'كروسيل تصنيفات' : type === 'product-carousel' ? 'كروسيل منتجات' : type === 'partner-carousel' ? 'كروسيل متاجر' : type === 'banner-carousel' ? 'كروسيل بنرات' : type === 'announcement-ticker' ? 'شريط إعلاني متحرك' : 'نص'}</button>)}</div>
            <div className="btn-row customization-actions"><button className="button button-outline" type="button" onClick={() => void saveDraft()} disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ كمسودة'}</button><button className="button" type="button" onClick={() => void publish()} disabled={busy}>{busy ? 'جارٍ النشر…' : 'حفظ ونشر'}</button></div>
          </section>

          <aside className="customization-preview-column">
            <section className="panel customization-preview" aria-label="معاينة المسودة">
              <div className="preview-toolbar"><span className="eyebrow">معاينة المسودة</span><label className="preview-viewport-control"><span>مقاس العرض</span><select aria-label="مقاس معاينة المسودة" value={previewViewport} onChange={(event) => setPreviewViewport(event.target.value as typeof previewViewport)}><option value="mobile">جوال · 390px</option><option value="tablet">لوحي · 768px</option><option value="desktop">سطح مكتب · 1200px</option></select></label><button className="button button-outline button-compact" type="button" onClick={() => setPreviewScrolled((value) => !value)}>معاينة {previewScrolled ? 'قبل' : 'بعد'} التمرير</button><span className={`preview-pill ${hasUnsavedChanges ? 'is-dirty' : ''}`}>{hasUnsavedChanges ? 'تعديلات غير محفوظة' : state?.draftRevision ? `مسودة محفوظة · ${state.draftRevision}` : `آخر منشور · ${state?.publishedRevision ?? 'افتراضي'}`}</span></div>
              <div className="customization-preview-viewport">
                <iframe ref={previewFrameRef} title="معاينة واجهة المتجر حسب مقاس الشاشة" sandbox="allow-same-origin" srcDoc="<!doctype html><html><head></head><body></body></html>" onLoad={initializePreviewFrame} style={{ width: previewWidth, height: previewHeight, border: 0, display: 'block' }} />
                {previewFrameDocument && createPortal(
                  <CustomizationProvider override={document}>
                    <DraftStorefrontPreview />
                  </CustomizationProvider>,
                  previewFrameDocument.body,
                )}
              </div>
            </section>
            <section className="panel customization-history"><h2>الإصدارات المنشورة</h2>{!state?.history.length ? <p className="muted">لا توجد إصدارات منشورة بعد.</p> : <ol>{state.history.map((item) => <li key={item.id}><span><strong>الإصدار {item.revision}</strong><small>{item.status === 'published' ? 'منشور حالياً' : 'إصدار سابق'}</small></span><button type="button" className="button button-outline button-compact" disabled={busy} onClick={() => void restore(item.id)}>استعادة كمسودة</button></li>)}</ol>}</section>
          </aside>
        </div>
      )}
    </div>
  );
}
