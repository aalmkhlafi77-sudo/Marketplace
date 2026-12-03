import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api, RequestError } from '../api';
import type { User } from '../App';
import CityPicker from '../components/CityPicker';
import { PlanIcon, planAccentStyle } from '../components/PlanVisuals';
import { formatNumber } from '../lib/catalog';
import {
  formatPlanDuration,
  formatPlanPrice,
  type FieldMode,
  type RegistrationFieldsConfig,
  type SubscriptionPlanDto,
} from '../lib/subscriptions';

type RegistrationConfigResponse = {
  currency: string;
  fieldsConfig: RegistrationFieldsConfig;
  requireActiveSubscription: boolean;
  allowPublicPlanSelectionOnRegister: boolean;
  requireDocumentsBeforeStoreApproval: boolean;
  maxDocumentSizeBytes: number;
  plans: SubscriptionPlanDto[];
};

const DEFAULT_FIELDS: RegistrationFieldsConfig = {
  commercialRegNumber: 'optional',
  taxNumber: 'optional',
  nationalIdOrResidence: 'optional',
  businessAddress: 'optional',
  bankIban: 'not_required',
  commercialRegDoc: 'optional',
  identityDoc: 'optional',
  city: 'optional',
  description: 'optional',
  contactChannel: 'optional',
};

function labelWithRequirement(base: string, mode: FieldMode): string {
  return mode === 'required' ? base : `${base} (اختياري)`;
}

export default function VendorRegister({ onLogin }: { onLogin: (user: User) => void }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialPlanSlugOrId = searchParams.get('plan') ?? '';

  const [config, setConfig] = useState<RegistrationConfigResponse | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [storeName, setStoreName] = useState('');
  const [slug, setSlug] = useState('');
  const [cityId, setCityId] = useState('');
  const [description, setDescription] = useState('');
  const [channelType, setChannelType] = useState<'whatsapp' | 'phone' | 'email'>('whatsapp');
  const [channelValue, setChannelValue] = useState('');

  const [commercialRegNumber, setCommercialRegNumber] = useState('');
  const [taxNumber, setTaxNumber] = useState('');
  const [nationalIdOrResidence, setNationalIdOrResidence] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [bankIban, setBankIban] = useState('');

  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [selectedRequestType, setSelectedRequestType] = useState<'new' | 'free' | 'trial'>('new');

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api<RegistrationConfigResponse>('GET', '/api/vendor-registration/config')
      .then((res) => {
        if (!alive) return;
        setConfig(res);
        if (initialPlanSlugOrId && res.plans.length > 0) {
          const matched = res.plans.find(
            (p) => p.id === initialPlanSlugOrId || p.slug === initialPlanSlugOrId,
          );
          if (matched) {
            setSelectedPlanId(matched.id);
            setSelectedRequestType(
              matched.trialDays > 0 ? 'trial' : matched.planKind === 'free' ? 'free' : 'new',
            );
          }
        }
      })
      .catch(() => {
        // Fallback silently to default optional field configuration
      });
    return () => {
      alive = false;
    };
  }, [initialPlanSlugOrId]);

  const fc = config?.fieldsConfig ?? DEFAULT_FIELDS;
  const plans = config?.allowPublicPlanSelectionOnRegister ? config.plans : [];
  const currency = config?.currency ?? 'SAR';

  const hasCommercialSection =
    fc.commercialRegNumber !== 'not_required' ||
    fc.taxNumber !== 'not_required' ||
    fc.nationalIdOrResidence !== 'not_required' ||
    fc.businessAddress !== 'not_required' ||
    fc.bankIban !== 'not_required' ||
    fc.commercialRegDoc !== 'not_required' ||
    fc.identityDoc !== 'not_required';

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? null;

  function choosePlan(plan: SubscriptionPlanDto, preferTrial: boolean) {
    if (selectedPlanId === plan.id && !preferTrial && selectedRequestType !== 'trial') {
      setSelectedPlanId('');
      setSelectedRequestType('new');
      return;
    }
    setSelectedPlanId(plan.id);
    if (preferTrial && plan.trialDays > 0) {
      setSelectedRequestType('trial');
    } else if (plan.planKind === 'free') {
      setSelectedRequestType('free');
    } else {
      setSelectedRequestType('new');
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (fc.city === 'required' && !cityId) {
      setError('المدينة مطلوبة حسب إعدادات التسجيل.');
      return;
    }
    if (fc.description === 'required' && !description.trim()) {
      setError('نبذة المتجر مطلوبة حسب إعدادات التسجيل.');
      return;
    }
    if (fc.contactChannel === 'required' && !channelValue.trim()) {
      setError('قناة تواصل عامة واحدة على الأقل مطلوبة.');
      return;
    }

    setBusy(true);
    try {
      const result = await api<{ user: User }>('POST', '/api/auth/register-vendor', {
        displayName,
        email,
        password,
        storeName,
        ...(slug.trim() ? { slug: slug.trim().toLowerCase() } : {}),
        ...(cityId ? { cityId } : {}),
        description,
        contactChannels: channelValue.trim() ? [{ type: channelType, value: channelValue.trim() }] : [],
        ...(commercialRegNumber.trim() ? { commercialRegNumber: commercialRegNumber.trim() } : {}),
        ...(taxNumber.trim() ? { taxNumber: taxNumber.trim() } : {}),
        ...(nationalIdOrResidence.trim()
          ? { nationalIdOrResidence: nationalIdOrResidence.trim() }
          : {}),
        ...(businessAddress.trim() ? { businessAddress: businessAddress.trim() } : {}),
        ...(bankIban.trim() ? { bankIban: bankIban.trim() } : {}),
        ...(selectedPlanId ? { selectedPlanId, selectedRequestType } : {}),
      });
      onLogin(result.user);
      navigate('/seller');
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : 'تعذر إرسال طلب التسجيل. حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <Link to="/">الرئيسية</Link>
        <span aria-hidden="true">/</span>
        <Link to="/register">إنشاء حساب</Link>
        <span aria-hidden="true">/</span>
        <span>التسجيل كتاجر</span>
      </nav>
      <div className="auth-layout">
        <div className="auth-intro">
          <span className="eyebrow">لأصحاب المتاجر</span>
          <h1>ابدأ حضور متجرك في Marketplace</h1>
          <p>
            أنشئ حساب التاجر وملف المتجر. التسجيل لا يعني اعتماد المتجر أو تمكينه من البيع؛ حالة
            المتجر والباقة تُدار وفق إجراءات المنصة.
          </p>
          {config?.requireActiveSubscription && (
            <div className="m08-alert is-warning">
              <strong>ملاحظة الاشتراك:</strong> تتطلب المنصة وجود باقة مفعلة قبل نشر المنتجات أو
              ظهور المتجر للعملاء.
            </div>
          )}
        </div>
        <div className="auth-form-wrap">
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <form className="panel vendor-register-form" onSubmit={submit}>
            <h2>بيانات الحساب</h2>
            <div className="field">
              <label htmlFor="vendor-display-name">الاسم المعروض</label>
              <input
                id="vendor-display-name"
                autoComplete="name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                required
                maxLength={100}
              />
            </div>
            <div className="field">
              <label htmlFor="vendor-email">البريد الإلكتروني</label>
              <input
                id="vendor-email"
                type="email"
                dir="ltr"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                maxLength={254}
              />
            </div>
            <div className="field">
              <label htmlFor="vendor-password">كلمة المرور (10 أحرف على الأقل)</label>
              <input
                id="vendor-password"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                minLength={10}
                maxLength={200}
              />
            </div>

            <h2>ملف المتجر</h2>
            <div className="field">
              <label htmlFor="store-name">اسم المتجر</label>
              <input
                id="store-name"
                value={storeName}
                onChange={(event) => setStoreName(event.target.value)}
                required
                minLength={2}
                maxLength={120}
              />
            </div>
            <div className="field">
              <label htmlFor="store-slug">الرابط المختصر (اختياري، أحرف لاتينية وأرقام وشرطات)</label>
              <input
                id="store-slug"
                dir="ltr"
                autoComplete="off"
                value={slug}
                onChange={(event) => setSlug(event.target.value.toLowerCase())}
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                minLength={3}
                maxLength={60}
                placeholder="store-name"
              />
              <small className="field-help">إن تركته فارغاً، ينشئ الخادم رابطاً تلقائياً.</small>
            </div>

            {fc.city !== 'not_required' && (
              <CityPicker
                label={labelWithRequirement('المدينة', fc.city)}
                value={cityId}
                onChange={setCityId}
                emptyLabel="لم أحدد مدينة"
              />
            )}

            {fc.description !== 'not_required' && (
              <div className="field">
                <label htmlFor="store-description">
                  {labelWithRequirement('نبذة عن المتجر', fc.description)}
                </label>
                <textarea
                  id="store-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  required={fc.description === 'required'}
                  maxLength={2000}
                  rows={4}
                />
              </div>
            )}

            {fc.contactChannel !== 'not_required' && (
              <fieldset className="channel-fieldset">
                <legend>{labelWithRequirement('قناة تواصل عامة للمتجر', fc.contactChannel)}</legend>
                <div className="channel-entry">
                  <label className="sr-only" htmlFor="channel-type">
                    نوع القناة
                  </label>
                  <select
                    id="channel-type"
                    value={channelType}
                    onChange={(event) => setChannelType(event.target.value as typeof channelType)}
                  >
                    <option value="whatsapp">واتساب</option>
                    <option value="phone">هاتف</option>
                    <option value="email">بريد إلكتروني</option>
                  </select>
                  <label className="sr-only" htmlFor="channel-value">
                    قيمة قناة التواصل
                  </label>
                  <input
                    id="channel-value"
                    type={channelType === 'email' ? 'email' : 'text'}
                    dir="ltr"
                    value={channelValue}
                    onChange={(event) => setChannelValue(event.target.value)}
                    required={fc.contactChannel === 'required'}
                    maxLength={200}
                    placeholder={
                      channelType === 'whatsapp' || channelType === 'phone'
                        ? '+966…'
                        : 'name@example.com'
                    }
                  />
                </div>
                <small className="field-help">
                  استخدم بيانات تواصل مخصصة للنشر العام فقط، وليس بيانات خاصة بالحساب.
                </small>
              </fieldset>
            )}

            {hasCommercialSection && (
              <>
                <h2>بيانات النشاط التجاري والتوثيق</h2>
                {fc.commercialRegNumber !== 'not_required' && (
                  <div className="field">
                    <label htmlFor="vendor-cr-number">
                      {labelWithRequirement('رقم السجل التجاري / وثيقة العمل الحر', fc.commercialRegNumber)}
                    </label>
                    <input
                      id="vendor-cr-number"
                      dir="ltr"
                      value={commercialRegNumber}
                      onChange={(e) => setCommercialRegNumber(e.target.value)}
                      required={fc.commercialRegNumber === 'required'}
                      maxLength={120}
                    />
                  </div>
                )}
                {fc.taxNumber !== 'not_required' && (
                  <div className="field">
                    <label htmlFor="vendor-tax-number">
                      {labelWithRequirement('الرقم الضريبي', fc.taxNumber)}
                    </label>
                    <input
                      id="vendor-tax-number"
                      dir="ltr"
                      value={taxNumber}
                      onChange={(e) => setTaxNumber(e.target.value)}
                      required={fc.taxNumber === 'required'}
                      maxLength={120}
                    />
                  </div>
                )}
                {fc.nationalIdOrResidence !== 'not_required' && (
                  <div className="field">
                    <label htmlFor="vendor-national-id">
                      {labelWithRequirement('رقم الهوية الوطنية أو الإقامة', fc.nationalIdOrResidence)}
                    </label>
                    <input
                      id="vendor-national-id"
                      dir="ltr"
                      value={nationalIdOrResidence}
                      onChange={(e) => setNationalIdOrResidence(e.target.value)}
                      required={fc.nationalIdOrResidence === 'required'}
                      maxLength={120}
                    />
                  </div>
                )}
                {fc.businessAddress !== 'not_required' && (
                  <div className="field">
                    <label htmlFor="vendor-business-address">
                      {labelWithRequirement('عنوان النشاط التجاري', fc.businessAddress)}
                    </label>
                    <textarea
                      id="vendor-business-address"
                      rows={2}
                      value={businessAddress}
                      onChange={(e) => setBusinessAddress(e.target.value)}
                      required={fc.businessAddress === 'required'}
                      maxLength={1000}
                    />
                  </div>
                )}
                {fc.bankIban !== 'not_required' && (
                  <div className="field">
                    <label htmlFor="vendor-bank-iban">
                      {labelWithRequirement('رقم الآيبان البنكي (IBAN)', fc.bankIban)}
                    </label>
                    <input
                      id="vendor-bank-iban"
                      dir="ltr"
                      value={bankIban}
                      onChange={(e) => setBankIban(e.target.value)}
                      required={fc.bankIban === 'required'}
                      maxLength={80}
                    />
                  </div>
                )}
                {(fc.commercialRegDoc !== 'not_required' || fc.identityDoc !== 'not_required') && (
                  <div className="m08-alert">
                    <strong>ملفات التوثيق الخاصة:</strong>{' '}
                    {config?.requireDocumentsBeforeStoreApproval
                      ? 'يتطلب اعتماد المتجر رفع وثائق التوثيق المطلوبة في المنطقة الخاصة بعد تسجيل الدخول مباشرة.'
                      : 'يمكنك رفع ملفات السجل التجاري أو إثبات الهوية بشكل خاص ومشفر من تبويب «الاشتراك والتوثيق» داخل لوحة البائع.'}
                  </div>
                )}
              </>
            )}

            {plans.length > 0 && (
              <fieldset className="channel-fieldset">
                <legend>اختيار باقة اشتراك مبدئية (اختياري)</legend>
                <p className="field-help">
                  يمكنك اختيار باقة الآن لإرسال طلب الاشتراك مع تسجيل المتجر، أو مراجعة التفاصيل في{' '}
                  <Link to="/plans" target="_blank">
                    صفحة الباقات
                  </Link>
                  .
                </p>
                <div className="m08-timeline">
                  {plans.map((plan) => {
                    const isPicked = selectedPlanId === plan.id;
                    return (
                      <div
                        key={plan.id}
                        className="m08-reg-matrix-item m08-plan-themed"
                        style={planAccentStyle(plan.accentColor)}
                      >
                        <div className="m08-panel-head">
                          <div className="m08-plan-head">
                            <span className="m08-plan-icon-badge is-sm">
                              <PlanIcon icon={plan.icon} size={16} />
                            </span>
                            <div>
                              <strong>{plan.name}</strong>
                              {plan.shortDescription && (
                                <div className="m08-meta-line">{plan.shortDescription}</div>
                              )}
                            </div>
                          </div>
                          <span className="m08-num">
                            {formatPlanPrice(plan.planKind, plan.priceMinor, currency)} /{' '}
                            {formatPlanDuration(plan.durationValue, plan.durationUnit)}
                          </span>
                        </div>
                        <small className="m08-meta-line">
                          الحد الأقصى: {formatNumber(plan.maxProducts)} منتج
                          {plan.trialDays > 0 && ` · تجربة ${formatNumber(plan.trialDays)} يوم`}
                        </small>
                        <div className="m08-actions-row">
                          <button
                            type="button"
                            className={`button ${isPicked && selectedRequestType !== 'trial' ? '' : 'button-outline'}`}
                            onClick={() => choosePlan(plan, false)}
                          >
                            {isPicked && selectedRequestType !== 'trial'
                              ? 'تم اختيار الباقة ✓'
                              : plan.planKind === 'free'
                                ? 'اختيار الباقة المجانية'
                                : 'طلب هذه الباقة'}
                          </button>
                          {plan.trialDays > 0 && (
                            <button
                              type="button"
                              className={`button ${isPicked && selectedRequestType === 'trial' ? '' : 'button-outline'}`}
                              onClick={() => choosePlan(plan, true)}
                            >
                              {isPicked && selectedRequestType === 'trial'
                                ? 'تجربة مجانية مختارة ✓'
                                : `تجربة ${formatNumber(plan.trialDays)} يوم`}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {selectedPlan && (
                  <small className="field-help">
                    الاختيار المبدئي: <strong>{selectedPlan.name}</strong> (
                    {selectedRequestType === 'trial'
                      ? 'طلب فترة تجريبية'
                      : selectedRequestType === 'free'
                        ? 'باقة مجانية'
                        : 'اشتراك جديد'}
                    ) —{' '}
                    <button
                      type="button"
                      className="button button-outline"
                      onClick={() => {
                        setSelectedPlanId('');
                        setSelectedRequestType('new');
                      }}
                    >
                      إلغاء اختيار الباقة
                    </button>
                  </small>
                )}
              </fieldset>
            )}

            <button className="button" type="submit" disabled={busy}>
              {busy ? 'جارٍ إنشاء الحساب والمتجر…' : 'إنشاء حساب التاجر'}
            </button>
            <p className="form-footnote">
              لديك حساب؟ <Link to="/login">تسجيل الدخول</Link>
            </p>
          </form>
        </div>
      </div>
    </section>
  );
}
