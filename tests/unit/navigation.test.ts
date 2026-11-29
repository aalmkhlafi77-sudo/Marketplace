import { describe, expect, it } from 'vitest';
import { categoryBrowseHref, productSearchHref } from '../../web/src/lib/navigation';

describe('public catalog navigation', () => {
  it('trims a search term and safely encodes Arabic in the shareable URL', () => {
    expect(productSearchHref('  سجادة صوف  ')).toBe('/products?q=%D8%B3%D8%AC%D8%A7%D8%AF%D8%A9%20%D8%B5%D9%88%D9%81');
  });

  it('routes an empty search to the public catalog without a blank query', () => {
    expect(productSearchHref('  ')).toBe('/products');
  });

  it('encodes a category slug as a URL parameter', () => {
    expect(categoryBrowseHref('home decor')).toBe('/products?category=home%20decor');
  });
});
