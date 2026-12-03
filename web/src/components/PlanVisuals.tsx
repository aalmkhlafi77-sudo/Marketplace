import type { CSSProperties } from 'react';
import { formatNumber } from '../lib/catalog';
import {
  formatPlanDuration,
  formatPlanPrice,
  normalizeHexAccent,
  type DurationUnit,
  type PlanKind,
  type SubscriptionPlanDto,
} from '../lib/subscriptions';

export function PlanIcon({
  icon,
  size = 20,
}: {
  icon?: string | null;
  size?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  switch (icon) {
    case 'crown':
      return (
        <svg {...common}>
          <path d="M3 18h18" />
          <path d="M4 14l2-7 6 4 6-4 2 7H4z" />
        </svg>
      );
    case 'gem':
      return (
        <svg {...common}>
          <path d="M6 3h12l4 6-10 12L2 9l4-6z" />
          <path d="M2 9h20" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...common}>
          <path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3z" />
          <path d="M9.5 12l2 2 3.5-3.5" />
        </svg>
      );
    case 'rocket':
      return (
        <svg {...common}>
          <path d="M12 2c3.5 2 5 6 5 10l-5 4-5-4c0-4 1.5-8 5-10z" />
          <path d="M7 12l-3 2v3l4-1" />
          <path d="M17 12l3 2v3l-4-1" />
          <circle cx="12" cy="9" r="1.5" />
        </svg>
      );
    case 'award':
      return (
        <svg {...common}>
          <circle cx="12" cy="9" r="5" />
          <path d="M9 13.5L8 21l4-2 4 2-1-7.5" />
        </svg>
      );
    case 'layers':
      return (
        <svg {...common}>
          <path d="M12 3l9 4.5-9 4.5-9-4.5L12 3z" />
          <path d="M3 12l9 4.5 9-4.5" />
          <path d="M3 16.5L12 21l9-4.5" />
        </svg>
      );
    case 'store':
      return (
        <svg {...common}>
          <path d="M4 7h16l-1 4a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-4 0 2.5 2.5 0 0 1-5 0L4 7z" />
          <path d="M5 13v7h14v-7" />
        </svg>
      );
    case 'sparkles':
    default:
      return (
        <svg {...common}>
          <path d="M12 3l1.7 4.3L18 9l-4.3 1.7L12 15l-1.7-4.3L6 9l4.3-1.7L12 3z" />
          <path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z" />
        </svg>
      );
  }
}

export function planAccentStyle(accentColor?: string | null): CSSProperties {
  return { '--plan-accent': normalizeHexAccent(accentColor) } as CSSProperties;
}

export type PlanPreviewModel = {
  name: string;
  shortDescription: string;
  description: string;
  icon: string;
  accentColor: string;
  planKind: PlanKind;
  priceMinor: number;
  currency: string;
  durationValue: number;
  durationUnit: DurationUnit;
  trialDays: number;
  maxProducts: number;
  features: string[];
  termsText: string;
  isFeatured: boolean;
  isCurrent?: boolean;
};

export function PlanCardPreview({
  plan,
  badgeText,
}: {
  plan: PlanPreviewModel;
  badgeText?: string;
}) {
  return (
    <article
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
            {plan.isFeatured && (
              <>
                <span>·</span>
                <strong className="m08-plan-accent-text">مميزة</strong>
              </>
            )}
            {badgeText && (
              <>
                <span>·</span>
                <strong>{badgeText}</strong>
              </>
            )}
            {plan.trialDays > 0 && (
              <>
                <span>·</span>
                <span>تجربة {formatNumber(plan.trialDays)} يوم</span>
              </>
            )}
          </div>
          <h3>{plan.name || 'اسم الباقة'}</h3>
          {plan.shortDescription && <p className="m08-plan-short">{plan.shortDescription}</p>}
        </div>
      </div>

      {plan.description && <p className="muted small m08-plan-desc">{plan.description}</p>}

      <div className="m08-plan-price">
        {formatPlanPrice(plan.planKind, plan.priceMinor, plan.currency)}
        <div className="m08-meta-line">
          <span>المدة: {formatPlanDuration(plan.durationValue || 1, plan.durationUnit)}</span>
          <span>·</span>
          <span>الحد الأقصى: {formatNumber(plan.maxProducts || 0)} منتج</span>
        </div>
      </div>

      {plan.features.length > 0 && (
        <ul className="m08-plan-features">
          {plan.features.map((feat, idx) => (
            <li key={idx}>{feat}</li>
          ))}
        </ul>
      )}

      {plan.termsText && <p className="muted small m08-plan-terms">{plan.termsText}</p>}
    </article>
  );
}

export function PlanComparisonTable({
  plans,
  currency,
  currentPlanId,
}: {
  plans: SubscriptionPlanDto[];
  currency: string;
  currentPlanId?: string | null;
}) {
  if (plans.length < 2) return null;

  return (
    <section className="m08-panel" aria-label="مقارنة الباقات">
      <div className="m08-panel-head">
        <h2>مقارنة تفصيلية بين الباقات</h2>
        <span className="muted small">مقارنة مباشرة للحدود والأسعار والمدد والمزايا</span>
      </div>
      <p className="m08-compare-scroll-hint muted small">مرّر أفقياً لعرض بقية الباقات.</p>
      <div className="m08-table-scroll" tabIndex={0} role="region" aria-label="جدول مقارنة الباقات">
        <table className="m08-table m08-compare-table">
          <thead>
            <tr>
              <th>معيار المقارنة</th>
              {plans.map((plan) => (
                <th key={plan.id} style={planAccentStyle(plan.accentColor)}>
                  <div className="m08-compare-head">
                    <span className="m08-plan-icon-badge is-sm">
                      <PlanIcon icon={plan.icon} size={16} />
                    </span>
                    <div>
                      <strong>{plan.name}</strong>
                      {currentPlanId === plan.id && <div className="m08-plan-accent-text small">باقتك الحالية</div>}
                      {plan.isFeatured && currentPlanId !== plan.id && <div className="m08-meta-line">مميزة</div>}
                    </div>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>نوع الباقة</th>
              {plans.map((plan) => (
                <td key={plan.id}>{plan.planKind === 'free' ? 'مجانية' : 'مدفوعة'}</td>
              ))}
            </tr>
            <tr>
              <th>السعر</th>
              {plans.map((plan) => (
                <td key={plan.id} className="m08-num">
                  <strong>{formatPlanPrice(plan.planKind, plan.priceMinor, plan.currency || currency)}</strong>
                </td>
              ))}
            </tr>
            <tr>
              <th>المدة</th>
              {plans.map((plan) => (
                <td key={plan.id} className="m08-num">
                  {formatPlanDuration(plan.durationValue, plan.durationUnit)}
                </td>
              ))}
            </tr>
            <tr>
              <th>فترة التجربة المجانية</th>
              {plans.map((plan) => (
                <td key={plan.id} className="m08-num">
                  {plan.trialDays > 0 ? `${formatNumber(plan.trialDays)} يوم (مرة واحدة)` : 'غير متاحة'}
                </td>
              ))}
            </tr>
            <tr>
              <th>الحد الأقصى للمنتجات</th>
              {plans.map((plan) => (
                <td key={plan.id} className="m08-num">
                  <strong>{formatNumber(plan.maxProducts)} منتج</strong>
                </td>
              ))}
            </tr>
            <tr>
              <th>الوصف المختصر</th>
              {plans.map((plan) => (
                <td key={plan.id}>{plan.shortDescription || plan.description || '—'}</td>
              ))}
            </tr>
            <tr>
              <th>أبرز المزايا</th>
              {plans.map((plan) => (
                <td key={plan.id}>
                  {plan.features.length > 0 ? (
                    <ul className="m08-compare-features">
                      {plan.features.map((f, idx) => (
                        <li key={idx}>{f}</li>
                      ))}
                    </ul>
                  ) : (
                    '—'
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
