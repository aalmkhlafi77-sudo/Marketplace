import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api, RequestError } from '../api';
import type { User } from '../App';
import { safeInternalPath } from '../lib/navigation';

export default function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ user: User }>('POST', '/api/auth/login', { email, password });
      onLogin(result.user);
      navigate(safeInternalPath(searchParams.get('next')));
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : 'تعذر تسجيل الدخول. تحقق من الاتصال وحاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل"><Link to="/">الرئيسية</Link><span aria-hidden="true">/</span><span>تسجيل الدخول</span></nav>
      <div className="auth-layout">
        <div className="auth-intro"><span className="eyebrow">مرحباً بعودتك</span><h1>سجّل الدخول إلى حسابك</h1><p>استخدم البريد الإلكتروني وكلمة المرور المسجلين في المنصة.</p></div>
        <div className="auth-form-wrap">
          {error && <div className="error" role="alert">{error}</div>}
          <form className="panel auth-form" onSubmit={submit}>
            <h2>بيانات الدخول</h2>
            <div className="field"><label htmlFor="email">البريد الإلكتروني</label><input id="email" type="email" dir="ltr" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
            <div className="field"><label htmlFor="pw">كلمة المرور</label><input id="pw" type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></div>
            <button className="button" type="submit" disabled={busy}>{busy ? 'جارٍ التحقق…' : 'تسجيل الدخول'}</button>
            <p className="form-footnote">ليس لديك حساب؟ <Link to="/register">إنشاء حساب عميل</Link></p>
            <p className="form-footnote">تمثل متجراً؟ <Link to="/register/vendor">التسجيل كتاجر</Link></p>
          </form>
        </div>
      </div>
    </section>
  );
}
