import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, RequestError } from '../api';
import type { User } from '../App';

export default function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ user: User }>('POST', '/api/auth/login', {
        email,
        password,
      });
      onLogin(r.user);
      navigate('/');
    } catch (err) {
      setError(
        err instanceof RequestError ? err.message : 'تعذّر تسجيل الدخول',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h1>تسجيل الدخول</h1>
      {error && <div className="error">{error}</div>}
      <form className="panel" onSubmit={submit}>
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
          <label htmlFor="pw">كلمة المرور</label>
          <input
            id="pw"
            type="password"
            dir="ltr"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <button type="submit" disabled={busy}>
          {busy ? 'جارٍ الدخول…' : 'دخول'}
        </button>
        <p className="muted">
          ليس لديك حساب؟ <Link to="/register">إنشاء حساب عميل</Link>
        </p>
      </form>
    </section>
  );
}
