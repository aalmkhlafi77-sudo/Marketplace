import { describe, expect, it } from 'vitest';
import { formatMinor, formatNumber } from '../../web/src/lib/catalog';

describe('Arabic storefront number formatting', () => {
  it('uses Latin digits for counts while keeping Arabic locale conventions', () => {
    expect(formatNumber(1234)).toContain('1');
    expect(formatNumber(1234)).not.toMatch(/[٠-٩]/);
  });

  it('formats SAR prices with Latin digits and the selected currency', () => {
    const price = formatMinor(12_345, 'SAR');
    expect(price).toMatch(/123/);
    expect(price).toContain('ر.س');
    expect(price).not.toMatch(/[٠-٩]/);
  });
});
