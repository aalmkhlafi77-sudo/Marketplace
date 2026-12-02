import { describe, expect, it } from 'vitest';
import { categoryAncestors, combinationKey, isAttributeInScope, productListReturnTo, variantCombinations, type CatalogAttribute } from '../../web/src/lib/vendor-product-model';
import { majorStringToMinorInt, minorIntToMajorString } from '../../web/src/lib/catalog';

describe('vendor editor boundaries', () => {
  it('previews Cartesian combinations before allocating and applies the server cap', () => {
    const axes = [{ attributeId: 'color', values: ['red', 'blue', 'red'] }, { attributeId: 'size', values: ['S', 'L'] }];
    const result = variantCombinations(axes, 4);
    expect(result.count).toBe(4); expect(result.combinations).toHaveLength(4);
    expect(new Set(result.combinations!.map(values => combinationKey(values))).size).toBe(4);
    expect(variantCombinations(axes, 3)).toEqual({ count: 4, combinations: null });
    expect(variantCombinations([], 20)).toEqual({ count: 0, combinations: [] });
    expect(variantCombinations([{ attributeId: 'empty', values: [] }], 20).combinations).toEqual([]);
  });
  it('compares axis order independently while preserving compound color labels', () => {
    const a = [{ attributeId: 'color', value: 'أسود / ذهبي' }, { attributeId: 'size', value: '80 × 150' }];
    expect(combinationKey(a)).toBe(combinationKey([...a].reverse()));
    expect(combinationKey(a)).not.toBe(combinationKey([{ attributeId: 'color', value: 'أسود' }, a[1]!]));
  });
  it('keeps category inheritance bounded even if malformed data contains a cycle', () => {
    const categories = [{ id: 'root', parentId: null, name: 'Root', slug: 'root' }, { id: 'child', parentId: 'root', name: 'Child', slug: 'child' }];
    const ancestors = categoryAncestors(categories, 'child'); expect([...ancestors]).toEqual(['child', 'root']);
    expect(isAttributeInScope({ categoryIds: ['root'] } as CatalogAttribute, ancestors)).toBe(true);
    expect(isAttributeInScope({ categoryIds: ['other'] } as CatalogAttribute, ancestors)).toBe(false);
    expect(categoryAncestors([{ ...categories[0]!, parentId: 'child' }, categories[1]!], 'child').size).toBe(2);
  });
  it('keeps filter return paths internal and converts decimal amounts exactly', () => {
    expect(productListReturnTo('/seller/products?q=SKU&offset=25')).toBe('/seller/products?q=SKU&offset=25');
    for (const value of ['//evil.test', '/seller/products/new', 'https://evil.test', '/seller/products#other']) expect(productListReturnTo(value)).toBe('/seller/products');
    expect(majorStringToMinorInt('١٢٣٫٤٥', 'SAR')).toBe('12345');
    expect(minorIntToMajorString('12345', 'SAR')).toBe('123.45');
    expect(majorStringToMinorInt('0.001', 'SAR')).toBeNull();
    expect(majorStringToMinorInt('-1', 'SAR')).toBeNull();
  });
});
