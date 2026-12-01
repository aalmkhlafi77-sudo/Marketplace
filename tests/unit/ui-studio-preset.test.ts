import { describe, expect, it } from 'vitest';
import { customizationDocumentSchema, DEFAULT_CUSTOMIZATION, sectionSchema } from '../../src/modules/customization/document.js';
import { applyUiStudioPreset } from '../../web/src/lib/ui-studio-preset.js';

function document() {
  const current = structuredClone(DEFAULT_CUSTOMIZATION);
  current.brandIdentity.businessName = 'السوق الحالي';
  current.brandIdentity.logoPath = '/uploads/storefront/existing.png';
  current.navigation.showStores = false;
  current.sections = [
    sectionSchema.parse({ id: '10000000-0000-4000-8000-000000000001', type: 'text', title: 'نص محفوظ', body: 'محتوى حقيقي محفوظ', enabled: true }),
    sectionSchema.parse({ id: '10000000-0000-4000-8000-000000000002', type: 'hero', title: 'الهوية الحالية', body: 'النص الحالي', image: '/uploads/storefront/hero.jpg', mediaItems: [{type:'image', path:'/uploads/storefront/hero.jpg', alt:'وصف محفوظ'}], enabled: true, actionLabel: 'تصفح', actionPath: '/products' }),
    sectionSchema.parse({ id: '10000000-0000-4000-8000-000000000003', type: 'announcement-ticker', title: 'إعلان', body: 'النص الحالي للإعلان', enabled: true }),
    sectionSchema.parse({ id: '10000000-0000-4000-8000-000000000004', type: 'product-carousel', title: 'كتالوج', categoryId: '10000000-0000-4000-8000-000000000009', limit: 8, enabled: false }),
  ];
  return current;
}

describe('UI Studio presentation preset', () => {
  it('is accepted by the persisted customization contract with cinematic opt-in', () => {
    const preset = applyUiStudioPreset(document());
    expect(customizationDocumentSchema.safeParse(preset).success).toBe(true);
    expect(preset.sections.find(s => s.type === 'hero')).toMatchObject({ fullScreen: true, intervalSeconds: 7 });
    expect(preset.sections.find(s => s.type === 'product-carousel')).toMatchObject({ limit: 10, enabled: false });
  });
  it('preserves business identity, managed media, content, links and category selection without mutating input', () => {
    const current = document(), before = structuredClone(current), preset = applyUiStudioPreset(current);
    expect(current).toEqual(before);
    expect(preset.brandIdentity.businessName).toBe(current.brandIdentity.businessName);
    expect(preset.brandIdentity.logoPath).toBe(current.brandIdentity.logoPath);
    expect(preset.navigation).toEqual(current.navigation);
    expect(preset.footer).toEqual(current.footer);
    expect(preset.contact).toEqual(current.contact);
    for (const original of current.sections) {
      const transformed = preset.sections.find(s => s.id === original.id)!;
      for (const key of ['id', 'type', 'enabled', 'title', 'body', 'image', 'mediaItems', 'actionPath', 'categoryId'] as const) {
        expect((transformed as Record<string, unknown>)[key]).toEqual((original as Record<string, unknown>)[key]);
      }
    }
    expect(preset.sections.map(s => s.id)).toEqual([current.sections[2]!.id, current.sections[1]!.id, current.sections[0]!.id, current.sections[3]!.id]);
  });
  it('keeps persisted legacy heights configurable and accepts saved full-screen choice', () => {
    const current = document();
    const legacy = current.sections.find(s => s.type === 'hero')!;
    expect(legacy).toMatchObject({ fullScreen: false, heightDesktop: 620 });
    const preset = applyUiStudioPreset(current);
    const hero = preset.sections.find(s => s.type === 'hero')!;
    if (hero.type === 'hero') { hero.fullScreen = false; hero.heightDesktop = 530; }
    expect(customizationDocumentSchema.parse(preset).sections.find(s => s.type === 'hero')).toMatchObject({ fullScreen: false, heightDesktop: 530 });
  });
  it('is idempotent and never adds data or sections when no active hero is present', () => {
    const current = document(); current.sections = current.sections.filter(s => s.type !== 'hero');
    const once = applyUiStudioPreset(current);
    expect(once.sections.map(s => s.id)).toEqual(current.sections.map(s => s.id));
    expect(applyUiStudioPreset(once)).toEqual(once);
  });
});
