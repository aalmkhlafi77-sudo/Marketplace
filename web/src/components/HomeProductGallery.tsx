import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import type { HomeGalleryConfig } from '../../../src/modules/customization/home-page';
import { api } from '../api';
import ProductCard, { type ProductListItem } from './ProductCard';

export interface HomeCatalogPage { items: ProductListItem[]; total: number }

export default function HomeProductGallery({ config, city, initialPage, initialReady }: {
  config: HomeGalleryConfig;
  city: string;
  initialPage: HomeCatalogPage | null;
  initialReady: boolean;
}) {
  const [items, setItems] = useState<ProductListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const offset = useRef(0);
  const generation = useRef(0);
  const pending = useRef<number | null>(null);
  const requests = useRef(new Map<string, Promise<HomeCatalogPage>>());

  async function loadMoreGalleryProducts(replace = false, bootstrap?: HomeCatalogPage) {
    const epoch = generation.current;
    if (pending.current === epoch) return;
    pending.current = epoch;
    setLoading(true);
    setError(null);
    const start = replace ? 0 : offset.current;
    try {
      const params = new URLSearchParams({ limit: String(replace ? config.initialCount : config.batchSize), offset: String(start), sort: config.sort });
      if (city) params.set('city', city);
      const url = `/api/products?${params}`;
      let request = requests.current.get(url);
      if (!bootstrap && !request) {
        request = api<HomeCatalogPage>('GET', url);
        requests.current.set(url, request);
        const clear = () => requests.current.delete(url);
        void request.then(clear, clear);
      }
      const result = bootstrap ?? await request!;
      if (epoch !== generation.current) return;
      // Pagination follows rows consumed from the server, not unique rendered cards.
      offset.current = start + result.items.length;
      setItems(previous => [...new Map([...(replace ? [] : previous), ...result.items].map(item => [item.slug, item])).values()]);
      setHasMore(result.items.length > 0 && offset.current < result.total);
    } catch {
      if (epoch === generation.current) setError('تعذر تحميل المنتجات. يمكنك إعادة المحاولة دون فقدان المنتجات المعروضة.');
    } finally {
      if (epoch === generation.current) {
        pending.current = null;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    generation.current += 1;
    pending.current = null;
    offset.current = 0;
    setItems([]);
    setError(null);
    setHasMore(false);
    setLoading(true);
    if (config.enabled && initialReady) {
      const bootstrap = config.initialCount === 10 && config.sort === 'newest' ? initialPage ?? undefined : undefined;
      void loadMoreGalleryProducts(true, bootstrap);
    }
    return () => { generation.current += 1; };
  }, [city, config.enabled, config.initialCount, config.sort, initialPage, initialReady]);

  if (!config.enabled) return null;
  const style = {
    '--section-custom-width': `${config.customWidth}px`,
    '--gallery-columns-mobile': config.columnsMobile,
    '--gallery-columns-tablet': config.columnsTablet,
    '--gallery-columns-desktop': config.columnsDesktop,
  } as CSSProperties;
  return <section className={`custom-home-block-content custom-home-block-${config.width} content-section home-product-gallery`} style={style} aria-labelledby="home-product-gallery-heading">
    <div className="section-heading">
      <div><span className="eyebrow">كتالوج السوق</span><h2 id="home-product-gallery-heading">{config.title}</h2></div>
      <Link to="/products">عرض كل المنتجات <span aria-hidden="true">←</span></Link>
    </div>
    {items.length > 0 && <div className="product-grid">{items.map(item => <ProductCard key={item.slug} item={item} />)}</div>}
    {loading && <div className="product-skeleton-grid" role="status" aria-label="جارٍ تحميل معرض المنتجات"><span /><span /><span /></div>}
    {error && <div className="state-panel state-error" role="alert"><p>{error}</p><button className="button button-outline" onClick={() => void loadMoreGalleryProducts(offset.current === 0)}>إعادة المحاولة</button></div>}
    {!loading && !error && items.length === 0 && <div className="empty-state compact-empty"><strong>لا توجد منتجات متاحة في المعرض حالياً</strong><p>ستظهر المنتجات المؤهلة هنا بعد نشرها.</p></div>}
    <div className="home-gallery-footer">
      {hasMore && !error && <button type="button" className="button button-outline home-gallery-load-more" disabled={loading} onClick={() => void loadMoreGalleryProducts()}>{loading ? 'جارٍ تحميل المزيد…' : 'عرض المزيد'}</button>}
      <Link className="button home-gallery-catalog-link" to="/products">تصفح الكتالوج الكامل <span aria-hidden="true">←</span></Link>
    </div>
  </section>;
}
