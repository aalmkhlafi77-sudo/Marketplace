import { describe, expect, it } from 'vitest';
import { categoryBrowseHref, productSearchHref, safeInternalPath } from '../../web/src/lib/navigation';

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

  it('allows same-origin return paths but rejects external redirect forms', () => {
    expect(safeInternalPath('/admin?tab=stores')).toBe('/admin?tab=stores');
    expect(safeInternalPath('//evil.example')).toBe('/');
    expect(safeInternalPath('https://evil.example')).toBe('/');
    expect(safeInternalPath('/\\\\evil.example')).toBe('/');
    expect(safeInternalPath(null)).toBe('/');
  });
});
