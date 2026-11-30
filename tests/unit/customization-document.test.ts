import { describe, expect, it } from 'vitest';
import { customizationDocumentSchema, DEFAULT_CUSTOMIZATION } from '../../src/modules/customization/document.js';

const hero = { id: '2c63701d-1e29-49b4-bd4e-485b3d31a0d7', enabled: true, title: 'الرئيسية', type: 'hero', body: 'رسالة قصيرة', image: null, actionLabel: 'تصفح', actionPath: '/products' };

describe('customization document contract', () => {
  it('accepts only typed color tokens and known components', () => {
    const parsed = customizationDocumentSchema.parse({ ...DEFAULT_CUSTOMIZATION, sections: [hero] });
    expect(parsed.sections[0]?.width).toBe('full');
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [hero] }).success).toBe(true);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, tokens: { ...DEFAULT_CUSTOMIZATION.tokens, brand: 'red' } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, tokens: { ...DEFAULT_CUSTOMIZATION.tokens, brand: '#f0f0f0' } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [{ ...hero, type: 'arbitrary-html' }] }).success).toBe(false);
  });

  it('accepts managed mixed hero slides, poster art and safe responsive composition settings', () => {
    const multimediaHero = { ...hero, mediaItems: [{ type: 'video', path: '/uploads/storefront/hero.mp4', poster: '/uploads/storefront/poster.webp', alt: 'مشهد المتجر' }], heroMode: 'carousel', intervalSeconds: 5, heightDesktop: 740, focalX: 62, overlayOpacity: 56, textTone: 'light', titleSize: 64 };
    const parsed = customizationDocumentSchema.parse({ ...DEFAULT_CUSTOMIZATION, sections: [multimediaHero] });
    expect(parsed.sections[0]?.type === 'hero' && parsed.sections[0]).toMatchObject({ width: 'full', heightDesktop: 740, heightTablet: 480, heightMobile: 380, focalX: 62, focalY: 50, overlayOpacity: 56, textTone: 'light', titleSize: 64, cornerRadius: '0px', gradient: true });
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [{ ...multimediaHero, heightMobile: 1000 }] }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [{ ...multimediaHero, mediaItems: [{ type: 'video', path: '/uploads/storefront/hero.mp4', poster: '/uploads/../../secret.png', alt: '' }] }] }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [multimediaHero] }).success).toBe(true);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [{ ...multimediaHero, mediaItems: [{ type: 'video', path: '/uploads/storefront/hero.png', alt: '' }] }] }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [{ ...multimediaHero, intervalSeconds: 1 }] }).success).toBe(false);
  });

  it('validates carousel controls and managed banner slide links', () => {
    const categoryCarousel = { id: '7ac661f9-bb6c-447c-8d4e-3d79f31b892d', enabled: true, title: '', type: 'category-carousel', categoryIds: [], limit: 12, itemsPerView: '4', gap: '16', intervalSeconds: 8, autoplay: false };
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [categoryCarousel] }).success).toBe(true);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [{ ...categoryCarousel, itemsPerView: '99' }] }).success).toBe(false);
    const banner = { id: '7ac661f9-bb6c-447c-8d4e-3d79f31b892e', enabled: true, title: '', type: 'banner-carousel', slides: [{ id: '7ac661f9-bb6c-447c-8d4e-3d79f31b892f', enabled: true, image: '/uploads/storefront/banner.webp', title: 'عرض', body: '', actionLabel: 'تسوق', actionPath: '/products' }], itemsPerView: '1', gap: '16', intervalSeconds: 8, autoplay: true };
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [banner] }).success).toBe(true);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [{ ...banner, slides: [{ ...banner.slides[0], actionPath: '//evil.example' }] }] }).success).toBe(false);
  });

  it('defaults legacy promotion schedules and rejects invalid windows', () => {
    const promo = { id: '7ac661f9-bb6c-447c-8d4e-3d79f31b892d', enabled: true, title: 'حملة', type: 'promo-banner', body: '', image: null, actionLabel: '', actionPath: null };
    const parsed = customizationDocumentSchema.parse({ ...DEFAULT_CUSTOMIZATION, sections: [promo] });
    expect(parsed.sections[0]?.type === 'promo-banner' && parsed.sections[0].startsAt).toBeNull();
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, sections: [{ ...promo, startsAt: '2027-01-11T12:00:00.000Z', endsAt: '2027-01-10T12:00:00.000Z' }] }).success).toBe(false);
  });

  it('provides backwards-compatible brand defaults and validates managed brand media and contrast', () => {
    const { brandIdentity: _legacyField, ...legacy } = DEFAULT_CUSTOMIZATION;
    const parsed = customizationDocumentSchema.parse(legacy);
    expect(parsed.brandIdentity.businessName).toBe('Marketplace');
    expect(parsed.brandIdentity.logoPath).toBeNull();
    expect(parsed.brandIdentity.headerPosition).toBe('static');
    expect(parsed.brandIdentity.headerAppearance).toBe('solid');
    expect(parsed.brandIdentity.logoHeight).toBe(48);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, brandIdentity: { ...DEFAULT_CUSTOMIZATION.brandIdentity, headerBlur: 25 } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, brandIdentity: { ...DEFAULT_CUSTOMIZATION.brandIdentity, logoHeight: 120 } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, brandIdentity: { ...DEFAULT_CUSTOMIZATION.brandIdentity, headerOpacity: 101 } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, brandIdentity: { ...DEFAULT_CUSTOMIZATION.brandIdentity, headerOpacity: 0 } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, brandIdentity: { ...DEFAULT_CUSTOMIZATION.brandIdentity, headerZIndex: '999' } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, brandIdentity: { ...DEFAULT_CUSTOMIZATION.brandIdentity, headerScrolledBackground: '#ffffff', headerScrolledForeground: 'light' } }).success).toBe(false);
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
