/** Shared catalog helpers: localized prices and inquiry deep-links (WA-01/02/03/05). */

const DECIMALS: Record<string, number> = {
  KWD: 3, BHD: 3, OMR: 3, SAR: 2, AED: 2, QAR: 2, JOD: 2, EGP: 2, USD: 2, EUR: 2,
};

const NUMBER_LOCALE = 'ar-SA-u-nu-latn';

export function formatNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
  return new Intl.NumberFormat(NUMBER_LOCALE, options).format(value);
}

export function formatMinor(value: number, currency: string | null): string {
  const decimals = DECIMALS[currency ?? 'SAR'] ?? 2;
  const amount = value / 10 ** decimals;
  if (currency && DECIMALS[currency]) {
    return new Intl.NumberFormat(NUMBER_LOCALE, { style: 'currency', currency, currencyDisplay: 'symbol', minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(amount);
  }
  return new Intl.NumberFormat(NUMBER_LOCALE, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(amount);
}

export interface InquiryChannel { type: string; value: string }
export interface InquiryContext { productTitle: string; productSlug: string; productId?: string; variantId?: string; storeName?: string; variantLabel?: string }

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

function whatsappDigits(value: string): string {
  const digits = digitsOnly(value);
  return /^\s*00/.test(value) ? digits.slice(2) : digits;
}

function encodeMailtoAddress(value: string): string {
  const separator = value.lastIndexOf('@');
  return `${encodeURIComponent(value.slice(0, separator))}@${encodeURIComponent(value.slice(separator + 1))}`;
}

export function sanitizeSafeHttpUrl(value: string | null | undefined, allowMailto = false): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || /^(javascript|data|vbscript):/i.test(trimmed)) return null;
  if (allowMailto && /^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function buildContactHref(channel: InquiryChannel): string | null {
  if (channel.type === 'whatsapp') {
    const digits = whatsappDigits(channel.value);
    return digits.length >= 8 && digits.length <= 15 ? `https://wa.me/${digits}` : null;
  }
  if (channel.type === 'email' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(channel.value)) return `mailto:${encodeMailtoAddress(channel.value)}`;
  if (channel.type === 'phone') {
    const digits = digitsOnly(channel.value);
    if (digits.length < 7 || digits.length > 15) return null;
    const international = /^\s*\+/.test(channel.value) || /^\s*00/.test(channel.value);
    return `tel:${international ? `+${channel.value.trim().startsWith('00') ? digits.slice(2) : digits}` : digits}`;
  }
  if (channel.type === 'url') {
    try { const url = new URL(channel.value); if (url.protocol === 'https:') return url.toString(); } catch { /* malformed */ }
  }
  return null;
}

/**
 * Builds an external contact link only. A note is optional, bounded and encoded;
 * it never creates an order, reservation, inventory adjustment or finance event.
 */
export function buildInquiryUrl(
  channels: InquiryChannel[],
  context: InquiryContext,
  note = '',
  preferredType?: string,
  whatsappTemplate?: string,
): string | null {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pageUrl = `${origin}/products/${encodeURIComponent(context.productSlug)}`;
  const noteText = note.trim().slice(0, 500);
  const defaultMessage = [
    `مرحباً، أستفسر عن «${context.productTitle}» — ${pageUrl}`,
    context.variantLabel ? `الاختيار: ${context.variantLabel}` : '',
    noteText ? `ملاحظتي: ${noteText}` : '',
  ].filter(Boolean).join('\n');
  const values: Record<string, string> = {
    productTitle: context.productTitle,
    storeName: context.storeName ?? '',
    variant: context.variantLabel ? `الاختيار: ${context.variantLabel}` : '',
    note: noteText ? `ملاحظتي: ${noteText}` : '',
    productUrl: pageUrl,
  };
  const templateMessage = (whatsappTemplate ?? '').replace(/\{\{(productTitle|storeName|variant|note|productUrl)\}\}/g, (_match, token: string) => values[token] ?? '');
  const whatsappMessage = templateMessage.trim() || defaultMessage;
  const orderedChannels = preferredType ? channels.filter((channel) => channel.type === preferredType) : channels;
  for (const channel of orderedChannels) {
    if (channel.type === 'whatsapp') {
      const digits = whatsappDigits(channel.value);
      if (digits.length >= 8 && digits.length <= 15) return `https://wa.me/${digits}?text=${encodeURIComponent(whatsappMessage)}`;
    } else if (channel.type === 'email' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(channel.value)) {
      return `mailto:${encodeMailtoAddress(channel.value)}?subject=${encodeURIComponent(`استفسار: ${context.productTitle}`)}&body=${encodeURIComponent(defaultMessage)}`;
    } else if (channel.type === 'phone') {
      const digits = digitsOnly(channel.value);
      if (digits.length >= 7 && digits.length <= 15) {
        const international = /^\s*\+/.test(channel.value) || /^\s*00/.test(channel.value);
        return `tel:${international ? `+${channel.value.trim().startsWith('00') ? digits.slice(2) : digits}` : digits}`;
      }
    } else if (channel.type === 'url') {
      try {
        const url = new URL(channel.value);
        if (url.protocol === 'https:') return url.toString();
      } catch { /* Ignore malformed or unsafe public links. */ }
    }
  }
  return null;
}

// Reuse INT-03's exact decimal conversion for both UI-05 filter entry points.
export { majorStringToMinorInt, minorIntToMajorString } from './price-filter';
export function currencyLabel(currency: string | null): string { return !currency || currency === 'SAR' ? 'ر.س' : currency; }
