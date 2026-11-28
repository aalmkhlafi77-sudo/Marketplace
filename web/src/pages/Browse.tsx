import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api';
import ProductCard, { type ProductListItem } from '../components/ProductCard';

interface Option {
  id: string;
  name: string;
  slug: string;
}

const PAGE_SIZE = 12;

export default function Browse() {
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<ProductListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [categories, setCategories] = useState<Option[]>([]);
  const [cities, setCities] = useState<Option[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const city = params.get('city') ?? '';
  const color = params.get('color') ?? '';
  const size = params.get('size') ?? '';
  const min = params.get('min') ?? '';
  const max = params.get('max') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);

  useEffect(() => {
    let alive = true;
    Promise.all([
      api<{ categories: Option[] }>('GET', '/api/categories'),
      api<{ cities: Option[] }>('GET', '/api/cities'),
    ])
      .then(([c, ct]) => {
        if (!alive) return;
        setCategories(c.categories);
        setCities(ct.cities);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (category) qs.set('category', category);
    if (city) qs.set('city', city);
    if (color) qs.set('color', color);
    if (size) qs.set('size', size);
    if (min) qs.set('priceMin', min);
    if (max) qs.set('priceMax', max);
    qs.set('limit', String(PAGE_SIZE));
    qs.set('offset', String((page - 1) * PAGE_SIZE));
    api<{ items: ProductListItem[]; total: number }>(
      'GET',
      `/api/products?${qs.toString()}`,
    )
      .then((r) => {
        if (!alive) return;
        setItems(r.items);
        setTotal(r.total);
        setError(null);
      })
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [q, category, city, color, size, min, max, page]);

  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <section>
      <h1>تصفح المنتجات</h1>
      <p className="muted small">
        الفلاتر تُحفظ في رابط الصفحة — يمكن مشاركتها والرجوع إليها.
      </p>

      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const next = new URLSearchParams();
          for (const [k, v] of fd.entries()) {
            if (typeof v === 'string' && v) next.set(k, v);
          }
          setParams(next);
        }}
      >
        <input
          name="q"
          defaultValue={q}
          placeholder="بحث بالعنوان أو الوصف"
          aria-label="بحث"
        />
        <select name="category" defaultValue={category} aria-label="التصنيف">
          <option value="">كل التصنيفات</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <select name="city" defaultValue={city} aria-label="المدينة">
          <option value="">كل المدن</option>
          {cities.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <input name="color" defaultValue={color} placeholder="اللون" aria-label="اللون" />
        <input name="size" defaultValue={size} placeholder="المقاس" aria-label="المقاس" />
        <input
          name="min"
          defaultValue={min}
          placeholder="أقل سعر (هللة)"
          inputMode="numeric"
          aria-label="أقل سعر"
        />
        <input
          name="max"
          defaultValue={max}
          placeholder="أعلى سعر (هللة)"
          inputMode="numeric"
          aria-label="أعلى سعر"
        />
        <button className="btn" type="submit">
          تطبيق الفلاتر
        </button>
        {(q || category || city || color || size || min || max) && (
          <button
            className="btn ghost"
            type="button"
            onClick={() => setParams(new URLSearchParams())}
          >
            مسح
          </button>
        )}
      </form>

      {error && <p className="error">{error}</p>}
      {loading && <p className="muted">جارٍ التحميل…</p>}
      {!loading && !error && items.length === 0 && (
        <p className="muted">لا توجد نتائج مطابقة.</p>
      )}

      <div className="grid">
        {items.map((item) => (
          <ProductCard key={item.slug} item={item} />
        ))}
      </div>

      {pages > 1 && (
        <div className="btn-row pager">
          <button
            className="btn ghost"
            type="button"
            disabled={page <= 1}
            onClick={() => update('page', String(page - 1))}
          >
            السابق
          </button>
          <span className="muted small">
            صفحة {page} من {pages} · {total} منتج
          </span>
          <button
            className="btn ghost"
            type="button"
            disabled={page >= pages}
            onClick={() => update('page', String(page + 1))}
          >
            التالي
          </button>
        </div>
      )}
    </section>
  );
}
