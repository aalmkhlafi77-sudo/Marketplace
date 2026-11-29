import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, RequestError } from '../api';
import type { User } from '../App';

interface CityOption {
  id: string;
  name: string;
  slug: string;
}

export default function VendorRegister({ onLogin }: { onLogin: (user: User) => void }) {
  const navigate = useNavigate();
  const [cities, setCities] = useState<CityOption[]>([]);
  const [cityLoadError, setCityLoadError] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [storeName, setStoreName] = useState('');
  const [slug, setSlug] = useState('');
  const [cityId, setCityId] = useState('');
  const [description, setDescription] = useState('');
  const [channelType, setChannelType] = useState<'whatsapp' | 'phone' | 'email'>('whatsapp');
  const [channelValue, setChannelValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api<{ cities: CityOption[] }>('GET', '/api/cities')
      .then((result) => active && setCities(result.cities))
      .catch(() => { if (active) { setCities([]); setCityLoadError(true); } });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ user: User }>('POST', '/api/auth/register-vendor', {
        displayName,
        email,
        password,
        storeName,
        ...(slug.trim() ? { slug: slug.trim().toLowerCase() } : {}),
        ...(cityId ? { cityId } : {}),
        description,
        contactChannels: channelValue.trim() ? [{ type: channelType, value: channelValue.trim() }] : [],
      });
      onLogin(result.user);
      navigate('/account');
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : 'تعذر إرسال طلب التسجيل. حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل"><Link to="/">الرئيسية</Link><span aria-hidden="true">/</span><Link to="/register">إنشاء حساب</Link><span aria-hidden="true">/</span><span>التسجيل كتاجر</span></nav>
      <div className="auth-layout">
        <div className="auth-intro"><span className="eyebrow">لأصحاب المتاجر</span><h1>ابدأ حضور متجرك في Marketplace</h1><p>أنشئ حساب التاجر وملف المتجر. التسجيل لا يعني اعتماد المتجر أو تمكينه من البيع؛ حالة المتجر تُدار وفق إجراءات المنصة.</p></div>
        <div className="auth-form-wrap">
          {error && <div className="error" role="alert">{error}</div>}
          <form className="panel vendor-register-form" onSubmit={submit}>
            <h2>بيانات الحساب</h2>
            <div className="field"><label htmlFor="vendor-display-name">الاسم المعروض</label><input id="vendor-display-name" autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} required maxLength={100} /></div>
            <div className="field"><label htmlFor="vendor-email">البريد الإلكتروني</label><input id="vendor-email" type="email" dir="ltr" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} /></div>
            <div className="field"><label htmlFor="vendor-password">كلمة المرور (10 أحرف على الأقل)</label><input id="vendor-password" type="password" dir="ltr" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={10} maxLength={200} /></div>
            <h2>ملف المتجر</h2>
            <div className="field"><label htmlFor="store-name">اسم المتجر</label><input id="store-name" value={storeName} onChange={(event) => setStoreName(event.target.value)} required minLength={2} maxLength={120} /></div>
            <div className="field"><label htmlFor="store-slug">الرابط المختصر (اختياري، أحرف لاتينية وأرقام وشرطات)</label><input id="store-slug" dir="ltr" autoComplete="off" value={slug} onChange={(event) => setSlug(event.target.value.toLowerCase())} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" minLength={3} maxLength={60} placeholder="store-name" /><small className="field-help">إن تركته فارغاً، ينشئ الخادم رابطاً تلقائياً.</small></div>
            <div className="field"><label htmlFor="store-city">المدينة (اختياري)</label><select id="store-city" value={cityId} onChange={(event) => setCityId(event.target.value)}><option value="">لم أحدد مدينة</option>{cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}</select>{cities.length === 0 && <small className="field-help">{cityLoadError ? 'تعذر تحميل قائمة المدن؛ يمكنك المتابعة دون تحديد مدينة.' : 'لا توجد مدن مهيأة حالياً؛ يمكنك المتابعة دون تحديد مدينة.'}</small>}</div>
            <div className="field"><label htmlFor="store-description">نبذة عن المتجر (اختياري)</label><textarea id="store-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} rows={4} /></div>
            <fieldset className="channel-fieldset"><legend>قناة تواصل عامة للمتجر (اختياري)</legend><div className="channel-entry"><label className="sr-only" htmlFor="channel-type">نوع القناة</label><select id="channel-type" value={channelType} onChange={(event) => setChannelType(event.target.value as typeof channelType)}><option value="whatsapp">واتساب</option><option value="phone">هاتف</option><option value="email">بريد إلكتروني</option></select><label className="sr-only" htmlFor="channel-value">قيمة قناة التواصل</label><input id="channel-value" type={channelType === 'email' ? 'email' : 'text'} dir="ltr" value={channelValue} onChange={(event) => setChannelValue(event.target.value)} maxLength={200} placeholder={channelType === 'whatsapp' || channelType === 'phone' ? '+966…' : 'name@example.com'} /></div><small className="field-help">استخدم بيانات تواصل مخصصة للنشر العام فقط، وليس بيانات خاصة بالحساب.</small></fieldset>
            <button className="button" type="submit" disabled={busy}>{busy ? 'جارٍ إنشاء الحساب والمتجر…' : 'إنشاء حساب التاجر'}</button>
            <p className="form-footnote">لديك حساب؟ <Link to="/login">تسجيل الدخول</Link></p>
          </form>
        </div>
      </div>
    </section>
  );
}
