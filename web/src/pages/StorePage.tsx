import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api';
import ProductCard, { type ProductListItem } from '../components/ProductCard';
import type { InquiryChannel } from '../lib/catalog';

interface StoreDetail {
  store: {
    id: string;
    slug: string;
    name: string;
    status: string;
    contactChannels: InquiryChannel[];
    city: { name: string; slug: string } | null;
    createdAt: string;
  };
}

const STATUS_LABELS: Record<string, string> = {
  approved: 'معتمد',
  selling_enabled: 'يبيع الآن',
  on_hold: 'موقوف مؤقتاً',
};

export default function StorePage() {
  const { slug } = useParams<{ slug: string }>();
  const [store, setStore] = useState<StoreDetail['store'] | null>(null);
  const [items, setItems] = useState<ProductListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setStore(null);
    setItems([]);
    setError(null);
    Promise.all([
      api<StoreDetail>('GET', `/api/stores/${slug}`),
      api<{ items: ProductListItem[] }>('GET', `/api/products?store=${slug}&limit=50`),
    ])
      .then(([s, p]) => {
        if (!alive) return;
        setStore(s.store);
        setItems(p.items);
      })
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [slug]);

  if (error) {
    return (
      <section>
        <h1>المتجر غير موجود</h1>
        <p className="error">{error}</p>
        <Link to="/products">العودة إلى التصفح</Link>
      </section>
    );
  }
  if (loading || !store) {
    return (
      <section>
        <p className="muted">جارٍ التحميل…</p>
      </section>
    );
  }

  return (
    <section>
      <h1>{store.name}</h1>
      <p className="muted">
        {store.city?.name ? `${store.city.name} · ` : ''}
        <span className="badge ok">
          {STATUS_LABELS[store.status] ?? store.status}
        </span>
      </p>
      <p className="muted small">
        قنوات التواصل: {store.contactChannels.map((c) => c.value).join(' · ')}
      </p>

      <h2>منتجات المتجر ({items.length})</h2>
      {items.length === 0 ? (
        <p className="muted">لا توجد منتجات منشورة حالياً.</p>
      ) : (
        <div className="grid">
          {items.map((item) => (
            <ProductCard key={item.slug} item={item} />
          ))}
        </div>
      )}
    </section>
  );
}
