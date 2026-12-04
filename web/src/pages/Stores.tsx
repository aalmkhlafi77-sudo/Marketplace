import { FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { formatNumber } from '../lib/catalog';

interface CityOption {
  id: string;
  slug: string;
  name: string;
}

interface PublicStore {
  id: string;
  name?: string;
  slug?: string;
  description?: string | null;
  logoPath?: string | null;
  coverPath?: string | null;
  status: string;
  city?: { name: string; slug: string } | null;
  publicRegion?: string;
  productCount?: number;
  ratingAvg?: number | null;
  ratingCount?: number;
}

const PAGE_SIZE = 12;
const STATUS_LABELS: Record<string, string> = {
  approved: 'معتمد',
  selling_enabled: 'متاح',
  on_hold: 'موقوف مؤقتاً',
};

export default function Stores() {
  const [params, setParams] = useSearchParams();
  const [cities, setCities] = useState<CityOption[]>([]);
  const [stores, setStores] = useState<PublicStore[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const q = params.get('q') ?? '';
  const city = params.get('city') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);

  useEffect(() => {
    let active = true;
    api<{ cities: CityOption[] }>('GET', '/api/cities')
      .then((result) => active && setCities(result.cities))
      .catch(() => active && setCities([]));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const query = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
    if (q) query.set('q', q);
    if (city) query.set('city', city);
    api<{ stores: PublicStore[]; total: number }>('GET', `/api/stores?${query.toString()}`)
      .then((result) => {
        if (!active) return;
        setStores(result.stores);
        setTotal(result.total);
        setError(null);
      })
      .catch(() => active && setError('تعذر تحميل المتاجر الآن. حاول مرة أخرى.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [q, city, page, retryCount]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    const nextQuery = String(data.get('q') ?? '').trim();
    const nextCity = String(data.get('city') ?? '');
    if (nextQuery) next.set('q', nextQuery);
    if (nextCity) next.set('city', nextCity);
    setParams(next);
  }

  function changePage(nextPage: number) {
    const next = new URLSearchParams(params);
    if (nextPage > 1) next.set('page', String(nextPage));
    else next.delete('page');
    setParams(next);
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <section className="stores-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل"><Link to="/">الرئيسية</Link><span aria-hidden="true">/</span><span>المتاجر</span></nav>
      <div className="page-heading">
        <div><span className="eyebrow">تعرّف على البائعين</span><h1>المتاجر</h1><p className="muted small">تعرض هذه القائمة المتاجر الظاهرة في الكتالوج وفق حالتها الحالية.</p></div>
      </div>
      <form className="filters store-filters" key={params.toString()} onSubmit={submit}>
        <label className="sr-only" htmlFor="store-search">ابحث عن متجر</label>
        <input id="store-search" name="q" type="search" defaultValue={q} placeholder="ابحث باسم المتجر" />
        <label className="sr-only" htmlFor="store-city">المدينة</label>
        <select id="store-city" name="city" defaultValue={city}>
          <option value="">كل المدن</option>
          {cities.map((option) => <option key={option.id} value={option.slug}>{option.name}</option>)}
        </select>
        <button className="button" type="submit">بحث</button>
        {(q || city) && <button className="button button-outline" type="button" onClick={() => setParams(new URLSearchParams())}>مسح</button>}
      </form>
      {error && <div className="state-panel state-error" role="alert"><div><strong>تعذر عرض المتاجر</strong><p>{error}</p></div><button className="button button-outline" type="button" onClick={() => setRetryCount((count) => count + 1)}>إعادة المحاولة</button></div>}
      {loading && <div className="store-skeleton-grid" role="status" aria-label="جارٍ تحميل المتاجر">{Array.from({ length: 4 }, (_, index) => <span key={index} />)}</div>}
      {!loading && !error && <p className="results-count" aria-live="polite">{formatNumber(total)} متجر</p>}
      {!loading && !error && stores.length === 0 && <div className="empty-state"><span className="empty-mark" aria-hidden="true">⌖</span><strong>لا توجد متاجر مطابقة</strong><p>جرّب كلمة بحث مختلفة أو اختر مدينة أخرى.</p></div>}
      {!loading && !error && <div className="store-directory-grid">
        {stores.map((store) => {
          const displayName = store.name ?? 'متجر معتمد';
          const storeHref = store.slug ? `/stores/${store.slug}` : null;
          return (
            <article className="store-directory-card" key={store.id}>
              {store.logoPath ? <img className="store-initial" style={{ objectFit: 'cover' }} src={`/${store.logoPath}`} alt={`شعار ${displayName}`} /> : <span className="store-initial" aria-hidden="true">{displayName.slice(0, 1)}</span>}
              <div className="store-directory-copy">
                <div className="store-directory-title">
                  <h2>{storeHref ? <Link to={storeHref}>{displayName}</Link> : displayName}</h2>
                  <span className={`badge${store.status === 'selling_enabled' ? ' ok' : ' warn'}`}>{STATUS_LABELS[store.status] ?? 'متجر'}</span>
                </div>
                {(store.city || store.publicRegion || typeof store.productCount === 'number') && (
                  <span className="muted small">
                    {[store.city?.name, store.publicRegion, typeof store.productCount === 'number' ? `${formatNumber(store.productCount)} منتج` : null].filter(Boolean).join(' · ')}
                  </span>
                )}
                {store.description && <p>{store.description}</p>}
                {storeHref && <Link className="store-open-link" to={storeHref}>زيارة المتجر <span aria-hidden="true">←</span></Link>}
              </div>
            </article>
          );
        })}
      </div>}
      {pages > 1 && <div className="btn-row pager"><button className="btn ghost" disabled={page <= 1} onClick={() => changePage(page - 1)}>السابق</button><span className="muted small">صفحة {formatNumber(page)} من {formatNumber(pages)}</span><button className="btn ghost" disabled={page >= pages} onClick={() => changePage(page + 1)}>التالي</button></div>}
    </section>
  );
}
