import { describe, expect, it } from 'vitest';
import { majorToMinor, minorToMajor, slugFromTitle } from '../../web/src/lib/product-input';

describe('admin product input', () => {
  it('converts major currency amounts to integer minor units exactly', () => {
    expect(majorToMinor('125')).toBe(12500);
    expect(majorToMinor('125.5')).toBe(12550);
    expect(majorToMinor('125.50')).toBe(12550);
    expect(majorToMinor('0.05')).toBe(5);
    expect(minorToMajor(12550)).toBe('125.50');
  });

  it('rejects floating precision, malformed and out-of-range amounts', () => {
    expect(() => majorToMinor('1.234')).toThrow();
    expect(() => majorToMinor('-1.00')).toThrow();
    expect(() => majorToMinor('1e2')).toThrow();
    expect(() => majorToMinor('90000001.00')).toThrow();
    expect(() => minorToMajor(Number.MAX_SAFE_INTEGER + 1)).toThrow();
  });

  it('generates stable Latin slugs from Arabic product titles', () => {
    expect(slugFromTitle('سجادة الرحلة')).toBe('sjadh-alrhlh');
    expect(slugFromTitle('Linen Cover 2026')).toBe('linen-cover-2026');
  });
});
