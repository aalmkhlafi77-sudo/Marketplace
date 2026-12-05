import { z } from 'zod';
import { contactChannelSchema } from '../vendors/contact-channels.js';

export const platformContactSchema = z.array(z.object({
  type: z.enum(['phone', 'whatsapp', 'email']), value: z.string().trim().max(200), enabled: z.boolean(),
}).superRefine((channel, context) => {
  if ((channel.enabled || channel.value) && !contactChannelSchema.safeParse(channel).success)
    context.addIssue({ code: 'custom', path: ['value'], message: 'أدخل رقم اتصال أو عنوان بريد صحيحاً.' });
})).max(3).superRefine((channels, context) => {
  if (new Set(channels.map(channel => channel.type)).size !== channels.length)
    context.addIssue({ code: 'custom', message: 'لا تكرر وسيلة التواصل.' });
}).default([]);
export type PlatformContactChannel = z.infer<typeof platformContactSchema>[number];

