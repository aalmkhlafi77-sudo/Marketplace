import { useEffect, useState, type FormEvent } from 'react';
import { api, RequestError } from '../api';

type City = { id: string; name: string; slug: string; position: number; isActive: boolean; storeCount: number; productCount: number };
const fresh = () => ({ name: '', slug: '', position: 0, isActive: true });
export default function AdminCities() {
  const [rows, setRows] = useState<City[]>([]);
  const [form, setForm] = useState(fresh);
  const [editing, setEditing] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('position');
  const [active, setActive] = useState('');
  const [direction, setDirection] = useState('asc');
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let alive = true;
    const params = new URLSearchParams({ sort, direction });
    if (query.trim()) params.set('q', query.trim());
    if (active) params.set('active', active);
    setLoading(true);
    api<{ cities: City[] }>('GET', `/api/admin/cities?${params}`)
      .then(({ cities }) => { if (alive) { setRows(cities); setError(''); } })
      .catch(() => { if (alive) setError('تعذر تحميل المدن. أعد المحاولة.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [query, sort, active, direction, reload]);
  async function mutate(method: 'POST' | 'PATCH' | 'DELETE', path: string, payload?: unknown) {
    if (busy) return false;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(method, path, payload);
      setReload((n) => n + 1); setNotice('تم حفظ التغيير.');
      return true;
    } catch (error) {
      const code = error instanceof RequestError ? error.code : '';
      setError(code === 'CITY_DUPLICATE' ? 'الاسم أو الرابط مستخدم؛ لا يميّز النظام اختلاف المسافات أو حالة الأحرف.' : code === 'CITY_IN_USE' ? 'المدينة مرتبطة بمتاجر أو منتجات؛ يمكنك تعطيلها بدلاً من حذفها.' : 'تعذر حفظ التغيير. راجع الحقول وأعد المحاولة.');
      return false;
    } finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (await mutate(editing ? 'PATCH' : 'POST', editing ? `/api/admin/cities/${editing}` : '/api/admin/cities', form)) { setEditing(null); setForm(fresh()); }
  }
  return <section className="admin-cities-page">
    <header className="admin-page-heading"><div><h1>المدن والمواقع</h1><p>إدارة المدن المستخدمة في المتاجر والمنتجات والبحث المحلي. التعطيل يحفظ الارتباطات السابقة.</p></div></header>
    {error && <p role="alert" className="error">{error}</p>}{notice && <p role="status">{notice}</p>}
    <form onSubmit={save} className="admin-panel">
      <h2>{editing ? 'تعديل المدينة' : 'إضافة مدينة'}</h2>
      <div className="admin-form-grid">
        <label>اسم المدينة<input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label>رابط المدينة<input required dir="ltr" pattern="[a-z0-9]+(-[a-z0-9]+)*" minLength={2} maxLength={60} value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value })} /></label>
        <label>ترتيب المدينة<input type="number" min={0} max={10000} required value={form.position} onChange={(event) => setForm({ ...form, position: Number(event.target.value) })} /></label>
        <label><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} />مدينة نشطة</label>
      </div>
      <p>الأسماء فريدة بعد توحيد المسافات وحالة الأحرف. تعديل الرابط يغيّر روابط البحث الخاصة بالمدينة.</p>
      <button className="button" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ المدينة'}</button>
      {editing && <button className="button button-outline" type="button" onClick={() => { setEditing(null); setForm(fresh()); }}>إلغاء التعديل</button>}
    </form>
    <section className="admin-panel">
      <h2>قائمة المدن</h2>
      <div className="admin-form-grid">
        <label>البحث عن مدينة<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label>حالة المدينة<select value={active} onChange={(event) => setActive(event.target.value)}><option value="">كل المدن</option><option value="true">نشطة</option><option value="false">غير نشطة</option></select></label>
        <label>ترتيب القائمة<select value={sort} onChange={(event) => setSort(event.target.value)}><option value="position">الترتيب المحدد</option><option value="name">الاسم</option><option value="stores">عدد المتاجر</option><option value="products">عدد المنتجات</option></select></label>
        <label>اتجاه الترتيب<select value={direction} onChange={(event) => setDirection(event.target.value)}><option value="asc">تصاعدي</option><option value="desc">تنازلي</option></select></label>
      </div>
      <button type="button" className="button button-outline" disabled={busy} onClick={() => void mutate('POST', '/api/admin/cities/initialize-saudi')}>إضافة القائمة السعودية الأولية دون استبدال المدن الحالية</button>
      <button type="button" className="button button-outline" onClick={() => setReload((n) => n + 1)}>تحديث القائمة</button>
      <small>على الشاشات الصغيرة، مرّر الجدول أفقياً للوصول إلى الأعداد والإجراءات.</small>
      {loading ? <p role="status">جارٍ تحميل المدن…</p> : <div className="admin-table-wrap" tabIndex={0} aria-label="جدول المدن القابل للتمرير"><table className="admin-table"><thead><tr><th>المدينة</th><th>الرابط</th><th>الترتيب</th><th>الحالة</th><th>المتاجر</th><th>المنتجات</th><th>الإجراءات</th></tr></thead><tbody>
        {rows.map((city) => <tr key={city.id}><td>{city.name}</td><td dir="ltr">{city.slug}</td><td>{city.position}</td><td>{city.isActive ? 'نشطة' : 'غير نشطة'}</td><td>{city.storeCount}</td><td>{city.productCount}</td><td>
          <button type="button" className="button button-outline" disabled={busy} onClick={() => { setEditing(city.id); setForm({ name: city.name, slug: city.slug, position: city.position, isActive: city.isActive }); }}>تعديل {city.name}</button>
          <button type="button" className="button button-outline" disabled={busy} onClick={() => void mutate('PATCH', `/api/admin/cities/${city.id}`, { isActive: !city.isActive })}>{city.isActive ? 'تعطيل' : 'تفعيل'} {city.name}</button>
          <button type="button" className="button button-outline" disabled={busy || city.storeCount > 0 || city.productCount > 0} title={city.storeCount || city.productCount ? 'مدينة مرتبطة؛ عطّلها بدلاً من حذفها' : 'حذف مدينة غير مستخدمة'} onClick={() => { if (window.confirm(`حذف مدينة ${city.name} غير المستخدمة؟`)) void mutate('DELETE', `/api/admin/cities/${city.id}`); }}>حذف {city.name}</button>
        </td></tr>)}
      </tbody></table>{!rows.length && <p>لا توجد مدن مطابقة.</p>}</div>}
      <small>عدد المنتجات يشمل المنتجات التي ترث مدينة متجرها.</small>
    </section>
  </section>;
}
