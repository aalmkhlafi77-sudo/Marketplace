import { useNavigate } from 'react-router';
import type { User } from '../App';
import { api } from '../api';

export default function Account({
  user,
  onLogout,
}: {
  user: User;
  onLogout: () => void;
}) {
  const navigate = useNavigate();
  async function logout() {
    await api<void>('POST', '/api/auth/logout');
    onLogout();
    navigate('/');
  }
  const roleLabels: Record<string, string> = {
    admin: 'مدير المنصة',
    vendor: 'تاجر',
    customer: 'عميل',
  };
  return (
    <section>
      <h1>حسابي</h1>
      <div className="panel">
        <dl className="modes">
          <dt>الاسم</dt>
          <dd>{user.displayName}</dd>
          <dt>البريد</dt>
          <dd dir="ltr">{user.email}</dd>
          <dt>الدور</dt>
          <dd>{roleLabels[user.role] ?? user.role}</dd>
        </dl>
        <button className="secondary" onClick={() => void logout()}>
          تسجيل الخروج
        </button>
      </div>
    </section>
  );
}
