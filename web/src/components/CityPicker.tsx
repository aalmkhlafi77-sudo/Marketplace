import { useEffect, useId, useState } from 'react';
import { api } from '../api';

type City = { id: string; name: string; slug: string; isActive?: boolean };
export default function CityPicker({ label, value, onChange, emptyLabel = 'دون مدينة' }: {
  label: string; value: string; onChange: (value: string) => void; emptyLabel?: string;
}) {
  const id = useId();
  const [cities, setCities] = useState<City[]>([]);
  const [retained, setRetained] = useState<City | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    api<{ cities: City[] }>('GET', '/api/cities')
      .then((result) => { if (alive) setCities(result.cities); })
      .catch(() => { if (alive) setError(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [retry]);
  useEffect(() => {
    let alive = true;
    setRetained(null);
    if (value && !loading && !cities.some((city) => city.id === value)) {
      api<{ city: City }>('GET', `/api/cities/by-id/${value}`)
        .then(({ city }) => { if (alive) setRetained(city); })
        .catch(() => { if (alive) setError(true); });
    }
    return () => { alive = false; };
  }, [value, cities, loading]);
  const choices = cities.filter((city) => city.id === value || city.name.includes(query.trim()));
  return <div className="field city-picker">
    <label htmlFor={id}>{label}</label>
    <input type="search" aria-label="البحث عن اسم مدينة" placeholder="ابحث عن مدينة…" value={query} onChange={(event) => setQuery(event.target.value)} />
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)} aria-describedby={`${id}-help`}>
      <option value="">{emptyLabel}</option>
      {value && !cities.some((city) => city.id === value) && <option value={value}>{retained ? `${retained.name}${retained.isActive === false ? ' (غير نشطة — اختيار سابق)' : ''}` : 'مدينة محفوظة — جارٍ تحميل الاسم'}</option>}
      {choices.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
    </select>
    <small id={`${id}-help`}>{loading ? 'جارٍ تحميل المدن…' : error ? 'تعذر تحميل المدن. سيبقى الاختيار المحفوظ دون تغيير.' : cities.length ? 'الاختيارات الجديدة من المدن النشطة فقط.' : 'لا توجد مدن نشطة حالياً.'}</small>
    {error && <button type="button" className="button button-outline" onClick={() => setRetry((n) => n + 1)}>إعادة تحميل المدن</button>}
  </div>;
}
