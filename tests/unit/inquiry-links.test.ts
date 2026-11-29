import { describe, expect, it } from 'vitest';
import { buildContactHref, buildInquiryUrl } from '../../web/src/lib/catalog';

const context = { productTitle: 'غطاء أزرق / مقاس كبير', productSlug: 'blue-cover' };

describe('direct-contact links', () => {
  it('builds a WhatsApp message with variant, note and product path encoded', () => {
    const url = buildInquiryUrl([
      { type: 'whatsapp', value: '+966 50 123 4567' },
      { type: 'email', value: 'shop@example.test' },
    ], context, 'هل يتوفر اليوم؟', 'whatsapp');
    expect(url).toMatch(/^https:\/\/wa\.me\/966501234567\?text=/);
    expect(decodeURIComponent(url!.split('text=')[1]!)).toContain('غطاء أزرق / مقاس كبير');
    expect(decodeURIComponent(url!.split('text=')[1]!)).toContain('هل يتوفر اليوم؟');
    expect(decodeURIComponent(url!.split('text=')[1]!)).toContain('/products/blue-cover');
  });

  it('uses the published WhatsApp template with store and selected variant context', () => {
    const url = buildInquiryUrl([{ type: 'whatsapp', value: '+966501234567' }], {
      productTitle: 'مصباح', productSlug: 'lamp', storeName: 'متجر الرياض', variantLabel: 'ذهبي — كبير',
    }, 'هل يتوفر؟', 'whatsapp', '{{productTitle}} | {{storeName}} | {{variant}} | {{note}} | {{productUrl}}');
    const message = decodeURIComponent(url!.split('text=')[1]!);
    expect(message).toContain('مصباح | متجر الرياض | الاختيار: ذهبي — كبير | ملاحظتي: هل يتوفر؟');
    expect(message).toContain('/products/lamp');
  });

  it('normalizes 00-prefixed WhatsApp numbers and keeps mail links encoded', () => {
    expect(buildContactHref({ type: 'whatsapp', value: '00 966 50 123 4567' })).toBe('https://wa.me/966501234567');
    expect(buildContactHref({ type: 'phone', value: '00 966 50 123 4567' })).toBe('tel:+966501234567');
  });

  it('supports explicit alternate channels and adds a mailto subject/body', () => {
    const url = buildInquiryUrl([
      { type: 'whatsapp', value: '+966501234567' },
      { type: 'email', value: 'shop@example.test' },
    ], context, '', 'email');
    expect(url).toMatch(/^mailto:shop@example\.test\?subject=/);
    expect(decodeURIComponent(url!.split('body=')[1]!)).toContain(context.productTitle);
  });

  it('creates safe direct contact links and rejects malformed/unsafe targets', () => {
    expect(buildContactHref({ type: 'phone', value: '+966 50 123 4567' })).toBe('tel:+966501234567');
    expect(buildContactHref({ type: 'email', value: 'shop@example.test' })).toBe('mailto:shop@example.test');
    expect(buildContactHref({ type: 'url', value: 'https://shop.example.test/contact' })).toBe('https://shop.example.test/contact');
    expect(buildContactHref({ type: 'url', value: 'javascript:alert(1)' })).toBeNull();
    expect(buildContactHref({ type: 'whatsapp', value: '123' })).toBeNull();
    expect(buildContactHref({ type: 'email', value: 'bad email' })).toBeNull();
  });
});
