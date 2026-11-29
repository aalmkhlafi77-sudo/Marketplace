import { z } from 'zod';

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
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
  whatsappTemplate: z.string().trim().min(1).max(500).refine((value) => {
    const allowed = new Set(['productTitle', 'storeName', 'variant', 'note', 'productUrl']);
    const tokenPattern = /\{\{([^{}]+)\}\}/g;
    const tokens = [...value.matchAll(tokenPattern)];
    const remainder = value.replace(tokenPattern, '');
    return tokens.every((token) => allowed.has(token[1] ?? '')) && !remainder.includes('{{') && !remainder.includes('}}');
  }, 'template contains an unsupported placeholder').default(contactTemplateDefault),
}).default({ whatsappTemplate: contactTemplateDefault });

const imageRef = z.string().trim().max(300).refine(
  (value) => value.startsWith('/uploads/storefront/') && !value.includes('..') && !value.includes('\\'),
  'image must reference a managed upload',
);
const brandIdentitySchema = z.object({
  businessName: z.string().trim().min(1).max(100).default('Marketplace'),
  logoPath: imageRef.nullable().default(null),
  iconPath: imageRef.nullable().default(null),
  headerBackground: color.default('#ffffff'),
  headerForeground: z.enum(['dark', 'light']).default('dark'),
  footerBackground: color.default('#183f33'),
  footerForeground: z.enum(['dark', 'light']).default('light'),
}).default({ businessName: 'Marketplace', logoPath: null, iconPath: null, headerBackground: '#ffffff', headerForeground: 'dark', footerBackground: '#183f33', footerForeground: 'light' });
const safePath = z.string().trim().max(300).refine(
  (value) => value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !value.includes('..'),
  'link must be an internal path',
);
const sectionBase = { id: z.string().uuid(), enabled: z.boolean(), title: z.string().trim().max(120).default('') };

export const sectionSchema = z.discriminatedUnion('type', [
  z.object({ ...sectionBase, type: z.literal('hero'), body: z.string().trim().max(500), image: imageRef.nullable(), actionLabel: z.string().trim().max(60), actionPath: safePath.nullable() }),
  z.object({ ...sectionBase, type: z.literal('promo-banner'), body: z.string().trim().max(300), image: imageRef.nullable(), actionLabel: z.string().trim().max(60), actionPath: safePath.nullable(), startsAt: z.string().datetime({ offset: true }).nullable().default(null), endsAt: z.string().datetime({ offset: true }).nullable().default(null) }),
  z.object({ ...sectionBase, type: z.literal('category-grid'), categoryIds: z.array(z.string().uuid()).max(24) }),
  z.object({ ...sectionBase, type: z.literal('product-carousel'), categoryId: z.string().uuid().nullable(), limit: z.number().int().min(1).max(24) }),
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

export const customizationDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  tokens: tokenSchema,
  brandIdentity: brandIdentitySchema,
  navigation: navigationSchema,
  footer: footerSchema,
  contact: contactSchema,
  sections: z.array(sectionSchema).max(20),
}).strict().superRefine((document, ctx) => {
  const ids = document.sections.map((section) => section.id);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', path: ['sections'], message: 'section ids must be unique' });
  for (const [key, color] of [['ink', document.tokens.ink], ['muted', document.tokens.muted], ['brand', document.tokens.brand], ['brandDark', document.tokens.brandDark]] as const) {
    if (contrastRatio(color, document.tokens.surface) < 4.5) {
      ctx.addIssue({ code: 'custom', path: ['tokens', key], message: 'color contrast against the surface must be at least 4.5:1' });
    }
  }
  for (const [key, background, foreground] of [
    ['header', document.brandIdentity.headerBackground, document.brandIdentity.headerForeground],
    ['footer', document.brandIdentity.footerBackground, document.brandIdentity.footerForeground],
  ] as const) {
    const textColor = foreground === 'light' ? '#ffffff' : '#202a25';
    if (contrastRatio(background, textColor) < 4.5) {
      ctx.addIssue({ code: 'custom', path: ['brandIdentity', `${key}Foreground`], message: `${key} text/background contrast must be at least 4.5:1` });
    }
  }
});

export type CustomizationDocument = z.infer<typeof customizationDocumentSchema>;

export const DEFAULT_CUSTOMIZATION: CustomizationDocument = {
  schemaVersion: 1,
  tokens: {
    brand: '#245b48', brandDark: '#183f33', accent: '#c38b55', surface: '#ffffff',
    surfaceSoft: '#f3f5f1', ink: '#202a25', muted: '#65736b', radius: '16px', spacing: '16px', contentWidth: '1200px', font: 'system',
  },
  brandIdentity: { businessName: 'Marketplace', logoPath: null, iconPath: null, headerBackground: '#ffffff', headerForeground: 'dark', footerBackground: '#183f33', footerForeground: 'light' },
  navigation: { showProducts: true, showStores: true, showCategories: true, megaMenu: true, rootLimit: 8 },
  footer: { tagline: 'اكتشف منتجات المتاجر وتواصل معها مباشرة.', links: [] },
  contact: { whatsappTemplate: contactTemplateDefault },
  sections: [],
};

export function parseCustomizationDocument(input: unknown): CustomizationDocument {
  return customizationDocumentSchema.parse(input);
}
