import { z } from 'zod';

const PHONE_FORMAT = /^(?:\+|00)?[\d\s().-]+$/;

function validateDialString(value: string, minimumDigits: number, ctx: z.RefinementCtx) {
  const digits = value.replace(/\D/g, '');
  if (!PHONE_FORMAT.test(value) || digits.length < minimumDigits || digits.length > 15) {
    ctx.addIssue({ code: 'custom', message: `must contain ${minimumDigits} to 15 digits in a phone-number format` });
  }
}

export const phoneValueSchema = z.string().trim().min(1).max(200).superRefine((value, ctx) => {
  validateDialString(value, 7, ctx);
});

export const whatsappValueSchema = z.string().trim().min(1).max(200).superRefine((value, ctx) => {
  validateDialString(value, 8, ctx);
});

const emailValueSchema = z.string().trim().email().max(200);
const httpsValueSchema = z.string().trim().min(1).max(200).superRefine((value, ctx) => {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) throw new Error('unsafe URL');
  } catch {
    ctx.addIssue({ code: 'custom', message: 'must be a valid HTTPS URL without credentials' });
  }
});

export const contactChannelSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('whatsapp'), value: whatsappValueSchema }),
  z.object({ type: z.literal('phone'), value: phoneValueSchema }),
  z.object({ type: z.literal('email'), value: emailValueSchema }),
  z.object({ type: z.literal('url'), value: httpsValueSchema }),
]);

export const contactChannelsSchema = z.array(contactChannelSchema).max(5);

export const optionalPhoneValueSchema = z.union([z.literal(''), phoneValueSchema]);
export const optionalWhatsappValueSchema = z.union([z.literal(''), whatsappValueSchema]);
