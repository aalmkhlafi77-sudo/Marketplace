/** Shared catalog helpers: localized prices and inquiry deep-links (WA-01/02). */

const DECIMALS: Record<string, number> = {
  KWD: 3,
  BHD: 3,
  OMR: 3,
  SAR: 2,
  AED: 2,
  QAR: 2,
  JOD: 2,
  EGP: 2,
  USD: 2,
  EUR: 2,
};

export function formatMinor(value: number, currency: string | null): string {
  const decimals = DECIMALS[currency ?? 'SAR'] ?? 2;
  const amount = value / 10 ** decimals;
  if (currency && DECIMALS[currency]) {
    return new Intl.NumberFormat('ar-SA', {
      style: 'currency',
      currency,
      currencyDisplay: 'symbol',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(amount);
  }
  return new Intl.NumberFormat('ar-SA', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
}

export interface InquiryChannel {
  type: string;
  value: string;
}

export interface InquiryContext {
  productTitle: string;
  productSlug: string;
}

/**
 * Builds an external inquiry link from the store's public contact channels —
 * no server-side order, cart or stock side effect (WA-01/02).
 */
export function buildInquiryUrl(
  channels: InquiryChannel[],
  context: InquiryContext,
): string | null {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pageUrl = `${origin}/products/${context.productSlug}`;
  const text = `مرحباً، أستفسر عن «${context.productTitle}» — ${pageUrl}`;
  for (const ch of channels) {
    if (ch.type === 'whatsapp') {
      const digits = ch.value.replace(/\D/g, '');
      if (digits) {
        return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
      }
    }
    if (ch.type === 'email') {
      return `mailto:${ch.value}?subject=${encodeURIComponent(
        `استفسار: ${context.productTitle}`,
      )}&body=${encodeURIComponent(text)}`;
    }
    if (ch.type === 'phone') {
      return `tel:${ch.value}`;
    }
    if (ch.type === 'url') {
      return ch.value;
    }
  }
  return null;
}
