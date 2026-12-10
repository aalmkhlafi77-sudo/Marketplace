import { platformContactSchema } from './platform-contact.js';
import { z } from 'zod';
import { DEFAULT_FILTER_BUTTON } from './filter-button.js';
import { DEFAULT_PRODUCT_IMAGE_MOTION, PRODUCT_IMAGE_EFFECTS, PRODUCT_IMAGE_DIRECTIONS, PRODUCT_IMAGE_SPEEDS } from './product-image-motion.js';

const productImageMotionSchema = z.object({
  effect: z.enum(PRODUCT_IMAGE_EFFECTS).default(DEFAULT_PRODUCT_IMAGE_MOTION.effect),
  direction: z.enum(PRODUCT_IMAGE_DIRECTIONS).default(DEFAULT_PRODUCT_IMAGE_MOTION.direction),
  speed: z.enum(PRODUCT_IMAGE_SPEEDS).default(DEFAULT_PRODUCT_IMAGE_MOTION.speed),
  enabled: z.boolean().default(DEFAULT_PRODUCT_IMAGE_MOTION.enabled),
}).strict().default(DEFAULT_PRODUCT_IMAGE_MOTION);
import { DEFAULT_HOME_PAGE } from './home-page.js';

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const filterButtonSchema = z.object({
  textColor: color.default(DEFAULT_FILTER_BUTTON.textColor),
  iconColor: color.default(DEFAULT_FILTER_BUTTON.iconColor),
  glowColor: color.default(DEFAULT_FILTER_BUTTON.glowColor),
  glassOpacity: z.number().int().min(0).max(75).default(DEFAULT_FILTER_BUTTON.glassOpacity),
  effectsEnabled: z.boolean().default(true),
}).strict().default(DEFAULT_FILTER_BUTTON);
const tokenSchema = z.object({
  brand: color,
  brandDark: color,
  accent: color,
  surface: color,
  surfaceSoft: color,
  ink: color,
  muted: color,
  radius: z.enum(['8px', '12px', '16px', '20px']),
  spacing: z.enum(['12px', '16px', '20px', '24px']).default('16px'),
  contentWidth: z.enum(['1100px', '1200px', '1320px']).default('1200px'),
  font: z.enum(['system', 'noto-sans-arabic']),
});
const navigationSchema = z.object({
  showProducts: z.boolean().default(true),
  showStores: z.boolean().default(true),
  showCategories: z.boolean().default(true),
  megaMenu: z.boolean().default(true),
  rootLimit: z.number().int().min(1).max(12).default(8),
}).default({ showProducts: true, showStores: true, showCategories: true, megaMenu: true, rootLimit: 8 });
const footerSchema = z.object({
  tagline: z.string().trim().max(240).default('اكتشف منتجات المتاجر وتواصل معها مباشرة.'),
  links: z.array(z.object({ label: z.string().trim().min(1).max(60), path: z.string().trim().max(300).refine((value) => value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !value.includes('..')) })).max(8).default([]),
}).default({ tagline: 'اكتشف منتجات المتاجر وتواصل معها مباشرة.', links: [] });
const contactTemplateDefault = 'مرحباً، أستفسر عن {{productTitle}} في متجر {{storeName}}. {{variant}} {{note}} {{productUrl}}';
const contactSchema = z.object({
  channels: platformContactSchema,
  whatsappTemplate: z.string().trim().min(1).max(500).refine((value) => {
    const allowed = new Set(['productTitle', 'storeName', 'variant', 'note', 'productUrl']);
    const tokenPattern = /\{\{([^{}]+)\}\}/g;
    const tokens = [...value.matchAll(tokenPattern)];
    const remainder = value.replace(tokenPattern, '');
    return tokens.every((token) => allowed.has(token[1] ?? '')) && !remainder.includes('{{') && !remainder.includes('}}');
  }, 'template contains an unsupported placeholder').default(contactTemplateDefault),
}).default({ whatsappTemplate: contactTemplateDefault, channels: [] });

const managedMediaPath = z.string().trim().max(300).refine(
  (value) => value.startsWith('/uploads/storefront/') && !value.includes('..') && !value.includes('\\'),
  'media must reference a managed upload',
);
const imageRef = managedMediaPath.refine((value) => /\.(png|jpe?g|webp)$/i.test(value), 'image path must use an allowed image extension');
const videoRef = managedMediaPath.refine((value) => /\.(mp4|webm)$/i.test(value), 'video path must use MP4 or WebM');
const heroMediaSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('image'), path: imageRef, alt: z.string().trim().max(160).default('') }),
  z.object({ type: z.literal('video'), path: videoRef, poster: imageRef.nullable().default(null), alt: z.string().trim().max(160).default('') }),
]);
const brandIdentitySchema = z.object({
  businessName: z.string().trim().min(1).max(100).default('Marketplace'),
  logoPath: imageRef.nullable().default(null),
  iconPath: imageRef.nullable().default(null),
  headerBackground: color.default('#ffffff'),
  headerScrolledBackground: color.default('#ffffff'),
  headerOpacity: z.number().int().min(0).max(100).default(100),
  headerScrolledOpacity: z.number().int().min(0).max(100).default(100),
  headerForeground: z.enum(['dark', 'light']).default('dark'),
  headerScrolledForeground: z.enum(['dark', 'light']).default('dark'),
  headerPosition: z.enum(['static', 'sticky', 'fixed']).default('static'),
  headerAppearance: z.enum(['solid', 'transparent', 'glass']).default('solid'),
  headerBlur: z.number().int().min(0).max(24).default(12),
  logoHeight: z.number().int().min(24).max(96).default(48),
  headerZIndex: z.enum(['10', '20', '30', '50', '100']).default('30'),
  footerBackground: color.default('#183f33'),
  footerForeground: z.enum(['dark', 'light']).default('light'),
}).default({ businessName: 'Marketplace', logoPath: null, iconPath: null, headerBackground: '#ffffff', headerScrolledBackground: '#ffffff', headerOpacity: 100, headerScrolledOpacity: 100, headerForeground: 'dark', headerScrolledForeground: 'dark', headerPosition: 'static', headerAppearance: 'solid', headerBlur: 12, logoHeight: 48, headerZIndex: '30', footerBackground: '#183f33', footerForeground: 'light' });
const safePath = z.string().trim().max(300).refine(
  (value) => value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !value.includes('..'),
  'link must be an internal path',
);

export const bottomNavSchema = z.object({
  enabled: z.boolean().default(true),
  showLabels: z.boolean().default(true),
  backgroundColor: color.default('#0f241d'),
  backgroundOpacity: z.number().int().min(50).max(100).default(92),
  textColor: color.default('#d7e6df'),
  activeColor: color.default('#ffffff'),
  glowColor: color.default('#4fe3c1'),
  blur: z.number().int().min(0).max(24).default(16),
}).default({
  enabled: true,
  showLabels: true,
  backgroundColor: '#0f241d',
  backgroundOpacity: 92,
  textColor: '#d7e6df',
  activeColor: '#ffffff',
  glowColor: '#4fe3c1',
  blur: 16,
});

export const SOCIAL_PLATFORMS = [
  'whatsapp',
  'instagram',
  'x',
  'facebook',
  'tiktok',
  'snapchat',
  'youtube',
  'linkedin',
  'email',
] as const;

export const SOCIAL_PLACEMENTS = ['footer', 'about', 'header'] as const;

export function isSafeSocialUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return false;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return false;
  if (trimmed.startsWith('mailto:')) {
    return /^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const socialLinkItemSchema = z.object({
  id: z.string().uuid(),
  platform: z.enum(SOCIAL_PLATFORMS),
  label: z.string().trim().min(1).max(60),
  url: z.string().trim().min(5).max(400).refine(isSafeSocialUrl, 'url must be a valid https, http, or mailto link'),
  enabled: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(100).default(0),
  placements: z.array(z.enum(SOCIAL_PLACEMENTS)).min(1).max(3).default(['footer', 'about']),
});

export const ABOUT_SECTION_KEYS = [
  'hero',
  'intro',
  'vision_mission',
  'goals',
  'value',
  'how_it_works',
  'social',
  'cta',
] as const;

export const DEFAULT_ABOUT_PAGE = {
  title: 'من نحن',
  subtitle: 'منصة تجارة متعددة المتاجر تجمع المتاجر المحلية والحرفيين المعتمدين في مساحة واضحة للتصفح والتواصل المباشر.',
  coverImage: null as string | null,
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
  sectionOrder: [...ABOUT_SECTION_KEYS],
  hiddenSections: [] as Array<(typeof ABOUT_SECTION_KEYS)[number]>,
};

export const aboutPageSchema = z.object({
  title: z.string().trim().min(1).max(120).default(DEFAULT_ABOUT_PAGE.title),
  subtitle: z.string().trim().max(320).default(DEFAULT_ABOUT_PAGE.subtitle),
  coverImage: imageRef.nullable().default(null),
  introTitle: z.string().trim().max(120).default(DEFAULT_ABOUT_PAGE.introTitle),
  introBody: z.string().trim().max(1500).default(DEFAULT_ABOUT_PAGE.introBody),
  visionTitle: z.string().trim().max(100).default(DEFAULT_ABOUT_PAGE.visionTitle),
  visionBody: z.string().trim().max(600).default(DEFAULT_ABOUT_PAGE.visionBody),
  missionTitle: z.string().trim().max(100).default(DEFAULT_ABOUT_PAGE.missionTitle),
  missionBody: z.string().trim().max(600).default(DEFAULT_ABOUT_PAGE.missionBody),
  goals: z.array(z.string().trim().min(1).max(200)).max(8).default(DEFAULT_ABOUT_PAGE.goals),
  buyerValueTitle: z.string().trim().max(100).default(DEFAULT_ABOUT_PAGE.buyerValueTitle),
  buyerValueBody: z.string().trim().max(600).default(DEFAULT_ABOUT_PAGE.buyerValueBody),
  vendorValueTitle: z.string().trim().max(100).default(DEFAULT_ABOUT_PAGE.vendorValueTitle),
  vendorValueBody: z.string().trim().max(600).default(DEFAULT_ABOUT_PAGE.vendorValueBody),
  howItWorksSteps: z.array(z.object({
    title: z.string().trim().min(1).max(100),
    body: z.string().trim().min(1).max(300),
  })).max(6).default(DEFAULT_ABOUT_PAGE.howItWorksSteps),
  primaryCtaLabel: z.string().trim().max(60).default(DEFAULT_ABOUT_PAGE.primaryCtaLabel),
  primaryCtaPath: safePath.nullable().default(DEFAULT_ABOUT_PAGE.primaryCtaPath),
  secondaryCtaLabel: z.string().trim().max(60).default(DEFAULT_ABOUT_PAGE.secondaryCtaLabel),
  secondaryCtaPath: safePath.nullable().default(DEFAULT_ABOUT_PAGE.secondaryCtaPath),
  showContactLinks: z.boolean().default(true),
  sectionOrder: z.array(z.enum(ABOUT_SECTION_KEYS)).min(1).max(8).default([...ABOUT_SECTION_KEYS]),
  hiddenSections: z.array(z.enum(ABOUT_SECTION_KEYS)).max(8).default([]),
}).default(DEFAULT_ABOUT_PAGE);

const sectionBase = {
  id: z.string().uuid(),
  enabled: z.boolean(),
  title: z.string().trim().max(120).default(''),
  width: z.enum(['full', 'wide', 'boxed', 'custom']).default('wide'),
  customWidth: z.number().int().min(320).max(1920).default(1200),
};
const carouselGap = z.enum(['8', '12', '16', '20', '24']).default('16');
const carouselSlides = z.array(z.object({
  id: z.string().uuid(), enabled: z.boolean().default(true), image: imageRef.nullable().default(null),
  title: z.string().trim().max(120).default(''), body: z.string().trim().max(300).default(''),
  actionLabel: z.string().trim().max(60).default(''), actionPath: safePath.nullable().default(null),
})).min(1).max(12);

export const sectionSchema = z.discriminatedUnion('type', [
  z.object({ ...sectionBase, width: z.enum(['full', 'wide', 'boxed', 'custom']).default('full'), type: z.literal('hero'), body: z.string().trim().max(500), image: imageRef.nullable(), mediaItems: z.array(heroMediaSchema).max(12).default([]), heroMode: z.enum(['split', 'background', 'carousel']).default('split'), fullScreen: z.boolean().default(false), intervalSeconds: z.number().int().min(3).max(60).default(8), heightDesktop: z.number().int().min(300).max(900).default(620), heightTablet: z.number().int().min(260).max(800).default(480), heightMobile: z.number().int().min(240).max(720).default(380), focalX: z.number().int().min(0).max(100).default(50), focalY: z.number().int().min(0).max(100).default(50), overlayOpacity: z.number().int().min(0).max(90).default(48), textTone: z.enum(['light', 'dark']).default('light'), titleSize: z.number().int().min(24).max(88).default(56), contentAlign: z.enum(['start', 'center', 'end']).default('start'), cornerRadius: z.enum(['0px', '8px', '16px', '24px']).default('0px'), gradient: z.boolean().default(true), actionLabel: z.string().trim().max(60), actionPath: safePath.nullable() }),
  z.object({ ...sectionBase, type: z.literal('promo-banner'), body: z.string().trim().max(300), image: imageRef.nullable(), actionLabel: z.string().trim().max(60), actionPath: safePath.nullable(), startsAt: z.string().datetime({ offset: true }).nullable().default(null), endsAt: z.string().datetime({ offset: true }).nullable().default(null) }),
  z.object({ ...sectionBase, type: z.literal('category-grid'), categoryIds: z.array(z.string().uuid()).max(24) }),
  z.object({ ...sectionBase, type: z.literal('category-carousel'), circleSize: z.number().int().min(48).max(240).default(160), categoryIds: z.array(z.string().uuid()).max(24), limit: z.number().int().min(2).max(24).default(12), itemsPerView: z.enum(['2', '3', '4', '5', '6']).default('4'), gap: carouselGap, intervalSeconds: z.number().int().min(3).max(60).default(8), autoplay: z.boolean().default(false) }),
  z.object({ ...sectionBase, type: z.literal('product-carousel'), categoryId: z.string().uuid().nullable(), limit: z.number().int().min(1).max(24), itemsPerView: z.enum(['2', '3', '4', '5', '6']).default('4'), gap: carouselGap, intervalSeconds: z.number().int().min(3).max(60).default(8), autoplay: z.boolean().default(false) }),
  z.object({ ...sectionBase, type: z.literal('partner-carousel'), limit: z.number().int().min(2).max(24).default(12), itemsPerView: z.enum(['2', '3', '4', '5', '6']).default('4'), gap: carouselGap, intervalSeconds: z.number().int().min(3).max(60).default(10), autoplay: z.boolean().default(false) }),
  z.object({ ...sectionBase, type: z.literal('banner-carousel'), slides: carouselSlides, itemsPerView: z.enum(['1', '2', '3', '4']).default('1'), gap: carouselGap, intervalSeconds: z.number().int().min(3).max(60).default(8), autoplay: z.boolean().default(true) }),
  z.object({ ...sectionBase, type: z.literal('announcement-ticker'), body: z.string().trim().min(1).max(300), speedSeconds: z.enum(['8', '12', '16', '20', '30', '45']).default('20'), pauseOnHover: z.boolean().default(true) }),
  z.object({ ...sectionBase, type: z.literal('text'), body: z.string().trim().max(1200) }),
]).superRefine((section, ctx) => {
  if (section.type === 'promo-banner' && section.startsAt && section.endsAt && Date.parse(section.startsAt) >= Date.parse(section.endsAt)) {
    ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'campaign end must be after its start' });
  }
});

function linearChannel(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}
function relativeLuminance(hex: string): number {
  const red = linearChannel(Number.parseInt(hex.slice(1, 3), 16));
  const green = linearChannel(Number.parseInt(hex.slice(3, 5), 16));
  const blue = linearChannel(Number.parseInt(hex.slice(5, 7), 16));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
function contrastRatio(first: string, second: string): number {
  const values = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  return ((values[0] ?? 0) + 0.05) / ((values[1] ?? 0) + 0.05);
}
function compositeHex(foreground: string, background: string, opacity: number): string {
  const alpha = opacity / 100;
  const channels = [1, 3, 5].map((index) => {
    const top = Number.parseInt(foreground.slice(index, index + 2), 16);
    const bottom = Number.parseInt(background.slice(index, index + 2), 16);
    return Math.round(top * alpha + bottom * (1 - alpha)).toString(16).padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

export const homePageSchema = z.object({
  showPartnerStores: z.boolean().default(false),
  showCategoryDirectory: z.boolean().default(false),
  gallery: z.object({
    enabled: z.boolean().default(true),
    title: z.string().trim().min(1).max(120).default('معرض المنتجات'),
    initialCount: z.number().int().min(1).max(24).default(10),
    batchSize: z.number().int().min(1).max(24).default(10),
    sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
    width: z.enum(['full', 'wide', 'boxed', 'custom']).default('wide'),
    customWidth: z.number().int().min(320).max(1920).default(1200),
    columnsMobile: z.number().int().min(1).max(2).default(2),
    columnsTablet: z.number().int().min(1).max(4).default(3),
    columnsDesktop: z.number().int().min(2).max(6).default(5),
  }).strict().default(DEFAULT_HOME_PAGE.gallery),
}).strict().default(DEFAULT_HOME_PAGE);

export const customizationDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  tokens: tokenSchema,
  brandIdentity: brandIdentitySchema,
  navigation: navigationSchema,
  footer: footerSchema,
  contact: contactSchema,
  bottomNav: bottomNavSchema,
  filterButton: filterButtonSchema,
  productImageMotion: productImageMotionSchema,
  socialLinks: z.array(socialLinkItemSchema).max(15).default([]),
  aboutPage: aboutPageSchema,
  homePage: homePageSchema,
  sections: z.array(sectionSchema).max(20),
}).strict().superRefine((document, ctx) => {
  const ids = document.sections.map((section) => section.id);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', path: ['sections'], message: 'section ids must be unique' });
  for (const [key, colorVal] of [['ink', document.tokens.ink], ['muted', document.tokens.muted], ['brand', document.tokens.brand], ['brandDark', document.tokens.brandDark]] as const) {
    if (contrastRatio(colorVal, document.tokens.surface) < 4.5) {
      ctx.addIssue({ code: 'custom', path: ['tokens', key], message: 'color contrast against the surface must be at least 4.5:1' });
    }
  }
  for (const [key, background, opacity, foreground, issueKey] of [
    ['header', document.brandIdentity.headerBackground, document.brandIdentity.headerOpacity, document.brandIdentity.headerForeground, 'headerForeground'],
    ['headerScrolled', document.brandIdentity.headerScrolledBackground, document.brandIdentity.headerScrolledOpacity, document.brandIdentity.headerScrolledForeground, 'headerScrolledForeground'],
    ['footer', document.brandIdentity.footerBackground, 100, document.brandIdentity.footerForeground, 'footerForeground'],
  ] as const) {
    const textColor = foreground === 'light' ? '#ffffff' : '#202a25';
    const worstCaseContrast = ['#000000', '#ffffff'].reduce((minimum, backdrop) => Math.min(minimum, contrastRatio(compositeHex(background, backdrop, opacity), textColor)), Number.POSITIVE_INFINITY);
    if (worstCaseContrast < 4.5) {
      ctx.addIssue({ code: 'custom', path: ['brandIdentity', issueKey], message: `${key} text must keep 4.5:1 contrast over light and dark content at the selected opacity` });
    }
  }
  const bottomWorstContrast = ['#000000', '#ffffff'].reduce(
    (minimum, backdrop) => Math.min(minimum, contrastRatio(compositeHex(document.bottomNav.backgroundColor, backdrop, document.bottomNav.backgroundOpacity), document.bottomNav.activeColor)),
    Number.POSITIVE_INFINITY,
  );
  if (bottomWorstContrast < 4.5) {
    ctx.addIssue({ code: 'custom', path: ['bottomNav', 'activeColor'], message: 'bottomNav activeColor must keep 4.5:1 contrast against bottomNav backgroundColor' });
  }
});

export type CustomizationDocument = z.infer<typeof customizationDocumentSchema>;

export const DEFAULT_CUSTOMIZATION: CustomizationDocument = {
  schemaVersion: 1,
  tokens: {
    brand: '#245b48', brandDark: '#183f33', accent: '#c38b55', surface: '#ffffff',
    surfaceSoft: '#f3f5f1', ink: '#202a25', muted: '#65736b', radius: '16px', spacing: '16px', contentWidth: '1200px', font: 'system',
  },
  brandIdentity: { businessName: 'Marketplace', logoPath: null, iconPath: null, headerBackground: '#ffffff', headerScrolledBackground: '#ffffff', headerOpacity: 100, headerScrolledOpacity: 100, headerForeground: 'dark', headerScrolledForeground: 'dark', headerPosition: 'static', headerAppearance: 'solid', headerBlur: 12, logoHeight: 48, headerZIndex: '30', footerBackground: '#183f33', footerForeground: 'light' },
  navigation: { showProducts: true, showStores: true, showCategories: true, megaMenu: true, rootLimit: 8 },
  footer: { tagline: 'اكتشف منتجات المتاجر وتواصل معها مباشرة.', links: [] },
  contact: { whatsappTemplate: contactTemplateDefault, channels: [] },
  filterButton: DEFAULT_FILTER_BUTTON,
  productImageMotion: DEFAULT_PRODUCT_IMAGE_MOTION,
  bottomNav: {
    enabled: true,
    showLabels: true,
    backgroundColor: '#0f241d',
    backgroundOpacity: 92,
    textColor: '#d7e6df',
    activeColor: '#ffffff',
    glowColor: '#4fe3c1',
    blur: 16,
  },
  socialLinks: [],
  aboutPage: DEFAULT_ABOUT_PAGE,
  homePage: DEFAULT_HOME_PAGE,
  sections: [],
};

export function parseCustomizationDocument(input: unknown): CustomizationDocument {
  return customizationDocumentSchema.parse(input);
}
