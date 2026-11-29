export interface CategoryTreeItem {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  position?: number;
}

export type CategoryTreeOption<T extends CategoryTreeItem = CategoryTreeItem> = T & { depth: number };

/** Return stable parent-first options, retaining orphaned/cyclic rows safely. */
export function flattenCategoryTree<T extends CategoryTreeItem>(items: T[]): CategoryTreeOption<T>[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const children = new Map<string | null, T[]>();
  for (const item of items) {
    const parentId = item.parentId && byId.has(item.parentId) ? item.parentId : null;
    const group = children.get(parentId) ?? [];
    group.push(item);
    children.set(parentId, group);
  }
  const compare = (a: T, b: T) =>
    (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name, 'ar') || a.id.localeCompare(b.id);
  for (const group of children.values()) group.sort(compare);

  const result: CategoryTreeOption<T>[] = [];
  const visited = new Set<string>();
  const visit = (item: T, depth: number) => {
    if (visited.has(item.id)) return;
    visited.add(item.id);
    result.push({ ...item, depth });
    for (const child of children.get(item.id) ?? []) visit(child, depth + 1);
  };
  for (const root of children.get(null) ?? []) visit(root, 0);
  // Keep malformed legacy rows selectable without allowing a cycle to recurse.
  for (const item of [...items].sort(compare)) visit(item, 0);
  return result;
}

export function descendantCategoryIds(items: CategoryTreeItem[], rootId: string): Set<string> {
  const descendants = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of items) {
      if (item.parentId && descendants.has(item.parentId) && !descendants.has(item.id)) {
        descendants.add(item.id);
        changed = true;
      }
    }
  }
  return descendants;
}
