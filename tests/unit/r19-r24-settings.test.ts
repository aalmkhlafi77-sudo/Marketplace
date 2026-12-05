import { describe, expect, it } from 'vitest';
import { customizationDocumentSchema, DEFAULT_CUSTOMIZATION } from '../../src/modules/customization/document.js';
import { platformContactSchema } from '../../src/modules/customization/platform-contact.js';
import { platformContactHref } from '../../web/src/lib/platform-contact.js';
describe('R22 and R24 validated settings', () => {
  it('upgrades existing documents with safe transparent defaults and no invented contacts', () => {
    const { filterButton: _removed, ...legacy } = DEFAULT_CUSTOMIZATION;
    const result = customizationDocumentSchema.parse({ ...legacy, contact: { whatsappTemplate: DEFAULT_CUSTOMIZATION.contact.whatsappTemplate } });
    expect(result.filterButton.glassOpacity).toBeLessThan(100);
    expect(result.contact.channels).toEqual([]);
  });
  it('rejects malformed, duplicate and enabled empty contacts and unsafe appearance values', () => {
    for (const value of ['javascript:alert(1)', 'bad@example\n.test', '']) expect(platformContactSchema.safeParse([{ type: 'email', value, enabled: true }]).success).toBe(false);
    expect(platformContactSchema.safeParse([{ type: 'phone', value: '+966500000111', enabled: true }, { type: 'phone', value: '', enabled: false }]).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, filterButton: { ...DEFAULT_CUSTOMIZATION.filterButton, glassOpacity: 100 } }).success).toBe(false);
    expect(customizationDocumentSchema.safeParse({ ...DEFAULT_CUSTOMIZATION, filterButton: { ...DEFAULT_CUSTOMIZATION.filterButton, glowColor: 'url(https://example.test)' } }).success).toBe(false);
  });
  it('builds direct action links from configured contacts', () => {
    expect(platformContactHref({ type: 'whatsapp', value: '00966 500 000 111', enabled: true })).toBe('https://wa.me/966500000111');
    expect(platformContactHref({ type: 'phone', value: '+966 500-000-111', enabled: true })).toBe('tel:+966500000111');
    expect(platformContactHref({ type: 'email', value: 'contact@example.test', enabled: true })).toBe('mailto:contact@example.test');
  });
});
