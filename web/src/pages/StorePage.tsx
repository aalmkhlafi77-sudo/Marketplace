import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api';
import ProductCard, { type ProductListItem } from '../components/ProductCard';
import { buildContactHref, type InquiryChannel } from '../lib/catalog';

interface StoreDetail {
  store: {
    id: string;
    slug: string;
    name: string;
    description: string | null;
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
    <section className="store-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <Link to="/">الرئيسية</Link><span aria-hidden="true">/</span><Link to="/products">المنتجات</Link><span aria-hidden="true">/</span><span>{store.name}</span>
      </nav>
      <div className="store-profile">
        <span className="store-initial store-profile-mark" aria-hidden="true">{store.name.slice(0, 1)}</span>
        <div><span className="eyebrow">صفحة المتجر</span><h1>{store.name}</h1>
          <p className="muted">{store.city?.name ? `${store.city.name} · ` : ''}<span className="badge ok">{STATUS_LABELS[store.status] ?? store.status}</span></p>
          {store.description && <p className="store-description">{store.description}</p>}
        </div>
      </div>
      <p className="store-channels">
        {store.contactChannels.length > 0 ? (
          <>{store.contactChannels.map((channel) => {
            const href = buildContactHref(channel);
            const label = channel.type === 'whatsapp' ? 'واتساب' : channel.type === 'phone' ? 'اتصال هاتفي' : channel.type === 'email' ? 'بريد إلكتروني' : 'موقع المتجر';
            return href ? <a className="channel-chip channel-chip-link" key={`${channel.type}-${channel.value}`} href={href} target={href.startsWith('https:') ? '_blank' : undefined} rel="noreferrer" aria-label={`تواصل مع المتجر عبر ${label}`}>{label} <bdi dir="ltr">{channel.value}</bdi></a> : <span className="channel-chip" key={`${channel.type}-${channel.value}`}>{label} <bdi dir="ltr">{channel.value}</bdi></span>;
          })}</>
        ) : <span className="muted">لا توجد قنوات تواصل عامة منشورة.</span>}
      </p>

      <h2>منتجات المتجر</h2>
      {items.length === 0 ? (
        <div className="empty-state compact-empty"><strong>لا توجد منتجات منشورة حالياً</strong><p>تظهر هنا المنتجات التي أتاحها المتجر في الكتالوج.</p></div>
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
