import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, RequestError } from '../api';
import { PlanComparisonTable, PlanIcon, planAccentStyle } from '../components/PlanVisuals';
import { formatMinor, formatNumber } from '../lib/catalog';
import {
  DOC_STATUS_LABELS,
  DOC_TYPE_LABELS,
  FIELD_LABEL_MAP,
  HISTORY_EVENT_LABELS,
  PAYMENT_STATUS_LABELS,
  REQUEST_STATUS_LABELS,
  REQUEST_TYPE_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  formatBytes,
  formatDateAr,
  formatPlanDuration,
  formatPlanPrice,
  type CommercialProfileDto,
  type NotificationLogDto,
  type RegistrationSettingsDto,
  type StoreEntitlementSummary,
  type SubscriptionDto,
  type SubscriptionHistoryDto,
  type SubscriptionPaymentDto,
  type SubscriptionPlanDto,
  type SubscriptionRequestDto,
  type VendorDocumentDto,
} from '../lib/subscriptions';

type VendorSubscriptionPayload = {
  currency: string;
  store: { id: string; name: string; slug: string; status: string };
  entitlement: StoreEntitlementSummary;
  subscription: SubscriptionDto | null;
  currentPlan: SubscriptionPlanDto | null;
  plans: SubscriptionPlanDto[];
  requests: SubscriptionRequestDto[];
  pendingRequest: SubscriptionRequestDto | null;
  history: SubscriptionHistoryDto[];
  payments: SubscriptionPaymentDto[];
  commercialProfile: CommercialProfileDto | null;
  documents: VendorDocumentDto[];
  notifications: NotificationLogDto[];
  registrationConfig: RegistrationSettingsDto;
};

type RequestIntentType = 'new' | 'free' | 'trial' | 'renewal' | 'upgrade' | 'downgrade' | 'reactivation';

export default function SellerSubscription() {
  const [data, setData] = useState<VendorSubscriptionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selectedAction, setSelectedAction] = useState<{
    plan: SubscriptionPlanDto;
    requestType: RequestIntentType;
    paymentReference: string;
    vendorNotes: string;
  } | null>(null);

  const [commForm, setCommForm] = useState({
    commercialRegNumber: '',
    taxNumber: '',
    nationalIdOrResidence: '',
    businessAddress: '',
    bankIban: '',
  });

  const [docType, setDocType] = useState<'commercial_reg' | 'identity' | 'tax_certificate' | 'freelance_doc' | 'other'>('commercial_reg');
  const [docLabel, setDocLabel] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<VendorSubscriptionPayload>('GET', '/api/vendor/subscription');
      setData(res);
      setCommForm({
        commercialRegNumber: res.commercialProfile?.commercialRegNumber ?? '',
        taxNumber: res.commercialProfile?.taxNumber ?? '',
        nationalIdOrResidence: res.commercialProfile?.nationalIdOrResidence ?? '',
        businessAddress: res.commercialProfile?.businessAddress ?? '',
        bankIban: res.commercialProfile?.bankIban ?? '',
      });
      setError('');
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : 'تعذر تحميل بيانات الاشتراك والتوثيق.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openRequestDrawer(plan: SubscriptionPlanDto, requestType: RequestIntentType) {
    setSelectedAction({
      plan,
      requestType,
      paymentReference: '',
      vendorNotes: '',
    });
    setError('');
    setNotice('');
  }

  async function submitSubscriptionRequest(event: FormEvent) {
    event.preventDefault();
    if (!selectedAction) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api<{ request: SubscriptionRequestDto }>('POST', '/api/vendor/subscription/requests', {
        targetPlanId: selectedAction.plan.id,
        requestType: selectedAction.requestType,
        ...(selectedAction.paymentReference.trim() ? { paymentReference: selectedAction.paymentReference.trim() } : {}),
        ...(selectedAction.vendorNotes.trim() ? { vendorNotes: selectedAction.vendorNotes.trim() } : {}),
      });
      setNotice(`تم إرسال الطلب رقم ${res.request.refNumber} وهو الآن قيد المراجعة الإدارية.`);
      setSelectedAction(null);
      await load();
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : 'تعذر إرسال طلب الاشتراك.');
    } finally {
      setBusy(false);
    }
  }

  async function cancelPendingRequest(id: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('POST', `/api/vendor/subscription/requests/${id}/cancel`);
      setNotice('تم إلغاء الطلب المعلّق بنجاح.');
      await load();
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : 'تعذر إلغاء الطلب.');
    } finally {
      setBusy(false);
    }
  }

  async function saveCommercialProfile(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('PATCH', '/api/vendor/commercial-profile', commForm);
      setNotice('تم حفظ البيانات التجارية لمتجرك.');
      await load();
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : 'تعذر حفظ البيانات التجارية.');
    } finally {
      setBusy(false);
    }
  }

  async function uploadDocument(event: FormEvent) {
    event.preventDefault();
    if (!docFile) {
      setError('اختر ملف الوثيقة أولاً (PDF أو JPG أو PNG أو WebP).');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const formData = new FormData();
      formData.append('docType', docType);
      if (docLabel.trim()) formData.append('label', docLabel.trim());
      formData.append('file', docFile);
      await api('POST', '/api/vendor/documents', formData);
      setNotice('تم رفع الوثيقة بنجاح وتخزينها في المجلد الخاص بانتظار المراجعة.');
      setDocLabel('');
      setDocFile(null);
      await load();
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : 'تعذر رفع الوثيقة.');
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) {
    return <p role="status">جارٍ تحميل بيانات الاشتراك والتوثيق…</p>;
  }
  if (!data) {
    return <div className="error" role="alert">{error || 'تعذر تحميل بيانات الاشتراك.'}</div>;
  }

  const {
    entitlement,
    subscription,
    currentPlan,
    pendingRequest,
    plans,
    requests,
    history,
    payments,
    documents,
    notifications,
    registrationConfig,
    currency,
  } = data;
  const used = entitlement.quota.countedProducts;
  const max = entitlement.maxProducts ?? 0;
  const latestRejectedRequest = requests.find((r) => r.requestStatus === 'rejected');
  const fc = registrationConfig.fieldsConfig;

  function planButtons(plan: SubscriptionPlanDto): Array<{ type: RequestIntentType; label: string }> {
    if (!entitlement.hasSubscription || entitlement.effectiveStatus === 'none') {
      const btns: Array<{ type: RequestIntentType; label: string }> = [];
      if (plan.planKind === 'free') {
        btns.push({ type: 'free', label: 'طلب الباقة المجانية' });
      } else {
        if (plan.trialDays > 0 && entitlement.trialEligible) {
          btns.push({ type: 'trial', label: `بدء تجربة (${formatNumber(plan.trialDays)} يوم)` });
        }
        btns.push({ type: 'new', label: 'طلب الاشتراك' });
      }
      return btns;
    }
    if (entitlement.isSuspended) {
      return [{ type: 'reactivation', label: subscription?.planId === plan.id ? 'طلب إعادة تفعيل' : 'إعادة تفعيل بهذه الباقة' }];
    }
    if (entitlement.isExpired) {
      if (subscription?.planId === plan.id) return [{ type: 'renewal', label: 'طلب تجديد الباقة' }];
      return [{ type: plan.maxProducts >= (subscription?.maxProductsSnapshot ?? 0) ? 'upgrade' : 'downgrade', label: 'انتقال وتفعيل بهذه الباقة' }];
    }
    if (subscription?.planId === plan.id) {
      return [{ type: 'renewal', label: 'طلب تجديد' }];
    }
    if (plan.maxProducts > (subscription?.maxProductsSnapshot ?? 0)) {
      return [{ type: 'upgrade', label: 'ترقية إلى هذه الباقة' }];
    }
    return [{ type: 'downgrade', label: 'تخفيض إلى هذه الباقة' }];
  }

  return (
    <section className="vendor-page m08-page">
      <header className="m08-header">
        <div>
          <span className="eyebrow">عضوية المتجر والباقات</span>
          <h1>اشتراكي والباقات والتوثيق</h1>
          <p>تابع باقة متجرك، استهلاك المنتجات، طلبات الترقية والتجديد، سجل المدفوعات، والملف التجاري ووثائق التوثيق الخاصة.</p>
        </div>
        <button type="button" className="button button-outline" onClick={() => void load()} disabled={loading || busy}>
          تحديث الحالة
        </button>
      </header>

      {error && <div className="error" role="alert">{error}</div>}
      {notice && <div className="m08-alert is-success" role="status">{notice}</div>}

      {/* Contextual Status Alerts */}
      {entitlement.isSuspended && (
        <div className="m08-alert is-danger" role="alert">
          <strong>الاشتراك موقوف مؤقتاً</strong>
          <span>{entitlement.blockReason}</span>
          <span>تم إخفاء المتجر ومنتجاته عن الزوار مع الحفاظ على كامل بياناتك. تواصل مع الإدارة أو اطلب إعادة التفعيل.</span>
        </div>
      )}

      {!entitlement.isSuspended && entitlement.isExpired && (
        <div className="m08-alert is-danger" role="alert">
          <strong>انتهت صلاحية الاشتراك</strong>
          <span>{entitlement.blockReason}</span>
          <span>يمكنك استعراض منتجاتك وحذف ما لا تحتاجه، وتقديم طلب تجديد أو ترقية أدناه لاستعادة الظهور.</span>
        </div>
      )}

      {!entitlement.isSuspended && !entitlement.isExpired && entitlement.isOverLimitBlocked && (
        <div className="m08-alert is-danger" role="alert">
          <strong>تجاوز الحد المسموح للمنتجات ({formatNumber(used)} من {formatNumber(max)})</strong>
          <span>{entitlement.blockReason}</span>
          <div className="m08-actions-row">
            <Link className="button" to="/seller/products">الانتقال لحذف {formatNumber(entitlement.excessProductsCount)} منتج</Link>
          </div>
        </div>
      )}

      {!entitlement.isSuspended && !entitlement.isExpired && entitlement.isExpiringSoon && (
        <div className="m08-alert is-warning" role="status">
          <strong>تنبيه: اشتراكك ينتهي خلال {formatNumber(entitlement.daysRemaining ?? 0)} يوم</strong>
          <span>بادر بطلب التجديد قبل انتهاء المدة لتفادي إخفاء المتجر والمنتجات تلقائياً.</span>
        </div>
      )}

      {!entitlement.hasSubscription && (
        <div className={`m08-alert${entitlement.requireActiveSubscription ? ' is-warning' : ''}`}>
          <strong>لا يوجد اشتراك مفعّل حالياً لمتجرك</strong>
          <span>
            {entitlement.requireActiveSubscription
              ? 'يتطلب النظام حالياً اشتراكاً مفعلاً لإظهار المتجر للعامة وإضافة المنتجات. اختر الباقة المناسبة من القائمة أدناه.'
              : 'اختر باقة مجانية أو تجريبية أو مدفوعة لرفع حدود متجرك وتوثيقه.'}
          </span>
        </div>
      )}

      {pendingRequest && (
        <div className="m08-alert is-warning" role="status">
          <div className="m08-panel-head">
            <strong>لديك طلب اشتراك قيد المراجعة ({pendingRequest.refNumber})</strong>
            <button type="button" className="button button-outline" disabled={busy} onClick={() => void cancelPendingRequest(pendingRequest.id)}>
              إلغاء الطلب المعلّق
            </button>
          </div>
          <div className="m08-meta-line">
            <span>النوع: {REQUEST_TYPE_LABELS[pendingRequest.requestType] ?? pendingRequest.requestType}</span>
            <span>·</span>
            <span>الباقة: {pendingRequest.planNameSnapshot}</span>
            <span>·</span>
            <span>الدفع: {PAYMENT_STATUS_LABELS[pendingRequest.paymentStatus] ?? pendingRequest.paymentStatus}</span>
          </div>
        </div>
      )}

      {!pendingRequest && latestRejectedRequest && (
        <div className="m08-alert is-danger">
          <strong>تم رفض الطلب {latestRejectedRequest.refNumber}</strong>
          <span>السبب: {latestRejectedRequest.rejectionReason || 'لم يُذكر سبب محدد.'}</span>
        </div>
      )}

      {/* Current Subscription & Quota Summary */}
      <section className="m08-panel">
        <div className="m08-panel-head">
          <div className="m08-plan-head">
            {currentPlan && (
              <span className="m08-plan-icon-badge" style={planAccentStyle(currentPlan.accentColor)}>
                <PlanIcon icon={currentPlan.icon} size={20} />
              </span>
            )}
            <div>
              <h2>ملخص الاشتراك واستهلاك المنتجات</h2>
              {currentPlan?.shortDescription && (
                <div className="muted small">{currentPlan.shortDescription}</div>
              )}
            </div>
          </div>
          <span className="m08-state-label">
            الحالة: {SUBSCRIPTION_STATUS_LABELS[entitlement.effectiveStatus] ?? entitlement.effectiveStatus}
          </span>
        </div>

        <div className="m08-kpi-grid">
          <article className="m08-kpi-card">
            <span>الباقة المعتمدة</span>
            <strong>{subscription?.planNameSnapshot ?? 'دون باقة'}</strong>
            <small>
              {subscription
                ? subscription.isTrial
                  ? 'فترة تجريبية'
                  : subscription.isFreePlan
                    ? 'مجانية'
                    : `${formatMinor(subscription.priceMinorSnapshot, subscription.currencySnapshot)} · ${PAYMENT_STATUS_LABELS[subscription.manualPaymentStatus] ?? subscription.manualPaymentStatus}`
                : 'اختر باقة للبدء'}
            </small>
          </article>
          <article className="m08-kpi-card">
            <span>استهلاك المنتجات</span>
            <strong className="m08-num">
              {entitlement.hasSubscription
                ? `${formatNumber(used)} / ${formatNumber(max)}`
                : `${formatNumber(used)} منتج`}
            </strong>
            <small>المؤرشفة ({formatNumber(entitlement.quota.archivedProducts)}) لا تُحتسب</small>
          </article>
          <article className="m08-kpi-card">
            <span>تاريخ الانتهاء</span>
            <strong className="m08-num">{subscription ? formatDateAr(subscription.expiresAt) : '—'}</strong>
            <small>{subscription ? `المتبقي ${formatNumber(entitlement.daysRemaining ?? 0)} يوم` : 'دون تاريخ انتهاء'}</small>
          </article>
          <article className="m08-kpi-card">
            <span>التحصيل والظهور</span>
            <strong>{entitlement.canBePublic ? 'متاح ومؤهل' : 'مخفي مؤقتاً'}</strong>
            <small>
              {subscription && subscription.paidAmountMinor !== null && subscription.paidAmountMinor > 0
                ? `المسدّد: ${formatMinor(subscription.paidAmountMinor, subscription.currencySnapshot)}`
                : entitlement.canCreateProducts
                  ? 'يسمح بإضافة منتجات'
                  : 'الإضافة متوقفة حالياً'}
            </small>
          </article>
        </div>

        {entitlement.hasSubscription && (
          <div className="m08-quota-box">
            <div className="m08-panel-head">
              <span className="small">مقياس الحصة: كل منتج بسيط = 1، وكل منتج متغير = 1 مهما بلغ عدد متغيراته.</span>
              <span className="small m08-num">{formatNumber(used)} من {formatNumber(max)}</span>
            </div>
            <progress
              className={`m08-quota-progress${used > max ? ' is-over' : ''}`}
              value={Math.min(used, Math.max(1, max))}
              max={Math.max(1, max)}
              aria-label="نسبة استهلاك حصة المنتجات"
            />
          </div>
        )}

        {subscription?.termsSnapshot && (
          <p className="muted small">شروط الباقة المعتمدة: {subscription.termsSnapshot}</p>
        )}
      </section>

      {/* Request Submission Form Drawer */}
      {selectedAction && (
        <form className="m08-panel" onSubmit={(e) => void submitSubscriptionRequest(e)}>
          <div className="m08-panel-head">
            <h3>
              تأكيد طلب: {REQUEST_TYPE_LABELS[selectedAction.requestType]} — {selectedAction.plan.name}
            </h3>
            <button type="button" className="button button-outline" onClick={() => setSelectedAction(null)}>إغلاق</button>
          </div>

          {selectedAction.requestType === 'downgrade' && used > selectedAction.plan.maxProducts && (
            <div className="m08-alert is-warning" role="alert">
              <strong>تنبيه قبل التخفيض</strong>
              <span>
                لديك حالياً {formatNumber(used)} منتج، والباقة المختارة تسمح بحد أقصى {formatNumber(selectedAction.plan.maxProducts)} منتج.
                عند اعتماد التخفيض سيتجاوز متجرك الحد بـ {formatNumber(used - selectedAction.plan.maxProducts)} منتج وسيتم إخفاء المتجر ومنتجاته حتى حذف الفائض.
              </span>
            </div>
          )}

          <div className="m08-meta-line">
            <span>السعر: {selectedAction.requestType === 'trial' ? 'تجربة مجانية' : formatPlanPrice(selectedAction.plan.planKind, selectedAction.plan.priceMinor, selectedAction.plan.currency || currency)}</span>
            <span>·</span>
            <span>
              المدة:{' '}
              {selectedAction.requestType === 'trial'
                ? `${formatNumber(selectedAction.plan.trialDays)} يوم`
                : formatPlanDuration(selectedAction.plan.durationValue, selectedAction.plan.durationUnit)}
            </span>
            <span>·</span>
            <span>الحد الأقصى: {formatNumber(selectedAction.plan.maxProducts)} منتج</span>
          </div>

          <div className="m08-form-grid">
            {selectedAction.plan.planKind === 'paid' && selectedAction.requestType !== 'trial' && (
              <div className="m08-field">
                <label htmlFor="req-vendor-pay-ref">مرجع الحوالة / الدفع اليدوي (اختياري)</label>
                <input
                  id="req-vendor-pay-ref"
                  dir="ltr"
                  placeholder="BANK-REF-1234"
                  value={selectedAction.paymentReference}
                  onChange={(e) => setSelectedAction({ ...selectedAction, paymentReference: e.target.value })}
                />
              </div>
            )}
            <div className="m08-field">
              <label htmlFor="req-vendor-notes">ملاحظات للإدارة (اختياري)</label>
              <input
                id="req-vendor-notes"
                value={selectedAction.vendorNotes}
                onChange={(e) => setSelectedAction({ ...selectedAction, vendorNotes: e.target.value })}
              />
            </div>
          </div>

          <button type="submit" className="button" disabled={busy || Boolean(pendingRequest)}>
            {busy ? 'جارٍ الإرسال…' : 'إرسال الطلب للمراجعة الإدارية'}
          </button>
        </form>
      )}

      {/* Available Plans Cards + Comparison */}
      <section className="m08-panel">
        <div className="m08-panel-head">
          <h2>الباقات المتاحة</h2>
          <span className="muted small">لا يمكن فتح أكثر من طلب معلّق واحد في نفس الوقت.</span>
        </div>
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
                  <PlanIcon icon={plan.icon} size={20} />
                </span>
                <div className="m08-plan-head-text">
                  <div className="m08-meta-line">
                    <span>{plan.planKind === 'free' ? 'مجانية' : 'مدفوعة'}</span>
                    {subscription?.planId === plan.id && <><span>·</span><strong className="m08-plan-accent-text">باقتك الحالية</strong></>}
                    {plan.trialDays > 0 && <><span>·</span><span>تجربة {formatNumber(plan.trialDays)} يوم</span></>}
                  </div>
                  <h3>{plan.name}</h3>
                  {plan.shortDescription && <p className="m08-plan-short">{plan.shortDescription}</p>}
                </div>
              </div>

              {plan.description && <p className="muted small m08-plan-desc">{plan.description}</p>}

              <div className="m08-plan-price">
                {formatPlanPrice(plan.planKind, plan.priceMinor, plan.currency || currency)}
                <div className="m08-meta-line">
                  <span>المدة: {formatPlanDuration(plan.durationValue, plan.durationUnit)}</span>
                  <span>·</span>
                  <span>الحد: {formatNumber(plan.maxProducts)} منتج</span>
                </div>
              </div>

              {plan.features.length > 0 && (
                <ul className="m08-plan-features">
                  {plan.features.map((f, idx) => <li key={idx}>{f}</li>)}
                </ul>
              )}

              <div className="m08-plan-actions">
                {planButtons(plan).map((btn) => (
                  <button
                    key={btn.type}
                    type="button"
                    className={btn.type === 'downgrade' ? 'button button-outline' : 'button'}
                    disabled={busy || Boolean(pendingRequest)}
                    onClick={() => openRequestDrawer(plan, btn.type)}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </article>
          ))}
          {!plans.length && <p className="muted">لا توجد باقات متاحة حالياً.</p>}
        </div>
      </section>

      <PlanComparisonTable plans={plans} currency={currency} currentPlanId={subscription?.planId} />

      {/* Commercial Info & Private Verification Documents */}
      <div className="m08-split">
        <form className="m08-panel" onSubmit={(e) => void saveCommercialProfile(e)}>
          <h2>البيانات التجارية والضريبية</h2>
          <p className="muted small">حقول البيانات تُدار وفق إعدادات المنصة وتُحفظ بشكل خاص لإدارة التوثيق.</p>
          <div className="m08-form-grid">
            {fc.commercialRegNumber !== 'not_required' && (
              <div className="m08-field">
                <label htmlFor="comm-reg">{FIELD_LABEL_MAP.commercialRegNumber}{fc.commercialRegNumber === 'required' ? ' *' : ''}</label>
                <input id="comm-reg" dir="ltr" required={fc.commercialRegNumber === 'required'} value={commForm.commercialRegNumber} onChange={(e) => setCommForm({ ...commForm, commercialRegNumber: e.target.value })} />
              </div>
            )}
            {fc.taxNumber !== 'not_required' && (
              <div className="m08-field">
                <label htmlFor="comm-tax">{FIELD_LABEL_MAP.taxNumber}{fc.taxNumber === 'required' ? ' *' : ''}</label>
                <input id="comm-tax" dir="ltr" required={fc.taxNumber === 'required'} value={commForm.taxNumber} onChange={(e) => setCommForm({ ...commForm, taxNumber: e.target.value })} />
              </div>
            )}
            {fc.nationalIdOrResidence !== 'not_required' && (
              <div className="m08-field">
                <label htmlFor="comm-nid">{FIELD_LABEL_MAP.nationalIdOrResidence}{fc.nationalIdOrResidence === 'required' ? ' *' : ''}</label>
                <input id="comm-nid" dir="ltr" required={fc.nationalIdOrResidence === 'required'} value={commForm.nationalIdOrResidence} onChange={(e) => setCommForm({ ...commForm, nationalIdOrResidence: e.target.value })} />
              </div>
            )}
            {fc.bankIban !== 'not_required' && (
              <div className="m08-field">
                <label htmlFor="comm-iban">{FIELD_LABEL_MAP.bankIban}{fc.bankIban === 'required' ? ' *' : ''}</label>
                <input id="comm-iban" dir="ltr" required={fc.bankIban === 'required'} value={commForm.bankIban} onChange={(e) => setCommForm({ ...commForm, bankIban: e.target.value })} />
              </div>
            )}
            {fc.businessAddress !== 'not_required' && (
              <div className="m08-field m08-span-2">
                <label htmlFor="comm-addr">{FIELD_LABEL_MAP.businessAddress}{fc.businessAddress === 'required' ? ' *' : ''}</label>
                <textarea id="comm-addr" rows={2} required={fc.businessAddress === 'required'} value={commForm.businessAddress} onChange={(e) => setCommForm({ ...commForm, businessAddress: e.target.value })} />
              </div>
            )}
          </div>
          <button type="submit" className="button" disabled={busy}>حفظ البيانات التجارية</button>
        </form>

        <section className="m08-panel">
          <h2>وثائق التوثيق الخاصة</h2>
          <p className="muted small">
            تُحفظ الوثائق في مسار خاص محمي بصلاحيات المالك والإدارة فقط (PDF أو JPG أو PNG أو WebP بحد أقصى {formatBytes(registrationConfig.maxDocumentSizeBytes)}).
          </p>
          <form className="m08-form-grid" onSubmit={(e) => void uploadDocument(e)}>
            <div className="m08-field">
              <label htmlFor="vendor-doc-type">نوع الوثيقة</label>
              <select id="vendor-doc-type" value={docType} onChange={(e) => setDocType(e.target.value as typeof docType)}>
                {Object.entries(DOC_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="m08-field">
              <label htmlFor="vendor-doc-label">وصف مختصر (اختياري)</label>
              <input id="vendor-doc-label" value={docLabel} onChange={(e) => setDocLabel(e.target.value)} />
            </div>
            <div className="m08-field m08-span-2">
              <label htmlFor="vendor-doc-file">ملف الوثيقة</label>
              <input id="vendor-doc-file" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setDocFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="m08-span-2">
              <button type="submit" className="button" disabled={busy || !docFile}>رفع الوثيقة للتوثيق</button>
            </div>
          </form>

          <div className="m08-table-scroll">
            <table className="m08-table">
              <thead>
                <tr>
                  <th>الوثيقة</th>
                  <th>الملف</th>
                  <th>الحالة</th>
                  <th>عرض</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => (
                  <tr key={doc.id}>
                    <td>
                      <strong>{doc.label}</strong>
                      <div className="m08-meta-line">{DOC_TYPE_LABELS[doc.docType] ?? doc.docType}</div>
                    </td>
                    <td>
                      <div dir="ltr">{doc.originalName}</div>
                      <div className="m08-meta-line m08-num">{formatBytes(doc.byteSize)} · {formatDateAr(doc.createdAt)}</div>
                    </td>
                    <td>
                      <strong>{DOC_STATUS_LABELS[doc.status] ?? doc.status}</strong>
                      {doc.rejectionReason && <div className="m08-meta-line">{doc.rejectionReason}</div>}
                    </td>
                    <td>
                      <a className="button button-outline" href={doc.downloadUrl} target="_blank" rel="noreferrer">فتح</a>
                    </td>
                  </tr>
                ))}
                {!documents.length && <tr><td colSpan={4} className="muted">لم ترفع وثائق توثيق بعد.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Payments Ledger for Seller */}
      <section className="m08-panel">
        <div className="m08-panel-head">
          <h2>سجل المدفوعات والتحصيل</h2>
          <span className="muted small">سجل تاريخي محفوظ عبر التجديدات والترقيات</span>
        </div>
        <div className="m08-table-scroll">
          <table className="m08-table">
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>الباقة</th>
                <th>الحالة</th>
                <th>المبلغ</th>
                <th>المرجع والملاحظة</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="m08-num">{formatDateAr(p.paidAt ?? p.createdAt)}</td>
                  <td><strong>{p.planNameSnapshot}</strong></td>
                  <td>{PAYMENT_STATUS_LABELS[p.paymentStatus] ?? p.paymentStatus}</td>
                  <td className="m08-num"><strong>{formatMinor(p.amountMinor, p.currency)}</strong></td>
                  <td>
                    {p.paymentReference && <div dir="ltr">{p.paymentReference}</div>}
                    {p.note && <div className="m08-meta-line">{p.note}</div>}
                    {!p.paymentReference && !p.note && '—'}
                  </td>
                </tr>
              ))}
              {!payments.length && <tr><td colSpan={5} className="muted">لا توجد حركات مالية مسجلة حتى الآن.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {/* Requests History & Notifications */}
      <div className="m08-split">
        <section className="m08-panel">
          <h3>سجل طلبات الاشتراك</h3>
          <div className="m08-table-scroll">
            <table className="m08-table">
              <thead>
                <tr>
                  <th>المرجع</th>
                  <th>النوع والباقة</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="m08-num">
                      <strong dir="ltr">{r.refNumber}</strong>
                      <div className="m08-meta-line">{formatDateAr(r.createdAt)}</div>
                    </td>
                    <td>
                      <div>{REQUEST_TYPE_LABELS[r.requestType] ?? r.requestType} · {r.planNameSnapshot}</div>
                      <div className="m08-meta-line">{PAYMENT_STATUS_LABELS[r.paymentStatus] ?? r.paymentStatus}</div>
                    </td>
                    <td>
                      <strong>{REQUEST_STATUS_LABELS[r.requestStatus] ?? r.requestStatus}</strong>
                      {r.rejectionReason && <div className="m08-meta-line">{r.rejectionReason}</div>}
                    </td>
                  </tr>
                ))}
                {!requests.length && <tr><td colSpan={3} className="muted">لا توجد طلبات مسجلة.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="m08-panel">
          <h3>تنبيهات وسجل الاشتراك</h3>
          <div className="m08-timeline">
            {notifications.map((n) => (
              <article key={n.id} className="m08-timeline-item">
                <div>
                  <strong>{n.title}</strong>
                  <div className="muted small">{n.body}</div>
                  {n.threadId && <Link className="small" to="/messages">عرض في المراسلات</Link>}
                </div>
                <time className="m08-num muted small">{formatDateAr(n.sentAt)}</time>
              </article>
            ))}
            {history.slice(0, 6).map((h) => (
              <article key={h.id} className="m08-timeline-item">
                <div>
                  <strong>{HISTORY_EVENT_LABELS[h.eventType] ?? h.eventType}</strong>
                  <div className="m08-meta-line">
                    {h.previousStatus && <span>{SUBSCRIPTION_STATUS_LABELS[h.previousStatus] ?? h.previousStatus}</span>}
                    {h.newStatus && <><span>←</span><span>{SUBSCRIPTION_STATUS_LABELS[h.newStatus] ?? h.newStatus}</span></>}
                  </div>
                </div>
                <time className="m08-num muted small">{formatDateAr(h.createdAt)}</time>
              </article>
            ))}
            {!notifications.length && !history.length && <p className="muted small">لا توجد تنبيهات أو أحداث مسجلة بعد.</p>}
          </div>
        </section>
      </div>
    </section>
  );
}
