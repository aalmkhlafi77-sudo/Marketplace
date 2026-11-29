/** URL builders shared by public search and live category navigation. */
export function productSearchHref(query: string): string {
  const normalized = query.trim();
  return normalized ? `/products?q=${encodeURIComponent(normalized)}` : '/products';
}

export function categoryBrowseHref(slug: string): string {
  return `/products?category=${encodeURIComponent(slug)}`;
}
