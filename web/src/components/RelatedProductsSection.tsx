import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import ProductCard, { type ProductListItem } from './ProductCard';

export default function RelatedProductsSection({
  currentSlug,
  categorySlug,
  storeSlug,
  storeName,
}: {
  currentSlug: string;
  categorySlug?: string | null;
  storeSlug?: string | null;
  storeName?: string | null;
}) {
  const [items, setItems] = useState<ProductListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const reqs: Promise<{ items: ProductListItem[] }>[] = [];
    if (categorySlug) {
      reqs.push(api<{ items: ProductListItem[] }>('GET', `/api/products?category=${encodeURIComponent(categorySlug)}&limit=8&offset=0`).catch(() => ({ items: [] })));
    }
    if (storeSlug) {
      reqs.push(api<{ items: ProductListItem[] }>('GET', `/api/products?store=${encodeURIComponent(storeSlug)}&limit=8&offset=0`).catch(() => ({ items: [] })));
    }
    if (!reqs.length) {
      reqs.push(api<{ items: ProductListItem[] }>('GET', '/api/products?limit=6&offset=0').catch(() => ({ items: [] })));
    }

    Promise.all(reqs)
      .then((results) => {
        if (!alive) return;
        const merged: ProductListItem[] = [];
        const seen = new Set<string>([currentSlug]);
        for (const res of results) {
          for (const item of res.items ?? []) {
            if (!seen.has(item.slug)) {
              seen.add(item.slug);
              merged.push(item);
              if (merged.length >= 5) break;
            }
          }
          if (merged.length >= 5) break;
        }
        setItems(merged);
      })
      .finally(() => alive && setLoading(false));

    return () => {
      alive = false;
    };
  }, [currentSlug, categorySlug, storeSlug]);

  if (!loading && items.length === 0) return null;

  return (
    <section className="pdp-related-section" aria-labelledby="pdp-related-heading">
      <div className="section-heading">
        <div>
          <span className="eyebrow">اكتشف أيضاً</span>
          <h2 id="pdp-related-heading">
            {categorySlug ? 'منتجات مشابهة في نفس القسم' : storeName ? `المزيد من ${storeName}` : 'منتجات مقترحة'}
          </h2>
        </div>
        <Link to={categorySlug ? `/products?category=${encodeURIComponent(categorySlug)}` : '/products'}>
          تصفح المزيد <span aria-hidden="true">←</span>
        </Link>
      </div>

      {loading ? (
        <div className="product-skeleton-grid" role="status" aria-label="جارٍ تحميل المنتجات المقترحة">
          <span /><span /><span /><span /><span />
        </div>
      ) : (
        <div className="product-grid">
          {items.map((item) => (
            <ProductCard key={item.slug} item={item} />
          ))}
        </div>
      )}
    </section>
  );
}
