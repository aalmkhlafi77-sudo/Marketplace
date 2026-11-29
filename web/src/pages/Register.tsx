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

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ user: User }>('POST', '/api/auth/register', {
        email,
        password,
        displayName,
      });
      onLogin(r.user);
      navigate('/');
    } catch (err) {
      setError(
        err instanceof RequestError ? err.message : 'تعذّر إنشاء الحساب',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h1>إنشاء حساب عميل</h1>
      {error && <div className="error">{error}</div>}
      <form className="panel" onSubmit={submit}>
        <div className="field">
          <label htmlFor="name">الاسم المعروض</label>
          <input
            id="name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="email">البريد الإلكتروني</label>
          <input
            id="email"
            type="email"
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="pw">كلمة المرور (10 أحرف على الأقل)</label>
          <input
            id="pw"
            type="password"
            dir="ltr"
            minLength={10}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <button type="submit" disabled={busy}>
          {busy ? 'جارٍ الإنشاء…' : 'إنشاء الحساب'}
        </button>
        <p className="muted">
          لديك حساب؟ <Link to="/login">تسجيل الدخول</Link>
        </p>
      </form>
    </section>
  );
}
