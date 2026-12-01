/** Decimal-string conversion keeps catalog boundaries exact, without floating point rounding. */
const decimals: Record<string, number> = { KWD: 3, BHD: 3, OMR: 3, SAR: 2, AED: 2, QAR: 2, JOD: 2, EGP: 2, USD: 2, EUR: 2 };
export function majorStringToMinorInt(value: string, currency: string | null): string | null {
  const clean = value.trim().replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace('٫', '.');
  const places = decimals[currency ?? 'SAR'] ?? 2;
  if (!/^\d+(?:\.\d*)?$/.test(clean)) return null;
  const [whole, fraction = ''] = clean.split('.');
  if (fraction.length > places) return null;
  const result = BigInt(whole!) * (10n ** BigInt(places)) + BigInt(fraction.padEnd(places, '0'));
  return result <= BigInt(Number.MAX_SAFE_INTEGER) ? String(result) : null;
}
export function minorIntToMajorString(value: string, currency: string | null): string {
  if (!/^\d+$/.test(value.trim())) return '';
  const places = decimals[currency ?? 'SAR'] ?? 2;
  const clean = value.trim().padStart(places + 1, '0');
  return clean.slice(0, -places) + '.' + clean.slice(-places);
}
