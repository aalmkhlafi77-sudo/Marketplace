import { describe, expect, it } from 'vitest';
import { descendantCategoryIds, flattenCategoryTree, type CategoryTreeItem } from '../../web/src/lib/category-tree';

const items: CategoryTreeItem[] = [
  { id: 'child', parentId: 'root', name: 'فرعي', slug: 'child', position: 1 },
  { id: 'root', parentId: null, name: 'رئيسي', slug: 'root', position: 2 },
  { id: 'grandchild', parentId: 'child', name: 'أعمق', slug: 'grandchild', position: 0 },
  { id: 'other', parentId: null, name: 'آخر', slug: 'other', position: 1 },
];

describe('public category tree options', () => {
  it('returns categories parent-first with stable depth and sibling order', () => {
    expect(flattenCategoryTree(items).map(({ slug, depth }) => [slug, depth])).toEqual([
      ['other', 0],
      ['root', 0],
      ['child', 1],
      ['grandchild', 2],
    ]);
  });

  it('excludes a category and its full descendant subtree from parent choices', () => {
    expect([...descendantCategoryIds(items, 'child')].sort()).toEqual(['child', 'grandchild']);
  });

  it('keeps orphaned and cyclic legacy rows selectable without recursing forever', () => {
    const malformed: CategoryTreeItem[] = [
      { id: 'a', parentId: 'b', name: 'أ', slug: 'a' },
      { id: 'b', parentId: 'a', name: 'ب', slug: 'b' },
      { id: 'orphan', parentId: 'missing', name: 'يتيم', slug: 'orphan' },
    ];
    expect(flattenCategoryTree(malformed).map(({ slug }) => slug).sort()).toEqual(['a', 'b', 'orphan']);
  });
});
