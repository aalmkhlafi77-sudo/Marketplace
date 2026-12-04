import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api';
import type { User } from '../App';
import ProductCard, { type ProductListItem } from '../components/ProductCard';
import ReviewsSection from '../components/ReviewsSection';
import { StarRatingBadge } from '../components/StarRating';
import StartConversationButton from '../components/StartConversationButton';
import { buildContactHref, formatNumber, sanitizeSafeHttpUrl, type InquiryChannel } from '../lib/catalog';

interface StoreSocialLink {
  platform: string;
  url: string;
  label?: string;
}

interface StoreDetail {
  store: {
    id: string;
    slug?: string;
    name?: string;
    description?: string | null;
    logoPath?: string | null;
    coverPath?: string | null;
    status: string;
    contactChannels: InquiryChannel[];
    city?: { name: string; slug: string } | null;
    publicRegion?: string;
    publicAddress?: string;
    websiteUrl?: string;
    workingHours?: string;
    storeSocialLinks?: StoreSocialLink[];
    ratingAvg?: number | null;
    ratingCount?: number;
    productCount?: number;
    createdAt?: string;
  };
}

const STATUS_LABELS: Record<string, string> = {
  approved: 'معتمد',
  selling_enabled: 'يبيع الآن',
  on_hold: 'موقوف مؤقتاً',
};

const PLATFORM_AR_LABELS: Record<string, string> = {
  whatsapp: 'واتساب',
  instagram: 'إنستغرام',
  x: 'إكس',
  facebook: 'فيسبوك',
  tiktok: 'تيك توك',
  snapchat: 'سناب شات',
  youtube: 'يوتيوب',
  linkedin: 'لينكدإن',
  email: 'البريد',
};

export default function StorePage({ user = null }: { user?: User | null }) {
  const { slug } = useParams<{ slug: string }>();
  const [store, setStore] = useState<StoreDetail['store'] | null>(null);
  const [items, setItems] = useState<ProductListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [liveRating, setLiveRating] = useState<{ avg: number | null; count: number } | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setStore(null);
    setItems([]);
    setError(null);
    setLiveRating(null);
    Promise.all([
      api<StoreDetail>('GET', `/api/stores/${slug}`),
      api<{ items: ProductListItem[] }>('GET', `/api/products?store=${slug}&limit=50`),
    ])
      .then(([s, p]) => {
        if (!alive) return;
        setStore(s.store);
        setItems(p.items);
      })
      .catch(() => alive && setError('تعذر تحميل صفحة المتجر الآن. تحقق من الاتصال ثم حاول مرة أخرى.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [slug, retryCount]);

  if (error) {
    return (
      <section className="state-page">
        <nav className="breadcrumbs" aria-label="مسار التنقل"><Link to="/">الرئيسية</Link><span aria-hidden="true">/</span><Link to="/stores">المتاجر</Link></nav>
        <div className="state-panel state-error" role="alert"><div><span className="empty-mark" aria-hidden="true">!</span><h1>تعذر فتح صفحة المتجر</h1><p>{error}</p></div><button className="button button-outline" type="button" onClick={() => setRetryCount((count) => count + 1)}>إعادة المحاولة</button></div>
      </section>
    );
  }
  if (loading || !store) {
    return (
      <section className="store-page-skeleton" role="status" aria-label="جارٍ تحميل صفحة المتجر">
        <span className="skeleton skeleton-breadcrumb" /><span className="skeleton skeleton-store-banner" /><span className="skeleton skeleton-title" /><div className="product-skeleton-grid"><span /><span /><span /><span /></div>
      </section>
    );
  }

  const displayName = store.name ?? 'متجر معتمد';
  const safeWebsite = store.websiteUrl ? sanitizeSafeHttpUrl(store.websiteUrl) : null;
  const ratingEnabled = 'ratingAvg' in store || 'ratingCount' in store;
  const joinedLabel = store.createdAt
    ? new Date(store.createdAt).toLocaleDateString('ar-SA', { year: 'numeric', month: 'long' })
    : null;

  return (
    <section className="store-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <Link to="/">الرئيسية</Link><span aria-hidden="true">/</span><Link to="/products">المنتجات</Link><span aria-hidden="true">/</span><span>{displayName}</span>
      </nav>
      <div className="store-profile" style={store.coverPath ? { backgroundImage: `linear-gradient(90deg, rgb(255 255 255 / 92%), rgb(255 255 255 / 76%)), url('/${store.coverPath}')`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}>
        {store.logoPath ? <img className="store-initial store-profile-mark" style={{ objectFit: 'cover' }} src={`/${store.logoPath}`} alt={`شعار ${displayName}`} /> : <span className="store-initial store-profile-mark" aria-hidden="true">{displayName.slice(0, 1)}</span>}
        <div>
          <span className="eyebrow">صفحة المتجر</span>
          <h1>{displayName}</h1>
          <p className="muted">
            {store.city?.name ? `${store.city.name} · ` : ''}
            {store.publicRegion ? `${store.publicRegion} · ` : ''}
            <span className="badge ok">{STATUS_LABELS[store.status] ?? store.status}</span>
            {typeof store.productCount === 'number' && ` · ${formatNumber(store.productCount)} منتج`}
            {joinedLabel && ` · عضو منذ ${joinedLabel}`}
            {ratingEnabled && (
              <>
                {' '}
                <StarRatingBadge
                  avg={liveRating ? liveRating.avg : store.ratingAvg}
                  count={liveRating ? liveRating.count : store.ratingCount}
                />
              </>
            )}
          </p>
          {store.description && <p className="store-description">{store.description}</p>}
          {(store.publicAddress || store.workingHours || safeWebsite) && (
            <div className="store-public-details">
              {store.publicAddress && <span>العنوان المعلن: {store.publicAddress}</span>}
              {store.workingHours && <span>ساعات العمل: {store.workingHours}</span>}
              {safeWebsite && (
                <a href={safeWebsite} target="_blank" rel="noopener noreferrer">
                  الموقع الإلكتروني الرسمي ↗
                </a>
              )}
            </div>
          )}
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
        {store.storeSocialLinks?.map((link, idx) => {
          const safeSocial = sanitizeSafeHttpUrl(link.url, true);
          if (!safeSocial) return null;
          return (
            <a
              key={`${link.platform}-${idx}`}
              className="channel-chip channel-chip-link"
              href={safeSocial}
              target={safeSocial.startsWith('mailto:') ? undefined : '_blank'}
              rel="noopener noreferrer"
            >
              {link.label || PLATFORM_AR_LABELS[link.platform] || link.platform}
            </a>
          );
        })}
      </p>

      <div className="store-message-cta"><StartConversationButton storeId={store.id} className="button button-outline" /></div>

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

      <ReviewsSection
        targetType="store"
        targetId={store.id}
        targetName={displayName}
        currentUser={user}
        onSummaryChange={setLiveRating}
      />
    </section>
  );
}
