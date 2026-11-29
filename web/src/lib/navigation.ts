/** URL builders shared by public search and live category navigation. */
export function productSearchHref(query: string): string {
  const normalized = query.trim();
  return normalized ? `/products?q=${encodeURIComponent(normalized)}` : '/products';
}

export function categoryBrowseHref(slug: string): string {
  return `/products?category=${encodeURIComponent(slug)}`;
}

/** Accept only same-origin return paths; reject protocol-relative/backslash redirects. */
export function safeInternalPath(value: string | null): string {
  if (!value) return '/';
  try {
    const base = 'https://marketplace.invalid';
    const destination = new URL(value, base);
    if (destination.origin !== base) return '/';
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return '/';
  }
}
