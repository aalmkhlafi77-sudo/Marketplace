import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { api } from '../api';
import type { User } from '../App';

interface Profile {
  availabilityMode: string;
  commerceMode: string;
  revenueMode: string;
  currency: string;
  shippingEnabled: boolean;
  paymentMethods: string[];
  commissionBps: number | null;
  version: number;
}

const MODE_LABELS: Record<string, string> = {
  quantity: 'تتبع الكميات (QuantityTracked)',
  catalog: 'توفر الكتالوج (CatalogAvailability)',
  orders: 'طلبات داخل المنصة (Orders)',
  direct_contact: 'تواصل مباشر فقط (DirectContact)',
  commission: 'عمولة (Commission)',
  subscription: 'اشتراك (Subscription)',
};

export default function Home({ user }: { user: User | null }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [founded, setFounded] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api<{ founded: boolean; profile?: Profile }>('GET', '/api/profile')
      .then((r) => {
        if (!alive) return;
        setFounded(r.founded);
        if (r.profile) setProfile(r.profile);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  if (founded === false) return <Navigate to="/setup" replace />;

  return (
    <section>
      <h1>منصة تعدد التجار</h1>
      {error && <p className="error">{error}</p>}
      {founded === null && !error && <p className="muted">جارٍ التحميل…</p>}
      {profile && (
        <>
          <p className="muted">
            تهيئة المنصة محدَّدة مرة عند التأسيس ومقفلة — لا تبديل بين أوضاع
            عاملة.
          </p>
          <dl className="modes">
            <dt>التوفر</dt>
            <dd>{MODE_LABELS[profile.availabilityMode] ?? profile.availabilityMode}</dd>
            <dt>التعامل</dt>
            <dd>{MODE_LABELS[profile.commerceMode] ?? profile.commerceMode}</dd>
            <dt>إيراد المنصة</dt>
            <dd>
              {MODE_LABELS[profile.revenueMode] ?? profile.revenueMode}
              {profile.revenueMode === 'commission' &&
                profile.commissionBps !== null && (
                  <> — {profile.commissionBps / 100}%</>
                )}
            </dd>
            <dt>العملة</dt>
            <dd>{profile.currency}</dd>
            <dt>الشحن</dt>
            <dd>{profile.shippingEnabled ? 'مفعّل' : 'بدون شحن'}</dd>
            <dt>وسائل الدفع</dt>
            <dd>
              {profile.paymentMethods.length > 0
                ? profile.paymentMethods.join('، ')
                : 'لا يوجد دفع عملاء (تواصل مباشر)'}
            </dd>
          </dl>
        </>
      )}
      {!user && (
        <p>
          <Link to="/login">تسجيل الدخول</Link> للوصول إلى حسابك.
        </p>
      )}
    </section>
  );
}
