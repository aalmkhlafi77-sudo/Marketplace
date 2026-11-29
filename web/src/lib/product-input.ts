export function minorToMajor(minor: number): string {
  if (!Number.isSafeInteger(minor) || minor < 0) throw new Error('Invalid minor-unit amount.');
  const value = BigInt(minor);
  return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
}

/** Parse user-entered major currency units without binary floating point. */
export function majorToMinor(major: string): number {
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(major.trim());
  if (!match) throw new Error('أدخل السعر بصيغة صحيحة مثل 125.50، وبحد أقصى منزلتين عشريتين.');
  const whole = BigInt(match[1]!);
  const fraction = BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  const minor = whole * 100n + fraction;
  if (minor > 9_000_000_000n) throw new Error('السعر يتجاوز الحد الأعلى المسموح.');
  return Number(minor);
}

const arabicSlugMap: Record<string, string> = {
  ا: 'a', أ: 'a', إ: 'i', آ: 'a', ب: 'b', ت: 't', ث: 'th', ج: 'j', ح: 'h', خ: 'kh',
  د: 'd', ذ: 'th', ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's', ض: 'd', ط: 't', ظ: 'z',
  ع: 'a', غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h', و: 'w',
  ي: 'y', ى: 'a', ة: 'h', ؤ: 'w', ئ: 'y',
};

export function slugFromTitle(title: string): string {
  const transliterated = Array.from(title.toLowerCase()).map((char) => arabicSlugMap[char] ?? char).join('');
  return transliterated.normalize('NFKD')
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}
