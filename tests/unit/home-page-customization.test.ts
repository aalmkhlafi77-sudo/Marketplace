import { describe, expect, it } from 'vitest';
import { DEFAULT_CUSTOMIZATION, parseCustomizationDocument } from '../../src/modules/customization/document.js';

describe('R15–R16 home page customization compatibility', () => {
  it('adds compatible defaults without deleting existing section configuration', () => {
    const { homePage: _homePage, ...legacy } = structuredClone(DEFAULT_CUSTOMIZATION);
    const parsed = parseCustomizationDocument(legacy);
    expect(parsed).toMatchObject({ homePage: {
      showPartnerStores: false, showCategoryDirectory: false,
      gallery: { enabled: true, title: 'معرض المنتجات', initialCount: 10, batchSize: 10, sort: 'newest', width: 'wide', columnsMobile: 2, columnsTablet: 3, columnsDesktop: 5 },
    } });
    expect(parsed.sections).toEqual(legacy.sections);
    expect(parsed.tokens).toEqual(legacy.tokens);
    expect(parsed.bottomNav).toEqual(legacy.bottomNav);
  });

  it('retains explicit visibility and gallery settings through JSON round trips', () => {
    const homePage = { showPartnerStores: true, showCategoryDirectory: true, gallery: { enabled: false, title: 'معرض مخصص', initialCount: 4, batchSize: 6, sort: 'price_asc', width: 'custom', customWidth: 1040, columnsMobile: 1, columnsTablet: 2, columnsDesktop: 4 } };
    const parsed = parseCustomizationDocument({ ...DEFAULT_CUSTOMIZATION, homePage });
    expect(parseCustomizationDocument(JSON.parse(JSON.stringify(parsed)))).toMatchObject({ homePage });
  });

  it.each([{ initialCount: 0 }, { batchSize: 101 }, { sort: 'untrusted' }, { columnsMobile: 8 }, { customWidth: 1 }])('rejects invalid gallery settings %j', patch => {
    expect(() => parseCustomizationDocument({ ...DEFAULT_CUSTOMIZATION, homePage: { gallery: patch } })).toThrow();
  });
});
