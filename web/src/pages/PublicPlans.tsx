import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, RequestError } from '../api';
import { PlanComparisonTable, PlanIcon, planAccentStyle } from '../components/PlanVisuals';
import { formatNumber } from '../lib/catalog';
import { formatPlanDuration, formatPlanPrice, type SubscriptionPlanDto } from '../lib/subscriptions';

export default function PublicPlans() {
  const [plans, setPlans] = useState<SubscriptionPlanDto[]>([]);
  const [currency, setCurrency] = useState('SAR');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api<{ currency: string; plans: SubscriptionPlanDto[] }>('GET', '/api/plans')
      .then((res) => {
        if (!alive) return;
        setCurrency(res.currency);
        setPlans(res.plans);
        setError('');
      })
      .catch((cause) => {
        if (alive) setError(cause instanceof RequestError ? cause.message : 'تعذر تحميل الباقات المتاحة.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, []);

  return (
    <section className="m08-public-plans-section">
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <Link to="/">الرئيسية</Link>
        <span aria-hidden="true">/</span>
        <span>باقات التاجر</span>
      </nav>
      <header className="m08-header">
        <div>
          <span className="eyebrow">باقات العضوية والتجارة</span>
          <h1>باقات البائعين والمتاجر</h1>
          <p>قارن الحدود، مدد الاشتراك، وخيارات التجربة المجانية. يُحتسب كل منتج بسيط أو متغير كمنتج واحد فقط ضمن حد الباقة مهما بلغت متغيراته.</p>
        </div>
        <Link className="button" to="/register/vendor">سجّل متجرك الآن</Link>
      </header>

      {error && <div className="error" role="alert">{error}</div>}
      {loading && <p role="status" className="muted">جارٍ تحميل الباقات…</p>}

      {!loading && !error && !plans.length && (
        <div className="empty-state">
          <strong>لا توجد باقات عامة منشورة حالياً</strong>
          <p>يمكنك التسجيل كتاجر وإدارة طلب اشتراكك مباشرة من لوحة البائع لاحقاً.</p>
          <Link className="button" to="/register/vendor">الانتقال لتسجيل التاجر</Link>
        </div>
      )}

      {!loading && plans.length > 0 && (
        <>
          <div className="m08-plans-grid">
            {plans.map((plan) => (
              <article
                key={plan.id}
                className={`m08-plan-card m08-plan-themed${plan.isFeatured ? ' is-featured' : ''}`}
                style={planAccentStyle(plan.accentColor)}
              >
                <div className="m08-plan-accent-bar" aria-hidden="true" />
                <div className="m08-plan-head">
                  <span className="m08-plan-icon-badge">
                    <PlanIcon icon={plan.icon} size={22} />
                  </span>
                  <div className="m08-plan-head-text">
                    <div className="m08-meta-line">
                      <span>{plan.planKind === 'free' ? 'باقة مجانية' : 'باقة مدفوعة'}</span>
                      {plan.isFeatured && <><span>·</span><strong className="m08-plan-accent-text">الأكثر اختياراً</strong></>}
                      {plan.trialDays > 0 && <><span>·</span><span>تجربة {formatNumber(plan.trialDays)} يوم</span></>}
                    </div>
                    <h2>{plan.name}</h2>
                    {plan.shortDescription && <p className="m08-plan-short">{plan.shortDescription}</p>}
                  </div>
                </div>

                {plan.description && <p className="muted small m08-plan-desc">{plan.description}</p>}

                <div className="m08-plan-price">
                  {formatPlanPrice(plan.planKind, plan.priceMinor, plan.currency || currency)}
                  <div className="m08-meta-line">
                    <span>المدة: {formatPlanDuration(plan.durationValue, plan.durationUnit)}</span>
                    <span>·</span>
                    <span>الحد الأقصى: {formatNumber(plan.maxProducts)} منتج</span>
                  </div>
                </div>

                {plan.features.length > 0 && (
                  <ul className="m08-plan-features">
                    {plan.features.map((feat, idx) => <li key={idx}>{feat}</li>)}
                  </ul>
                )}

                {plan.termsText && <p className="muted small">{plan.termsText}</p>}

                <div className="m08-plan-actions">
                  <Link className="button" to={`/register/vendor?plan=${encodeURIComponent(plan.id)}`}>
                    اختر هذه الباقة عند التسجيل
                  </Link>
                </div>
              </article>
            ))}
          </div>

          <PlanComparisonTable plans={plans} currency={currency} />
        </>
      )}
    </section>
  );
}
