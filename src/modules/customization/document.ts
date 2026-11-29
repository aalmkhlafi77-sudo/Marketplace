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
  font: z.enum(['system', 'noto-sans-arabic']),
});

const imageRef = z.string().trim().max(300).refine(
  (value) => value.startsWith('/uploads/storefront/') && !value.includes('..') && !value.includes('\\'),
  'image must reference a managed upload',
);
const safePath = z.string().trim().max(300).refine(
  (value) => value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !value.includes('..'),
  'link must be an internal path',
);
const sectionBase = { id: z.string().uuid(), enabled: z.boolean(), title: z.string().trim().max(120).default('') };

export const sectionSchema = z.discriminatedUnion('type', [
  z.object({ ...sectionBase, type: z.literal('hero'), body: z.string().trim().max(500), image: imageRef.nullable(), actionLabel: z.string().trim().max(60), actionPath: safePath.nullable() }),
  z.object({ ...sectionBase, type: z.literal('promo-banner'), body: z.string().trim().max(300), image: imageRef.nullable(), actionLabel: z.string().trim().max(60), actionPath: safePath.nullable() }),
  z.object({ ...sectionBase, type: z.literal('category-grid'), categoryIds: z.array(z.string().uuid()).max(24) }),
  z.object({ ...sectionBase, type: z.literal('product-carousel'), categoryId: z.string().uuid().nullable(), limit: z.number().int().min(1).max(24) }),
  z.object({ ...sectionBase, type: z.literal('text'), body: z.string().trim().max(1200) }),
]);

export const customizationDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  tokens: tokenSchema,
  sections: z.array(sectionSchema).max(20),
}).strict().superRefine((document, ctx) => {
  const ids = document.sections.map((section) => section.id);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', path: ['sections'], message: 'section ids must be unique' });
});

export type CustomizationDocument = z.infer<typeof customizationDocumentSchema>;

export const DEFAULT_CUSTOMIZATION: CustomizationDocument = {
  schemaVersion: 1,
  tokens: {
    brand: '#245b48', brandDark: '#183f33', accent: '#c38b55', surface: '#ffffff',
    surfaceSoft: '#f3f5f1', ink: '#202a25', muted: '#65736b', radius: '16px', font: 'system',
  },
  sections: [],
};

export function parseCustomizationDocument(input: unknown): CustomizationDocument {
  return customizationDocumentSchema.parse(input);
}
