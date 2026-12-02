import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { User } from '../App';
import { api } from '../api';

interface VendorStore {
  name: string;
  slug: string;
  status: string;
  cityId: string | null;
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'مدير المنصة',
  vendor: 'تاجر',
  customer: 'عميل',
};
const STORE_STATUS_LABELS: Record<string, string> = {
  registered: 'مسجّل — بانتظار المراجعة',
  pending_review: 'قيد المراجعة',
  approved: 'معتمد — غير مفعّل للبيع',
  selling_enabled: 'مفعّل للبيع',
  on_hold: 'موقوف مؤقتاً',
  disabled: 'معطّل',
};

export default function Account({
  user,
  onLogout,
}: {
  user: User;
  onLogout: () => void;
}) {
  const navigate = useNavigate();
  const [store, setStore] = useState<VendorStore | null>(null);
  const [storeError, setStoreError] = useState<string | null>(null);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user.role !== 'vendor') return;
    let active = true;
    api<{ store: VendorStore }>('GET', '/api/vendor/store')
      .then((result) => active && setStore(result.store))
      .catch((cause: Error) => active && setStoreError(cause.message));
    return () => { active = false; };
  }, [user.role]);

  async function logout() {
    setBusy(true);
    setLogoutError(null);
    try {
      await api<void>('POST', '/api/auth/logout');
      onLogout();
      navigate('/');
    } catch {
      setLogoutError('تعذر تسجيل الخروج. حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="account-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل"><Link to="/">الرئيسية</Link><span aria-hidden="true">/</span><span>حسابي</span></nav>
      <div className="account-heading"><span className="eyebrow">مساحتك</span><h1>حسابي</h1></div>
      <div className="account-grid">
        <section className="account-card" aria-labelledby="account-details-heading">
          <h2 id="account-details-heading">بيانات الحساب</h2>
          <dl className="account-details">
            <dt>الاسم</dt><dd>{user.displayName}</dd>
            <dt>البريد الإلكتروني</dt><dd dir="ltr">{user.email}</dd>
            <dt>نوع الحساب</dt><dd>{ROLE_LABELS[user.role] ?? user.role}</dd>
          </dl>
          <Link className="button button-outline" to={user.role === 'admin' ? '/admin/messages' : '/messages'}>فتح صندوق المراسلات</Link>
          {user.role === 'admin' && <Link className="button button-outline" to="/admin">فتح لوحة الإدارة</Link>}
        </section>
        {user.role === 'vendor' && (
          <section className="account-card" aria-labelledby="store-account-heading">
            <h2 id="store-account-heading">ملف المتجر</h2>
            {storeError && <p className="error" role="alert">تعذر تحميل ملف المتجر: {storeError}</p>}
            {!store && !storeError && <p className="muted" role="status">جارٍ تحميل بيانات المتجر…</p>}
            {store && <><p className="account-store-name">{store.name}</p><p className="muted">الحالة: <strong>{STORE_STATUS_LABELS[store.status] ?? store.status}</strong></p>{['approved', 'selling_enabled', 'on_hold'].includes(store.status) && <Link to={`/stores/${store.slug}`}>معاينة صفحة المتجر <span aria-hidden="true">←</span></Link>}<Link className="button button-outline" to="/seller">فتح لوحة البائع</Link></>}
          </section>
        )}
      </div>
      {logoutError && <p className="error" role="alert">{logoutError}</p>}
      <button className="button button-outline" type="button" onClick={() => void logout()} disabled={busy}>{busy ? 'جارٍ تسجيل الخروج…' : 'تسجيل الخروج'}</button>
    </section>
  );
}
