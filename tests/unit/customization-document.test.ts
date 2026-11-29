import { describe, expect, it } from 'vitest';
import { customizationDocumentSchema, DEFAULT_CUSTOMIZATION } from '../../src/modules/customization/document.js';

const hero = { id: '2c63701d-1e29-49b4-bd4e-485b3d31a0d7', enabled: true, title: 'الرئيسية', type: 'hero', body: 'رسالة قصيرة', image: null, actionLabel: 'تصفح', actionPath: '/products' };

describe('customization document contract', () => {
  it('accepts only typed color tokens and known components', () => {
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [hero] }).success).toBe(true);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, tokens: { ...DEFAULT_CUSTOMIZATION.tokens, brand: 'red' } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, tokens: { ...DEFAULT_CUSTOMIZATION.tokens, brand: '#f0f0f0' } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [{ ...hero, type: 'arbitrary-html' }] }).success).toBe(false);
  });

  it('provides backwards-compatible brand defaults and validates managed brand media and contrast', () => {
    const { brandIdentity: _legacyField, ...legacy } = DEFAULT_CUSTOMIZATION;
    const parsed = customizationDocumentSchema.parse(legacy);
    expect(parsed.brandIdentity.businessName).toBe('Marketplace');
    expect(parsed.brandIdentity.logoPath).toBeNull();
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, brandIdentity: { ...DEFAULT_CUSTOMIZATION.brandIdentity, logoPath: '/uploads/../secret.png' } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, brandIdentity: { ...DEFAULT_CUSTOMIZATION.brandIdentity, headerBackground: '#ffffff', headerForeground: 'light' } }).success).toBe(false);
  });

  it('rejects external links, upload traversal and duplicate section identity', () => {
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [{ ...hero, actionPath: '//evil.example' }] }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, footer: { tagline: 'سوق', links: [{ label: 'خارجي', path: 'https://evil.example' }] } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, navigation: { ...DEFAULT_CUSTOMIZATION.navigation, rootLimit: 99 } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, contact: { whatsappTemplate: '{{unknownField}}' } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [{ ...hero, image: '/uploads/../secret.png' }] }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [hero, hero] }).success).toBe(false);
  });
});
