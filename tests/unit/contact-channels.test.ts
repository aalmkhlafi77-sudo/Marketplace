import { describe, expect, it } from 'vitest';
import {
  contactChannelsSchema,
  optionalPhoneValueSchema,
  optionalWhatsappValueSchema,
} from '../../src/modules/vendors/contact-channels.js';

describe('direct-contact channel validation', () => {
  it('accepts bounded international, local, and safe public channel values', () => {
    expect(contactChannelsSchema.safeParse([
      { type: 'whatsapp', value: '+966 50 123 4567' },
      { type: 'phone', value: '00 966 (11) 234-5678' },
      { type: 'phone', value: '011 234 5678' },
      { type: 'email', value: 'shop@example.test' },
      { type: 'url', value: 'https://shop.example.test/contact' },
    ]).success).toBe(true);
    expect(optionalPhoneValueSchema.safeParse('').success).toBe(true);
    expect(optionalWhatsappValueSchema.safeParse('+966501234567').success).toBe(true);
  });

  it('rejects invalid dial strings, malformed email, and unsafe or credentialed URLs', () => {
    for (const value of ['123', 'not-a-number', '+1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6']) {
      expect(contactChannelsSchema.safeParse([{ type: 'whatsapp', value }]).success).toBe(false);
    }
    expect(contactChannelsSchema.safeParse([{ type: 'phone', value: 'call me' }]).success).toBe(false);
    expect(contactChannelsSchema.safeParse([{ type: 'email', value: 'bad email' }]).success).toBe(false);
    expect(contactChannelsSchema.safeParse([{ type: 'url', value: 'javascript:alert(1)' }]).success).toBe(false);
    expect(contactChannelsSchema.safeParse([{ type: 'url', value: 'https://user:password@shop.example.test' }]).success).toBe(false);
    expect(optionalPhoneValueSchema.safeParse('not-a-phone').success).toBe(false);
    expect(optionalWhatsappValueSchema.safeParse('123').success).toBe(false);
  });
});
