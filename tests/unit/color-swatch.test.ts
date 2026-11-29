import { describe, expect, it } from 'vitest';
import { namedColorSwatch } from '../../web/src/lib/color-swatch';

describe('curated named-color swatches', () => {
  it('maps exact Arabic and English color labels without guessing', () => {
    expect(namedColorSwatch(' أبيض ')).toBe('#ffffff');
    expect(namedColorSwatch('WHITE')).toBe('#ffffff');
    expect(namedColorSwatch('كحلي')).toBe('#263957');
  });

  it('leaves arbitrary or composite color names as text-only', () => {
    expect(namedColorSwatch('')).toBeNull();
    expect(namedColorSwatch('أزرق / أبيض')).toBeNull();
    expect(namedColorSwatch('#ffffff')).toBeNull();
  });
});
