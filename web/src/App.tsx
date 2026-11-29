import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router';
import { api, RequestError } from './api';
import Account from './pages/Account';
import Browse from './pages/Browse';
import Home from './pages/Home';
import Login from './pages/Login';
import ProductPage from './pages/ProductPage';
import Register from './pages/Register';
import Setup from './pages/Setup';
import StorePage from './pages/StorePage';

export interface User {
  id: string;
  email: string;
  role: string;
  displayName: string;
}

export function useMe() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    api<{ user: User }>('GET', '/api/auth/me')
      .then((r) => alive && setUser(r.user))
      .catch(() => alive && setUser(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);
  return { user, loading, setUser };
}

function Nav({ user, onLogout }: { user: User | null; onLogout: () => void }) {
  const navigate = useNavigate();
  async function logout() {
    try {
      await api<void>('POST', '/api/auth/logout');
      onLogout();
      navigate('/');
    } catch {
      /* ignore */
    }
  }
  return (
    <header className="site">
      <div className="container">
        <Link to="/" className="brand">
          سوق
        </Link>
        <nav>
          <Link to="/">الرئيسية</Link>
          <Link to="/products">المنتجات</Link>
          {user ? (
            <>
              <Link to="/account">حسابي ({user.role})</Link>
              <a
                href="#logout"
                onClick={(e) => {
                  e.preventDefault();
                  void logout();
                }}
              >
                خروج
              </a>
            </>
          ) : (
            <>
              <Link to="/login">دخول</Link>
              <Link to="/register">حساب جديد</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

export default function App() {
  const { user, loading, setUser } = useMe();
  if (loading) {
    return (
      <main className="container">
        <p className="muted">جارٍ التحميل…</p>
      </main>
    );
  }
  return (
    <>
      <Nav user={user} onLogout={() => setUser(null)} />
      <main className="container">
        <Routes>
          <Route path="/" element={<Home user={user} />} />
          <Route path="/products" element={<Browse />} />
          <Route path="/products/:slug" element={<ProductPage />} />
          <Route path="/stores/:slug" element={<StorePage />} />
          <Route path="/setup" element={<Setup />} />
          <Route path="/login" element={<Login onLogin={setUser} />} />
          <Route path="/register" element={<Register onLogin={setUser} />} />
          <Route
            path="/account"
            element={
              user ? (
                <Account user={user} onLogout={() => setUser(null)} />
              ) : (
                <Navigate to="/login" replace />
              )
            }
          />
          <Route
            path="*"
            element={
              <p>
                الصفحة غير موجودة. <Link to="/">العودة للرئيسية</Link>
              </p>
            }
          />
        </Routes>
      </main>
    </>
  );
}

export { RequestError };
