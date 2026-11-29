import { FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, RequestError } from '../api';

type Step = 'loading' | 'admin' | 'profile' | 'done';

export default function Setup() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('loading');
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<string[]>([]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');

  const [availabilityMode, setAvailability] = useState('quantity');
  const [commerceMode, setCommerce] = useState('orders');
  const [revenueMode, setRevenue] = useState('commission');
  const [currency, setCurrency] = useState('SAR');
  const [shippingEnabled, setShipping] = useState(false);
  const [manualPay, setManualPay] = useState(true);
  const [commissionBps, setCommissionBps] = useState('500');

  useEffect(() => {
    let alive = true;
    api<{ needsSetup: boolean }>('GET', '/api/setup/status')
      .then((r) => {
        if (!alive) return;
        setStep(r.needsSetup ? 'admin' : 'profile');
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  function showError(err: unknown) {
    if (err instanceof RequestError) {
      setError(err.message);
      if (Array.isArray(err.details)) {
        setIssues(
          err.details.map((d) =>
            typeof d === 'object' && d && 'message' in d
              ? String((d as { message: unknown }).message)
              : JSON.stringify(d),
          ),
        );
      } else setIssues([]);
    } else {
      setError(err instanceof Error ? err.message : 'خطأ غير متوقع');
      setIssues([]);
    }
  }

  async function submitAdmin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIssues([]);
    try {
      await api('POST', '/api/setup/admin', { email, password, displayName });
      setStep('profile');
    } catch (err) {
      showError(err);
    }
  }

  async function submitProfile(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIssues([]);
    const paymentMethods = commerceMode === 'orders' && manualPay ? ['manual'] : [];
    try {
      await api(
        'POST',
        '/api/admin/founding-profile',
        {
          availabilityMode,
          commerceMode,
          revenueMode,
          currency,
          shippingEnabled: commerceMode === 'orders' ? shippingEnabled : false,
          paymentMethods,
          commissionBps:
            revenueMode === 'commission' ? Number(commissionBps) : null,
        },
        `founding-${Date.now()}`,
      );
      setStep('done');
      setTimeout(() => navigate('/'), 600);
    } catch (err) {
      showError(err);
    }
  }

  if (step === 'loading') return <p className="muted">جارٍ التحميل…</p>;

  return (
    <section>
      <h1>إعداد المنصة</h1>
      <p className="muted">
        تُحدد المحاور الخمسة مرة واحدة عند التأسيس ثم تُقفل — لا تغيير لاحق
        عبر الواجهة أو API.
      </p>
      {error && (
        <div className="error">
          {error}
          {issues.length > 0 && (
            <ul className="issues">
              {issues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {step === 'done' && <p>تم التأسيس — تحويل إلى الصفحة الرئيسية…</p>}

      {step === 'admin' && (
        <form className="panel" onSubmit={submitAdmin}>
          <h2>الحساب الإداري الأول</h2>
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
            <label htmlFor="name">الاسم المعروض</label>
            <input
              id="name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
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
          <button type="submit">إنشاء الحساب الإداري</button>
        </form>
      )}

      {step === 'profile' && (
        <form className="panel" onSubmit={submitProfile}>
          <h2>تهيئة المحاور</h2>
          <div className="field">
            <label htmlFor="av">توفر الأصناف</label>
            <select
              id="av"
              value={availabilityMode}
              onChange={(e) => setAvailability(e.target.value)}
            >
              <option value="quantity">تتبع الكميات — جرد وحجز</option>
              <option value="catalog">كتالوج — حالات توفر فقط</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="cm">التعامل</label>
            <select
              id="cm"
              value={commerceMode}
              onChange={(e) => setCommerce(e.target.value)}
            >
              <option value="orders">طلبات داخل المنصة</option>
              <option value="direct_contact">تواصل مباشر فقط</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="rv">إيراد المنصة</label>
            <select
              id="rv"
              value={revenueMode}
              onChange={(e) => setRevenue(e.target.value)}
            >
              <option value="commission">عمولة</option>
              <option value="subscription">اشتراك</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="cur">عملة المنصة</label>
            <select
              id="cur"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              {['SAR', 'AED', 'USD', 'EUR', 'KWD', 'QAR', 'BHD', 'OMR', 'JOD', 'EGP'].map(
                (c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ),
              )}
            </select>
          </div>
          {revenueMode === 'commission' && (
            <div className="field">
              <label htmlFor="bps">نسبة العمولة (نقطة أساسية، 100 = 1%)</label>
              <input
                id="bps"
                type="number"
                min={0}
                max={10000}
                value={commissionBps}
                onChange={(e) => setCommissionBps(e.target.value)}
              />
            </div>
          )}
          {commerceMode === 'orders' && (
            <>
              <div className="field">
                <label>
                  <input
                    type="checkbox"
                    checked={shippingEnabled}
                    onChange={(e) => setShipping(e.target.checked)}
                  />{' '}
                  الشحن مفعّل
                </label>
              </div>
              <div className="field">
                <label>
                  <input
                    type="checkbox"
                    checked={manualPay}
                    onChange={(e) => setManualPay(e.target.checked)}
                  />{' '}
                  الدفع اليدوي (اعتماد إداري وإثبات)
                </label>
              </div>
            </>
          )}
          <button type="submit">تثبيت التهيئة وقفلها</button>
        </form>
      )}
    </section>
  );
}
