import { useId, useState } from 'react';
import type { Category } from '../lib/vendor-product-model';

export default function VendorCategoryTree({ categories, value, onChange }: { categories: Category[]; value: string; onChange: (value: string) => void }) {
  const group = useId();
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const matches = (category: Category, visited = new Set<string>()): boolean => {
    if (visited.has(category.id)) return false;
    const next = new Set(visited).add(category.id);
    return category.name.includes(query.trim()) || categories.some(child => child.parentId === category.id && matches(child, next));
  };
  function node(category: Category, ancestors: Set<string>) {
    if (ancestors.has(category.id) || !matches(category)) return null;
    const children = categories.filter(child => child.parentId === category.id);
    const open = Boolean(query.trim()) || !collapsed.has(category.id);
    return <li key={category.id} role="treeitem" aria-expanded={children.length ? open : undefined} aria-selected={value === category.id}>
      <div className="vendor-category-row">{children.length > 0 && <button type="button" aria-label={`${open ? 'طي' : 'فتح'} تصنيف ${category.name}`} onClick={() => setCollapsed(previous => { const next = new Set(previous); if (open) next.add(category.id); else next.delete(category.id); return next; })}>{open ? '−' : '+'}</button>}
        <label><input type="radio" name={group} checked={value === category.id} value={category.id} onChange={() => onChange(category.id)} />{category.name}</label>
      </div>
      {children.length > 0 && open && <ul role="group">{children.map(child => node(child, new Set(ancestors).add(category.id)))}</ul>}
    </li>;
  }
  const roots = categories.filter(category => !category.parentId || !categories.some(parent => parent.id === category.parentId));
  return <div className="vendor-category-tree"><label>البحث في التصنيفات<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    <label className="vendor-check"><input type="radio" name={group} checked={!value} onChange={() => onChange('')} />بدون تصنيف</label>
    <ul role="tree" aria-label="شجرة تصنيف المنتج">{roots.map(category => node(category, new Set()))}</ul>
    {query && !categories.some(category => category.name.includes(query.trim())) && <p>لا توجد تصنيفات مطابقة.</p>}
  </div>;
}
