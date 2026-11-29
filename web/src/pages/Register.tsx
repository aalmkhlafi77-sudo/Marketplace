import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, RequestError } from '../api';
import type { User } from '../App';

export default function Register({ onLogin }: { onLogin: (u: User) => void }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ user: User }>('POST', '/api/auth/register', { email, password, displayName });
      onLogin(result.user);
      navigate('/');
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : 'تعذر إنشاء الحساب. تحقق من البيانات وحاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل"><Link to="/">الرئيسية</Link><span aria-hidden="true">/</span><span>إنشاء حساب عميل</span></nav>
      <div className="auth-layout">
        <div className="auth-intro"><span className="eyebrow">حساب جديد</span><h1>تسوّق واكتشف المتاجر</h1><p>أنشئ حساب عميل باستخدام بياناتك. كلمة المرور لا تُحفظ في الواجهة ولا تُسجل في المستودع.</p></div>
        <div className="auth-form-wrap">
          {error && <div className="error" role="alert">{error}</div>}
          <form className="panel auth-form" onSubmit={submit}>
            <h2>بيانات الحساب</h2>
            <div className="field"><label htmlFor="name">الاسم المعروض</label><input id="name" autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} required maxLength={100} /></div>
            <div className="field"><label htmlFor="email">البريد الإلكتروني</label><input id="email" type="email" dir="ltr" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} /></div>
            <div className="field"><label htmlFor="pw">كلمة المرور (10 أحرف على الأقل)</label><input id="pw" type="password" dir="ltr" autoComplete="new-password" minLength={10} maxLength={200} value={password} onChange={(event) => setPassword(event.target.value)} required /></div>
            <button className="button" type="submit" disabled={busy}>{busy ? 'جارٍ إنشاء الحساب…' : 'إنشاء حساب العميل'}</button>
            <p className="form-footnote">لديك حساب؟ <Link to="/login">تسجيل الدخول</Link></p>
            <p className="form-footnote">تدير متجراً؟ <Link to="/register/vendor">التسجيل كتاجر</Link></p>
          </form>
        </div>
      </div>
    </section>
  );
}
