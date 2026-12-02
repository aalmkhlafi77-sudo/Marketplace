import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import CityPicker from '../components/CityPicker';
import { STORE_STATUS_LABELS, type VendorStore } from '../lib/vendor-product-model';
import { useVendorUnsaved } from '../lib/use-vendor-unsaved';

function initial(store: VendorStore) {
  const channel = (type: string) => store.contactChannels.find(item => item.type === type)?.value ?? '';
  return { name: store.name, description: store.description, cityId: store.cityId ?? '', whatsapp: channel('whatsapp'), phone: channel('phone'), email: channel('email'), url: channel('url') };
}
export default function SellerStoreProfile({ store, onSaved }: { store: VendorStore; onSaved: () => void }) {
  const [form, setForm] = useState(() => initial(store));
  const [baseline, setBaseline] = useState(() => JSON.stringify(initial(store)));
  const [logo, setLogo] = useState<File | null>(null), [cover, setCover] = useState<File | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const inFlight = useRef(false);
  const guard = useVendorUnsaved(JSON.stringify(form) !== baseline || Boolean(logo || cover), busy);
  useEffect(() => { setForm(initial(store)); setBaseline(JSON.stringify(initial(store))); }, [store.id]);
  async function save(event: FormEvent) {
    event.preventDefault(); if (inFlight.current) return; inFlight.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const contactChannels = ['whatsapp', 'phone', 'email', 'url'].flatMap(type => { const value = form[type as keyof typeof form].trim(); return value ? [{ type, value }] : []; });
      await api('PATCH', '/api/vendor/store', { name: form.name.trim(), description: form.description, cityId: form.cityId || null, contactChannels });
      setBaseline(JSON.stringify(form));
      for (const [kind, file] of [['logo', logo], ['cover', cover]] as const) {
        if (!file) continue;
        const data = new FormData(); data.append('file', file);
        await api('POST', `/api/vendor/store/media?kind=${kind}`, data);
        if (kind === 'logo') setLogo(null); else setCover(null);
      }
      guard.current = { dirty: false, busy: false };
      setNotice('حُفظ ملف المتجر وقنوات التواصل.'); onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر حفظ ملف المتجر.'); }
    finally { inFlight.current = false; setBusy(false); }
  }
  async function submit() {
    if (inFlight.current) return; inFlight.current = true; setBusy(true); setError(''); setNotice('');
    try { await api('POST', '/api/vendor/store/submit'); setNotice('أُرسل طلب المتجر إلى إدارة المنصة. لا يمكن تفعيل البيع قبل الاعتماد الإداري.'); onSaved(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر إرسال طلب المتجر.'); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <section className="vendor-page"><header className="vendor-page-heading"><div><span className="eyebrow">هوية المتجر وقنوات التواصل</span><h1>ملف المتجر</h1><p>{STORE_STATUS_LABELS[store.status]}</p></div>{['approved', 'selling_enabled', 'on_hold'].includes(store.status) && <Link className="button" to={`/stores/${store.slug}`} target="_blank">معاينة المتجر</Link>}</header>
    {error && <p className="error" role="alert">{error}</p>}{notice && <p role="status" className="vendor-notice">{notice}</p>}
    {store.reviewNote && <p className="vendor-notice">ملاحظة الإدارة: {store.reviewNote}</p>}{store.holdReason && <p className="vendor-notice">سبب التعليق: {store.holdReason}</p>}
    <form className="vendor-panel seller-store-form" onSubmit={save}>
      <fieldset disabled={busy || store.status === 'disabled'}><legend>بيانات المتجر</legend><div className="vendor-form-grid">
        <label>اسم المتجر<input required minLength={2} maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label>وصف المتجر<textarea aria-label="وصف المتجر" maxLength={2000} rows={4} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
        <CityPicker label="المدينة" value={form.cityId} onChange={(cityId) => setForm({ ...form, cityId })} />
        <label>واتساب<input type="tel" dir="ltr" value={form.whatsapp} onChange={(event) => setForm({ ...form, whatsapp: event.target.value })} /></label>
        <label>الهاتف<input type="tel" dir="ltr" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
        <label>البريد<input type="email" dir="ltr" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
        <label>موقع خارجي آمن HTTPS<input type="url" dir="ltr" value={form.url} onChange={(event) => setForm({ ...form, url: event.target.value })} /></label>
        <label>شعار المتجر{store.logoPath && <img className="vendor-store-logo-preview" src={`/${store.logoPath}`} alt="شعار المتجر الحالي" />}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setLogo(event.target.files?.[0] ?? null)} />{logo && <small>{logo.name}</small>}</label>
        <label>غلاف المتجر{store.coverPath && <img className="vendor-store-cover-preview" src={`/${store.coverPath}`} alt="غلاف المتجر الحالي" />}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setCover(event.target.files?.[0] ?? null)} />{cover && <small>{cover.name}</small>}</label>
      </div><button className="button" type="submit">{busy ? 'جارٍ الحفظ…' : 'حفظ ملف المتجر'}</button></fieldset>
    </form>
    {store.status === 'registered' && <div className="vendor-panel"><h2>طلب اعتماد المتجر</h2><p>احفظ بيانات المتجر أولاً ثم أرسلها للمراجعة.</p><button className="button" disabled={busy || guard.current.dirty} onClick={() => void submit()}>إرسال طلب المتجر للمراجعة</button></div>}
  </section>;
}
