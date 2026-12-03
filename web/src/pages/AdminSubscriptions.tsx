import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, RequestError } from '../api';
import { PlanCardPreview, PlanIcon, planAccentStyle } from '../components/PlanVisuals';
import { formatMinor, formatNumber, majorStringToMinorInt, minorIntToMajorString } from '../lib/catalog';
import {
  ACCENT_COLOR_PRESETS,
  DEFAULT_PLAN_ACCENT_COLOR,
  DEFAULT_PLAN_ICON,
  DOC_STATUS_LABELS,
  DOC_TYPE_LABELS,
  DURATION_UNIT_LABELS,
  FIELD_LABEL_MAP,
  HISTORY_EVENT_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PLAN_ICON_OPTIONS,
  REQUEST_STATUS_LABELS,
  REQUEST_TYPE_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  createIdempotencyKey,
  formatBytes,
  formatCurrencyTotalsList,
  formatDateAr,
  formatPlanDuration,
  formatPlanPrice,
  normalizeHexAccent,
  type AdminReportsDto,
  type CommercialProfileDto,
  type DurationUnit,
  type FieldMode,
  type ManualPaymentStatus,
  type NotificationSettingsDto,
  type PlanKind,
  type RegistrationFieldsConfig,
  type RegistrationSettingsDto,
  type RevenueSummaryDto,
  type SubscriptionDto,
  type SubscriptionHistoryDto,
  type SubscriptionPaymentDto,
  type SubscriptionPaymentMethod,
  type SubscriptionPlanDto,
  type SubscriptionRequestDto,
  type VendorDocumentDto,
} from '../lib/subscriptions';

type AdminTab =
  | 'plans'
  | 'subscriptions'
  | 'requests'
  | 'reports'
  | 'documents'
  | 'registration'
  | 'notifications';

type CityOption = { id: string; name: string; slug: string };

type OverviewDto = {
  currency: string;
  totalStores: number;
  totalPlans: number;
  activePlans: number;
  totalSubscriptions: number;
  activeCount: number;
  freeActiveCount: number;
  paidActiveCount: number;
  trialCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  suspendedCount: number;
  overLimitCount: number;
  pendingRequestsCount: number;
  renewalRequestsCount: number;
  upgradeRequestsCount: number;
  downgradeRequestsCount: number;
  pendingDocsCount: number;
  paidRevenueMinor: number;
  confirmedRevenueByCurrency: Record<string, number>;
  pendingRevenueByCurrency: Record<string, number>;
  refundedByCurrency: Record<string, number>;
  paidTransactionsCount: number;
};

type AdminSubscriptionRow = SubscriptionDto & {
  storeName: string;
  storeSlug: string;
  storeStatus: string;
  cityId: string | null;
  cityName: string | null;
  vendorEmail: string;
  vendorName: string;
  countedProducts: number;
};

type UnsubscribedStoreRow = {
  storeId: string;
  storeName: string;
  storeSlug: string;
  storeStatus: string;
  cityId: string | null;
  cityName: string | null;
  vendorEmail: string;
  vendorName: string;
  countedProducts: number;
};

type AdminRequestRow = SubscriptionRequestDto & {
  storeName: string;
  storeSlug: string;
  cityId: string | null;
  cityName: string | null;
  vendorEmail: string;
  vendorName: string;
};

type AdminDocRow = VendorDocumentDto & {
  storeName: string;
  storeSlug: string;
  vendorEmail: string;
  vendorName: string;
  commercialProfile: CommercialProfileDto | null;
};

type PlanFormState = {
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  icon: string;
  accentColor: string;
  planKind: PlanKind;
  priceMajor: string;
  durationValue: string;
  durationUnit: DurationUnit;
  trialDays: string;
  maxProducts: string;
  featuresText: string;
  termsText: string;
  sortOrder: string;
  isActive: boolean;
  allowNewSignups: boolean;
  isPublic: boolean;
  isFeatured: boolean;
};

const emptyPlanForm = (): PlanFormState => ({
  slug: '',
  name: '',
  shortDescription: '',
  description: '',
  icon: DEFAULT_PLAN_ICON,
  accentColor: DEFAULT_PLAN_ACCENT_COLOR,
  planKind: 'paid',
  priceMajor: '99',
  durationValue: '1',
  durationUnit: 'months',
  trialDays: '0',
  maxProducts: '25',
  featuresText: '',
  termsText: '',
  sortOrder: '10',
  isActive: true,
  allowNewSignups: true,
  isPublic: true,
  isFeatured: false,
});

function stateToneClass(status: string): string {
  if (status === 'active' || status === 'trial_active' || status === 'approved' || status === 'completed' || status === 'paid') {
    return 'm08-state-ok';
  }
  if (status === 'expiring_soon' || status === 'pending_review' || status === 'pending') {
    return 'm08-state-warn';
  }
  if (
    status === 'expired' ||
    status === 'suspended' ||
    status === 'over_limit' ||
    status === 'rejected' ||
    status === 'unpaid' ||
    status === 'failed'
  ) {
    return 'm08-state-danger';
  }
  return 'm08-state-muted';
}

function CurrencyTotalsPills({
  totals,
  fallbackCurrency,
}: {
  totals: Record<string, number> | undefined | null;
  fallbackCurrency: string;
}) {
  const items = formatCurrencyTotalsList(totals, fallbackCurrency);
  return (
    <div className="m08-currency-stack">
      {items.map((entry) => (
        <span key={entry.currency} className="m08-currency-pill m08-num">
          {entry.formatted}
        </span>
      ))}
    </div>
  );
}

export default function AdminSubscriptions() {
  const [tab, setTab] = useState<AdminTab>('plans');
  const [overview, setOverview] = useState<OverviewDto | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlanDto[]>([]);
  const [cities, setCities] = useState<CityOption[]>([]);

  // Store options for manual assignment (unfiltered)
  const [storeOptions, setStoreOptions] = useState<Array<{ storeId: string; label: string }>>([]);

  // Server-filtered, sorted & paginated Subscriptions
  const [subs, setSubs] = useState<AdminSubscriptionRow[]>([]);
  const [subsTotal, setSubsTotal] = useState(0);
  const [subQuery, setSubQuery] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState('');
  const [subPlanFilter, setSubPlanFilter] = useState('');
  const [subKindFilter, setSubKindFilter] = useState('');
  const [subCityFilter, setSubCityFilter] = useState('');
  const [subPayFilter, setSubPayFilter] = useState('');
  const [subDateFrom, setSubDateFrom] = useState('');
  const [subDateTo, setSubDateTo] = useState('');
  const [subSortBy, setSubSortBy] = useState<'updatedAt' | 'expiresAt' | 'createdAt' | 'planName' | 'price' | 'maxProducts'>('updatedAt');
  const [subSortDir, setSubSortDir] = useState<'asc' | 'desc'>('desc');
  const [subLimit, setSubLimit] = useState(25);
  const [subOffset, setSubOffset] = useState(0);

  // Server-filtered, sorted & paginated Requests
  const [requests, setRequests] = useState<AdminRequestRow[]>([]);
  const [reqsTotal, setReqsTotal] = useState(0);
  const [reqQuery, setReqQuery] = useState('');
  const [reqStatusFilter, setReqStatusFilter] = useState('');
  const [reqTypeFilter, setReqTypeFilter] = useState('');
  const [reqPayFilter, setReqPayFilter] = useState('');
  const [reqPlanFilter, setReqPlanFilter] = useState('');
  const [reqKindFilter, setReqKindFilter] = useState('');
  const [reqCityFilter, setReqCityFilter] = useState('');
  const [reqDateFrom, setReqDateFrom] = useState('');
  const [reqDateTo, setReqDateTo] = useState('');
  const [reqSortBy, setReqSortBy] = useState<'createdAt' | 'amountMinor' | 'requestStatus'>('createdAt');
  const [reqSortDir, setReqSortDir] = useState<'asc' | 'desc'>('desc');
  const [reqLimit, setReqLimit] = useState(25);
  const [reqOffset, setReqOffset] = useState(0);

  // Reports & Payments Ledger (server-filtered, sorted & paginated)
  const [reports, setReports] = useState<AdminReportsDto | null>(null);
  const [paymentRows, setPaymentRows] = useState<SubscriptionPaymentDto[]>([]);
  const [paymentsTotal, setPaymentsTotal] = useState(0);
  const [paymentsSummary, setPaymentsSummary] = useState<RevenueSummaryDto | null>(null);
  const [repQuery, setRepQuery] = useState('');
  const [repCityFilter, setRepCityFilter] = useState('');
  const [repPlanFilter, setRepPlanFilter] = useState('');
  const [repPayStatusFilter, setRepPayStatusFilter] = useState('');
  const [repDateFrom, setRepDateFrom] = useState('');
  const [repDateTo, setRepDateTo] = useState('');
  const [repSortBy, setRepSortBy] = useState<'createdAt' | 'paidAt' | 'amountMinor'>('createdAt');
  const [repSortDir, setRepSortDir] = useState<'asc' | 'desc'>('desc');
  const [repLimit, setRepLimit] = useState(20);
  const [repOffset, setRepOffset] = useState(0);

  // Documents, settings & history
  const [documents, setDocuments] = useState<AdminDocRow[]>([]);
  const [docQuery, setDocQuery] = useState('');
  const [docStatusFilter, setDocStatusFilter] = useState('');
  const [regSettings, setRegSettings] = useState<RegistrationSettingsDto | null>(null);
  const [notifSettings, setNotifSettings] = useState<NotificationSettingsDto | null>(null);
  const [failedNotifications, setFailedNotifications] = useState<Array<{ id: string; storeName: string; title: string; sentAt: string }>>([]);
  const [historyRows, setHistoryRows] = useState<SubscriptionHistoryDto[]>([]);
  const [selectedStoreHistory, setSelectedStoreHistory] = useState<{
    storeName: string;
    items: SubscriptionHistoryDto[];
    payments: SubscriptionPaymentDto[];
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const loadSeqRef = useRef(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Plans form
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planForm, setPlanForm] = useState<PlanFormState>(emptyPlanForm);
  const [includeArchivedPlans, setIncludeArchivedPlans] = useState(true);

  // Assign subscription form
  const [assignStoreId, setAssignStoreId] = useState('');
  const [assignPlanId, setAssignPlanId] = useState('');
  const assignStoreIdRef = useRef(assignStoreId);
  assignStoreIdRef.current = assignStoreId;
  const assignPlanIdRef = useRef(assignPlanId);
  assignPlanIdRef.current = assignPlanId;
  const [assignIsTrial, setAssignIsTrial] = useState(false);
  const [assignDaysOverride, setAssignDaysOverride] = useState('');
  const [assignPayStatus, setAssignPayStatus] = useState<ManualPaymentStatus>('unpaid');
  const [assignPaidMajor, setAssignPaidMajor] = useState('');
  const [assignPayRef, setAssignPayRef] = useState('');
  const [assignPayMethod, setAssignPayMethod] = useState<SubscriptionPaymentMethod>('manual_bank_transfer');
  const [assignPayNote, setAssignPayNote] = useState('');
  const [assignNote, setAssignNote] = useState('');
  const [assignIdemKey, setAssignIdemKey] = useState(() => createIdempotencyKey('assign'));

  // Inline action prompts (suspend / reactivate / payment update / doc review)
  const [activeSubAction, setActiveSubAction] = useState<{
    id: string;
    storeName: string;
    kind: 'suspend' | 'reactivate' | 'payment';
    reason: string;
    extendDays: string;
    paymentStatus: ManualPaymentStatus;
    paymentRef: string;
    paidMajor: string;
    paymentMethod: SubscriptionPaymentMethod;
    paymentNote: string;
    adminNote: string;
    idempotencyKey: string;
  } | null>(null);

  const [activeReqAction, setActiveReqAction] = useState<{
    id: string;
    refNumber: string;
    kind: 'approve' | 'reject' | 'payment';
    decisionNote: string;
    rejectionReason: string;
    paymentStatus: ManualPaymentStatus;
    paymentReference: string;
    paidMajor: string;
    paymentMethod: SubscriptionPaymentMethod;
    paymentNote: string;
    idempotencyKey: string;
  } | null>(null);

  const [activeDocReject, setActiveDocReject] = useState<{
    id: string;
    label: string;
    reason: string;
  } | null>(null);

  // Notification settings editable strings
  const [daysBeforeText, setDaysBeforeText] = useState('14, 7, 3, 1');
  const [cooldownHoursText, setCooldownHoursText] = useState('24');

  const currency = overview?.currency ?? 'SAR';

  const buildSubsQuery = useCallback(() => {
    const p = new URLSearchParams();
    p.set('limit', String(subLimit));
    p.set('offset', String(subOffset));
    p.set('sortBy', subSortBy);
    p.set('sortDir', subSortDir);
    if (subQuery.trim()) p.set('q', subQuery.trim());
    if (subStatusFilter) p.set('status', subStatusFilter);
    if (subPlanFilter) p.set('planId', subPlanFilter);
    if (subKindFilter) p.set('planKind', subKindFilter);
    if (subCityFilter) p.set('cityId', subCityFilter);
    if (subPayFilter) p.set('paymentStatus', subPayFilter);
    if (subDateFrom) p.set('dateFrom', subDateFrom);
    if (subDateTo) p.set('dateTo', subDateTo);
    return p.toString();
  }, [
    subLimit,
    subOffset,
    subSortBy,
    subSortDir,
    subQuery,
    subStatusFilter,
    subPlanFilter,
    subKindFilter,
    subCityFilter,
    subPayFilter,
    subDateFrom,
    subDateTo,
  ]);

  const buildReqsQuery = useCallback(() => {
    const p = new URLSearchParams();
    p.set('limit', String(reqLimit));
    p.set('offset', String(reqOffset));
    p.set('sortBy', reqSortBy);
    p.set('sortDir', reqSortDir);
    if (reqQuery.trim()) p.set('q', reqQuery.trim());
    if (reqStatusFilter) p.set('status', reqStatusFilter);
    if (reqTypeFilter) p.set('type', reqTypeFilter);
    if (reqPayFilter) p.set('paymentStatus', reqPayFilter);
    if (reqPlanFilter) p.set('planId', reqPlanFilter);
    if (reqKindFilter) p.set('planKind', reqKindFilter);
    if (reqCityFilter) p.set('cityId', reqCityFilter);
    if (reqDateFrom) p.set('dateFrom', reqDateFrom);
    if (reqDateTo) p.set('dateTo', reqDateTo);
    return p.toString();
  }, [
    reqLimit,
    reqOffset,
    reqSortBy,
    reqSortDir,
    reqQuery,
    reqStatusFilter,
    reqTypeFilter,
    reqPayFilter,
    reqPlanFilter,
    reqKindFilter,
    reqCityFilter,
    reqDateFrom,
    reqDateTo,
  ]);

  const buildReportsQueries = useCallback(() => {
    const rep = new URLSearchParams();
    if (repCityFilter) rep.set('cityId', repCityFilter);
    if (repPlanFilter) rep.set('planId', repPlanFilter);
    if (repDateFrom) rep.set('dateFrom', repDateFrom);
    if (repDateTo) rep.set('dateTo', repDateTo);

    const pay = new URLSearchParams(rep);
    pay.set('limit', String(repLimit));
    pay.set('offset', String(repOffset));
    pay.set('sortBy', repSortBy);
    pay.set('sortDir', repSortDir);
    if (repQuery.trim()) pay.set('q', repQuery.trim());
    if (repPayStatusFilter) pay.set('paymentStatus', repPayStatusFilter);
    return { repQs: rep.toString(), payQs: pay.toString() };
  }, [
    repCityFilter,
    repPlanFilter,
    repDateFrom,
    repDateTo,
    repLimit,
    repOffset,
    repSortBy,
    repSortDir,
    repQuery,
    repPayStatusFilter,
  ]);

  const loadAll = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const { repQs, payQs } = buildReportsQueries();
      const [ov, pl, sb, sbAll, rq, rp, py, dc, rg, nf, hs, ct, failed] = await Promise.all([
        api<OverviewDto>('GET', '/api/admin/subscriptions/overview'),
        api<{ currency: string; plans: SubscriptionPlanDto[] }>(
          'GET',
          `/api/admin/subscriptions/plans?includeArchived=${includeArchivedPlans ? 'true' : 'false'}`,
        ),
        api<{
          total: number;
          items: AdminSubscriptionRow[];
          unsubscribedStores: UnsubscribedStoreRow[];
        }>('GET', `/api/admin/subscriptions?${buildSubsQuery()}`),
        api<{ items: AdminSubscriptionRow[]; unsubscribedStores: UnsubscribedStoreRow[] }>(
          'GET',
          '/api/admin/subscriptions?limit=100',
        ),
        api<{ total: number; items: AdminRequestRow[] }>(
          'GET',
          `/api/admin/subscriptions/requests?${buildReqsQuery()}`,
        ),
        api<AdminReportsDto>(
          'GET',
          `/api/admin/subscriptions/reports${repQs ? `?${repQs}` : ''}`,
        ),
        api<{ total: number; summary: RevenueSummaryDto; items: SubscriptionPaymentDto[] }>(
          'GET',
          `/api/admin/subscriptions/payments?${payQs}`,
        ),
        api<{ documents: AdminDocRow[] }>('GET', '/api/admin/vendors/documents'),
        api<{ settings: RegistrationSettingsDto }>('GET', '/api/admin/subscriptions/registration-settings'),
        api<{ settings: NotificationSettingsDto }>('GET', '/api/admin/subscriptions/notification-settings'),
        api<{ history: SubscriptionHistoryDto[] }>('GET', '/api/admin/subscriptions/history?limit=60'),
        api<{ cities: CityOption[] }>('GET', '/api/cities').catch(() => ({ cities: [] })),
        api<{ notifications: typeof failedNotifications }>('GET', '/api/admin/subscriptions/notifications/failed'),
      ]);
      if (seq !== loadSeqRef.current) return;
      setOverview(ov);
      setPlans(pl.plans);
      setSubs(sb.items);
      setSubsTotal(sb.total ?? sb.items.length);
      setRequests(rq.items);
      setReqsTotal(rq.total ?? rq.items.length);
      setReports(rp);
      setPaymentRows(py.items);
      setPaymentsTotal(py.total ?? py.items.length);
      setPaymentsSummary(py.summary);
      setDocuments(dc.documents);
      setRegSettings(rg.settings);
      setNotifSettings(nf.settings);
      setFailedNotifications(failed.notifications);
      setDaysBeforeText(nf.settings.daysBeforeExpiry.join(', '));
      setCooldownHoursText(String(nf.settings.repeatCooldownHours));
      setHistoryRows(hs.history);
      setCities(ct.cities);

      const opts = [
        ...sbAll.unsubscribedStores.map((s) => ({
          storeId: s.storeId,
          label: `${s.storeName} (دون اشتراك)`,
        })),
        ...sbAll.items.map((s) => ({
          storeId: s.storeId,
          label: `${s.storeName} (${s.planNameSnapshot})`,
        })),
      ];
      setStoreOptions(opts);

      if (!assignPlanIdRef.current && pl.plans.length) {
        const firstActive = pl.plans.find((p) => !p.isArchived && p.isActive) ?? pl.plans[0];
        if (firstActive) {
          setAssignPlanId(firstActive.id);
          setAssignPayStatus(
            firstActive.planKind === 'free' || firstActive.priceMinor === 0 ? 'not_required' : 'unpaid',
          );
        }
      }
      if (!assignStoreIdRef.current && sbAll.unsubscribedStores.length) {
        setAssignStoreId(sbAll.unsubscribedStores[0]!.storeId);
      }
      setError('');
    } catch (cause) {
      if (seq !== loadSeqRef.current) return;
      setError(cause instanceof RequestError ? cause.message : 'تعذر تحميل بيانات الباقات والاشتراكات.');
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [
    includeArchivedPlans,
    buildSubsQuery,
    buildReqsQuery,
    buildReportsQueries,
  ]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function selectTab(nextTab: AdminTab) {
    setTab(nextTab);
    void loadAll();
  }

  // Keep assignPayStatus coherent with selected plan kind / trial toggle
  const selectedAssignPlan = useMemo(
    () => plans.find((p) => p.id === assignPlanId) ?? null,
    [plans, assignPlanId],
  );

  function updateAssignContext(nextPlanId: string, nextIsTrial: boolean) {
    const plan = plans.find((p) => p.id === nextPlanId) ?? null;
    const freeOrTrial =
      nextIsTrial || !plan || plan.planKind === 'free' || plan.priceMinor === 0;
    setAssignPlanId(nextPlanId);
    setAssignIsTrial(nextIsTrial);
    setAssignPayStatus(freeOrTrial ? 'not_required' : 'unpaid');
    if (freeOrTrial) setAssignPaidMajor('');
    setAssignIdemKey(createIdempotencyKey('assign'));
  }

  function startEditPlan(plan: SubscriptionPlanDto) {
    setEditingPlanId(plan.id);
    setPlanForm({
      slug: plan.slug,
      name: plan.name,
      shortDescription: plan.shortDescription ?? '',
      description: plan.description,
      icon: plan.icon || DEFAULT_PLAN_ICON,
      accentColor: normalizeHexAccent(plan.accentColor),
      planKind: plan.planKind,
      priceMajor: minorIntToMajorString(String(plan.priceMinor), currency),
      durationValue: String(plan.durationValue),
      durationUnit: plan.durationUnit,
      trialDays: String(plan.trialDays),
      maxProducts: String(plan.maxProducts),
      featuresText: plan.features.join('\n'),
      termsText: plan.termsText,
      sortOrder: String(plan.sortOrder),
      isActive: plan.isActive,
      allowNewSignups: plan.allowNewSignups,
      isPublic: plan.isPublic,
      isFeatured: plan.isFeatured,
    });
    setError('');
    setNotice('');
  }

  function resetPlanForm() {
    setEditingPlanId(null);
    setPlanForm(emptyPlanForm());
  }

  const livePreviewModel = useMemo(() => {
    const parsedPrice =
      planForm.planKind === 'free'
        ? 0
        : Number(majorStringToMinorInt(planForm.priceMajor || '0', currency) ?? '0');
    return {
      name: planForm.name.trim(),
      shortDescription: planForm.shortDescription.trim(),
      description: planForm.description.trim(),
      icon: planForm.icon || DEFAULT_PLAN_ICON,
      accentColor: normalizeHexAccent(planForm.accentColor),
      planKind: planForm.planKind,
      priceMinor: Number.isFinite(parsedPrice) ? parsedPrice : 0,
      currency,
      durationValue: Math.max(1, Number(planForm.durationValue || '1')),
      durationUnit: planForm.durationUnit,
      trialDays: Math.max(0, Number(planForm.trialDays || '0')),
      maxProducts: Math.max(0, Number(planForm.maxProducts || '0')),
      features: planForm.featuresText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      termsText: planForm.termsText.trim(),
      isFeatured: planForm.isFeatured,
    };
  }, [planForm, currency]);

  async function savePlan(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    if (!/^#[0-9A-Fa-f]{6}$/.test(planForm.accentColor.trim())) {
      setError('لون الباقة يجب أن يكون بصيغة Hex صحيحة مثل #134433.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      let priceMinor = 0;
      if (planForm.planKind === 'paid') {
        const parsed = majorStringToMinorInt(planForm.priceMajor || '0', currency);
        if (parsed === null) {
          throw new Error('أدخل سعراً صحيحاً للباقة.');
        }
        priceMinor = Number(parsed);
      }
      const features = planForm.featuresText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const payload = {
        ...(editingPlanId ? {} : planForm.slug.trim() ? { slug: planForm.slug.trim().toLowerCase() } : {}),
        name: planForm.name.trim(),
        shortDescription: planForm.shortDescription.trim(),
        description: planForm.description.trim(),
        icon: planForm.icon || DEFAULT_PLAN_ICON,
        accentColor: planForm.accentColor.trim(),
        planKind: planForm.planKind,
        priceMinor,
        durationValue: Number(planForm.durationValue),
        durationUnit: planForm.durationUnit,
        trialDays: Number(planForm.trialDays || '0'),
        maxProducts: Number(planForm.maxProducts),
        features,
        termsText: planForm.termsText.trim(),
        sortOrder: Number(planForm.sortOrder || '0'),
        isActive: planForm.isActive,
        allowNewSignups: planForm.allowNewSignups,
        isPublic: planForm.isPublic,
        isFeatured: planForm.isFeatured,
      };
      if (editingPlanId) {
        await api('PATCH', `/api/admin/subscriptions/plans/${editingPlanId}`, payload);
        setNotice('تم تحديث الباقة بنجاح. الاشتراكات الحالية تحتفظ بلقطتها التاريخية دون تغيير.');
      } else {
        await api('POST', '/api/admin/subscriptions/plans', payload);
        setNotice('تم إنشاء الباقة وحفظ تخصيصها البصري بنجاح.');
      }
      resetPlanForm();
      await loadAll();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ الباقة.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function toggleArchivePlan(plan: SubscriptionPlanDto) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('POST', `/api/admin/subscriptions/plans/${plan.id}/archive`, {
        archived: !plan.isArchived,
      });
      setNotice(plan.isArchived ? 'تم استرجاع الباقة من الأرشيف.' : 'تمت أرشفة الباقة.');
      await loadAll();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تحديث حالة أرشفة الباقة.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function deletePlan(plan: SubscriptionPlanDto) {
    if (busyRef.current) return;
    if (!window.confirm(`حذف الباقة «${plan.name}» نهائياً؟ لا يُسمح بالحذف إذا كانت مرتبطة بأي اشتراك أو طلب.`)) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('DELETE', `/api/admin/subscriptions/plans/${plan.id}`);
      if (editingPlanId === plan.id) resetPlanForm();
      setNotice('تم حذف الباقة غير المرتبطة بأي سجلات.');
      await loadAll();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حذف الباقة.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function submitAssign(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    if (!assignStoreId || !assignPlanId) {
      setError('اختر المتجر والباقة أولاً.');
      return;
    }
    const paidParsed = assignPaidMajor.trim()
      ? majorStringToMinorInt(assignPaidMajor.trim(), currency)
      : null;
    if (assignPaidMajor.trim() && paidParsed === null) {
      setError('أدخل قيمة مبلغ محصل صحيحة.');
      return;
    }
    if (assignPayStatus === 'paid' && (!paidParsed || Number(paidParsed) <= 0)) {
      setError('عند اختيار حالة «مدفوع ومؤكد» يجب إدخال المبلغ المحصل فعلياً أكبر من صفر.');
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('POST', '/api/admin/subscriptions/assign', {
        storeId: assignStoreId,
        planId: assignPlanId,
        isTrial: assignIsTrial,
        ...(assignDaysOverride.trim() ? { durationDaysOverride: Number(assignDaysOverride) } : {}),
        manualPaymentStatus: assignPayStatus,
        ...(paidParsed !== null ? { paidAmountMinor: Number(paidParsed) } : {}),
        ...(assignPayRef.trim() ? { manualPaymentRef: assignPayRef.trim() } : {}),
        paymentMethod: assignPayMethod,
        ...(assignPayNote.trim() ? { paymentNote: assignPayNote.trim() } : {}),
        ...(assignNote.trim() ? { adminNote: assignNote.trim() } : {}),
        idempotencyKey: assignIdemKey,
      });
      setNotice('تم تعيين الباقة للمتجر وتوثيق الحركة في السجل المالي بنجاح.');
      setAssignPayRef('');
      setAssignPaidMajor('');
      setAssignPayNote('');
      setAssignNote('');
      setAssignDaysOverride('');
      setAssignIdemKey(createIdempotencyKey('assign'));
      await loadAll();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تعيين الباقة.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function submitSubAction(event: FormEvent) {
    event.preventDefault();
    if (!activeSubAction || busyRef.current) return;
    setError('');
    setNotice('');

    if (activeSubAction.kind === 'payment') {
      const paidParsed = activeSubAction.paidMajor.trim()
        ? majorStringToMinorInt(activeSubAction.paidMajor.trim(), currency)
        : null;
      if (activeSubAction.paidMajor.trim() && paidParsed === null) {
        setError('أدخل قيمة مبلغ محصل صحيحة.');
        return;
      }
      if (activeSubAction.paymentStatus === 'paid' && (!paidParsed || Number(paidParsed) <= 0)) {
        setError('يجب إدخال المبلغ المحصل فعلياً (أكبر من صفر) لتسجيل الدفعة كمؤكدة.');
        return;
      }
    }

    busyRef.current = true;
    setBusy(true);
    try {
      if (activeSubAction.kind === 'suspend') {
        await api('POST', `/api/admin/subscriptions/${activeSubAction.id}/suspend`, {
          reason: activeSubAction.reason.trim(),
        });
        setNotice(`تم إيقاف اشتراك ${activeSubAction.storeName} وإخفاء المتجر عاماً.`);
      } else if (activeSubAction.kind === 'reactivate') {
        await api('POST', `/api/admin/subscriptions/${activeSubAction.id}/reactivate`, {
          ...(activeSubAction.extendDays.trim() ? { extendDays: Number(activeSubAction.extendDays) } : {}),
          ...(activeSubAction.adminNote.trim() ? { adminNote: activeSubAction.adminNote.trim() } : {}),
        });
        setNotice(`تمت إعادة تفعيل / تمديد اشتراك ${activeSubAction.storeName}.`);
      } else {
        const paidParsed = activeSubAction.paidMajor.trim()
          ? majorStringToMinorInt(activeSubAction.paidMajor.trim(), currency)
          : null;
        const res = await api<{ duplicate?: boolean }>(
          'POST',
          `/api/admin/subscriptions/${activeSubAction.id}/payments`,
          {
            paymentStatus: activeSubAction.paymentStatus,
            paymentReference: activeSubAction.paymentRef.trim() || null,
            amountMinor: paidParsed !== null ? Number(paidParsed) : 0,
            paymentMethod: activeSubAction.paymentMethod,
            note: activeSubAction.paymentNote.trim() || null,
            adminNote: activeSubAction.adminNote.trim() || null,
            idempotencyKey: activeSubAction.idempotencyKey,
          },
        );
        setNotice(
          res.duplicate
            ? `تم تأكيد السجل المالي مسبقاً لمتجر ${activeSubAction.storeName} دون تكرار.`
            : `تم تسجيل الحركة المالية وتحديث حالة الدفع لمتجر ${activeSubAction.storeName}.`,
        );
      }
      setActiveSubAction(null);
      await loadAll();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تنفيذ إجراء الاشتراك.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function viewStoreHistory(sub: AdminSubscriptionRow) {
    setError('');
    try {
      const res = await api<{
        history: SubscriptionHistoryDto[];
        payments: SubscriptionPaymentDto[];
      }>('GET', `/api/admin/subscriptions/${sub.id}/history`);
      setSelectedStoreHistory({
        storeName: sub.storeName,
        items: res.history,
        payments: res.payments ?? [],
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر جلب سجل الاشتراك.');
    }
  }

  async function submitReqAction(event: FormEvent) {
    event.preventDefault();
    if (!activeReqAction || busyRef.current) return;
    setError('');
    setNotice('');

    let parsedPaidAmount: number | null = null;
    if (activeReqAction.kind !== 'reject') {
      if (activeReqAction.paidMajor.trim()) {
        const parsed = majorStringToMinorInt(activeReqAction.paidMajor.trim(), currency);
        if (parsed === null) {
          setError('أدخل قيمة مبلغ محصل صحيحة.');
          return;
        }
        parsedPaidAmount = Number(parsed);
      }
      if (activeReqAction.paymentStatus === 'paid' && (!parsedPaidAmount || parsedPaidAmount <= 0)) {
        setError('يجب إدخال المبلغ المحصل فعلياً (أكبر من صفر) عند اختيار حالة «مدفوع ومؤكد».');
        return;
      }
    }

    busyRef.current = true;
    setBusy(true);
    try {
      if (activeReqAction.kind === 'approve') {
        const res = await api<{ excessProductsCount: number }>(
          'POST',
          `/api/admin/subscriptions/requests/${activeReqAction.id}/approve`,
          {
            decisionNote: activeReqAction.decisionNote.trim() || null,
            paymentStatus: activeReqAction.paymentStatus,
            paymentReference: activeReqAction.paymentReference.trim() || null,
            ...(parsedPaidAmount !== null ? { paidAmountMinor: parsedPaidAmount } : {}),
            paymentMethod: activeReqAction.paymentMethod,
            paymentNote: activeReqAction.paymentNote.trim() || null,
            idempotencyKey: activeReqAction.idempotencyKey,
          },
        );
        setNotice(
          res.excessProductsCount > 0
            ? `تم اعتماد الطلب ${activeReqAction.refNumber}، لكن المتجر يتجاوز الحد بـ ${formatNumber(res.excessProductsCount)} منتج وسيبقى مخفياً حتى تقليص المنتجات أو الترقية.`
            : `تم اعتماد الطلب ${activeReqAction.refNumber} وتفعيل الاشتراك فوراً.`,
        );
      } else if (activeReqAction.kind === 'reject') {
        await api('POST', `/api/admin/subscriptions/requests/${activeReqAction.id}/reject`, {
          rejectionReason: activeReqAction.rejectionReason.trim(),
          decisionNote: activeReqAction.decisionNote.trim() || null,
        });
        setNotice(`تم رفض الطلب ${activeReqAction.refNumber} وإشعار البائع.`);
      } else {
        const res = await api<{ duplicate?: boolean }>(
          'PATCH',
          `/api/admin/subscriptions/requests/${activeReqAction.id}/payment`,
          {
            paymentStatus: activeReqAction.paymentStatus,
            paymentReference: activeReqAction.paymentReference.trim() || null,
            ...(parsedPaidAmount !== null ? { paidAmountMinor: parsedPaidAmount } : {}),
            paymentMethod: activeReqAction.paymentMethod,
            note: activeReqAction.paymentNote.trim() || null,
            idempotencyKey: activeReqAction.idempotencyKey,
          },
        );
        setNotice(
          res.duplicate
            ? `تم تأكيد السجل المالي للطلب ${activeReqAction.refNumber} مسبقاً دون تكرار.`
            : `تم تحديث الدفع للطلب ${activeReqAction.refNumber} وتسجيله في السجل المالي.`,
        );
      }
      setActiveReqAction(null);
      await loadAll();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر معالجة طلب الاشتراك.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function approveDoc(doc: AdminDocRow) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('POST', `/api/admin/vendors/documents/${doc.id}/review`, { status: 'approved' });
      setNotice(`تم اعتماد وثيقة «${doc.label}» لمتجر ${doc.storeName}.`);
      await loadAll();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر اعتماد الوثيقة.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function submitDocReject(event: FormEvent) {
    event.preventDefault();
    if (!activeDocReject || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('POST', `/api/admin/vendors/documents/${activeDocReject.id}/review`, {
        status: 'rejected',
        rejectionReason: activeDocReject.reason.trim(),
      });
      setNotice(`تم رفض الوثيقة «${activeDocReject.label}».`);
      setActiveDocReject(null);
      await loadAll();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر رفض الوثيقة.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function saveRegistrationSettings(event: FormEvent) {
    event.preventDefault();
    if (!regSettings || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api<{ settings: RegistrationSettingsDto }>(
        'PATCH',
        '/api/admin/subscriptions/registration-settings',
        regSettings,
      );
      setRegSettings(res.settings);
      setNotice('تم حفظ إعدادات تسجيل البائعين والتوثيق بنجاح.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ إعدادات التسجيل.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function saveNotificationSettings(event: FormEvent) {
    event.preventDefault();
    if (!notifSettings || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const days = daysBeforeText
        .split(',')
        .map((v) => Number(v.trim()))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 90);
      const res = await api<{ settings: NotificationSettingsDto }>(
        'PATCH',
        '/api/admin/subscriptions/notification-settings',
        {
          enabled: notifSettings.enabled,
          daysBeforeExpiry: days.length ? days : [14, 7, 3, 1],
          repeatCooldownHours: Number(cooldownHoursText || '24'),
          channelsConfig: notifSettings.channelsConfig,
          templates: notifSettings.templates,
        },
      );
      setNotifSettings(res.settings);
      setDaysBeforeText(res.settings.daysBeforeExpiry.join(', '));
      setCooldownHoursText(String(res.settings.repeatCooldownHours));
      setNotice('تم حفظ إعدادات وقوالب تنبيهات الاشتراكات.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ إعدادات التنبيهات.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function runNotificationSweep() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api<{
        summary: {
          checked: number;
          transitionedExpired: number;
          warningsSent: number;
          expiredAlertsSent: number;
        };
      }>('POST', '/api/admin/subscriptions/notifications/sweep');
      setNotice(
        `تم فحص ${formatNumber(res.summary.checked)} اشتراك: تحول إلى منتهي ${formatNumber(res.summary.transitionedExpired)}، وأُرسل ${formatNumber(res.summary.warningsSent)} تنبيه قرب انتهاء و${formatNumber(res.summary.expiredAlertsSent)} إشعار انتهاء.`,
      );
      await loadAll();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تشغيل فحص التنبيهات.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function retryNotification(id: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('POST', `/api/admin/subscriptions/notifications/${id}/retry`);
      setNotice('أُرسل التنبيه عبر المحادثات.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إعادة إرسال التنبيه.');
    } finally {
      await loadAll();
      busyRef.current = false;
      setBusy(false);
    }
  }

  const filteredDocs = documents.filter((item) => {
    if (docStatusFilter && item.status !== docStatusFilter) return false;
    if (docQuery.trim()) {
      const q = docQuery.trim().toLowerCase();
      if (!`${item.storeName} ${item.vendorEmail} ${item.label} ${item.originalName}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const subsPageCount = Math.max(1, Math.ceil(subsTotal / subLimit));
  const subsCurrentPage = Math.floor(subOffset / subLimit) + 1;
  const reqsPageCount = Math.max(1, Math.ceil(reqsTotal / reqLimit));
  const reqsCurrentPage = Math.floor(reqOffset / reqLimit) + 1;
  const repPageCount = Math.max(1, Math.ceil(paymentsTotal / repLimit));
  const repCurrentPage = Math.floor(repOffset / repLimit) + 1;

  return (
    <div className="m08-page" aria-busy={loading}>
      <header className="m08-header">
        <div>
          <span className="eyebrow">مركز الاشتراكات والتوثيق</span>
          <h1>الباقات والاشتراكات</h1>
          <p>إدارة خطط العضوية وتخصيصها، طلبات الاشتراك، التحصيل اليدوي الموثق، التقارير المالية، وثائق التحقق، وإعدادات التسجيل والتنبيهات.</p>
        </div>
        <button type="button" className="button button-outline" onClick={() => void loadAll()} disabled={loading || busy}>
          تحديث البيانات
        </button>
      </header>

      {error && <div className="error" role="alert">{error}</div>}
      {notice && <div className="m08-alert is-success" role="status">{notice}</div>}

      {overview && (
        <section className="m08-kpi-grid" aria-label="مؤشرات الاشتراكات">
          <article className="m08-kpi-card">
            <span>الباقات المتاحة</span>
            <strong className="m08-num">{formatNumber(overview.activePlans)} / {formatNumber(overview.totalPlans)}</strong>
            <small>المفعّلة من الإجمالي</small>
          </article>
          <article className="m08-kpi-card">
            <span>الاشتراكات النشطة</span>
            <strong className="m08-num">
              {formatNumber(overview.paidActiveCount)} مدفوع · {formatNumber(overview.freeActiveCount)} مجاني
            </strong>
            <small>وتجريبي نشط: {formatNumber(overview.trialCount)}</small>
          </article>
          <article className="m08-kpi-card">
            <span>قرب الانتهاء / منتهي / موقوف</span>
            <strong className="m08-num">{formatNumber(overview.expiringSoonCount)} · {formatNumber(overview.expiredCount)} · {formatNumber(overview.suspendedCount)}</strong>
            <small>تجاوز الحد: {formatNumber(overview.overLimitCount)} متجر</small>
          </article>
          <article className="m08-kpi-card">
            <span>الطلبات والوثائق</span>
            <strong className="m08-num">{formatNumber(overview.pendingRequestsCount)} · {formatNumber(overview.pendingDocsCount)}</strong>
            <small>
              تجديد {formatNumber(overview.renewalRequestsCount)} · ترقية {formatNumber(overview.upgradeRequestsCount)} · تخفيض {formatNumber(overview.downgradeRequestsCount)}
            </small>
          </article>
          <article className="m08-kpi-card">
            <span>التحصيل المؤكد (مفصول بالعملة)</span>
            <CurrencyTotalsPills totals={overview.confirmedRevenueByCurrency} fallbackCurrency={currency} />
            <small>{formatNumber(overview.paidTransactionsCount)} عملية سداد مؤكدة</small>
          </article>
        </section>
      )}

      <nav className="m08-tabs" aria-label="أقسام إدارة الاشتراكات">
        {(
          [
            ['plans', `الباقات (${formatNumber(plans.length)})`],
            ['subscriptions', `اشتراكات المتاجر (${formatNumber(subsTotal)})`],
            ['requests', `مركز الطلبات (${formatNumber(overview?.pendingRequestsCount ?? requests.filter((r) => r.requestStatus === 'pending_review').length)})`],
            ['reports', `التقارير والمدفوعات (${formatNumber(paymentsTotal)})`],
            ['documents', `وثائق البائعين (${formatNumber(documents.filter((d) => d.status === 'pending').length)})`],
            ['registration', 'إعدادات التسجيل'],
            ['notifications', 'التنبيهات والتدقيق'],
          ] as Array<[AdminTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`m08-tab-btn${tab === id ? ' is-active' : ''}`}
            onClick={() => selectTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* ── TAB 1: PLANS + VISUAL CUSTOMIZATION & LIVE PREVIEW ── */}
      {tab === 'plans' && (
        <div className="m08-split">
          <form className="m08-panel" onSubmit={(e) => void savePlan(e)}>
            <div className="m08-panel-head">
              <h2>{editingPlanId ? 'تعديل باقة' : 'إنشاء باقة جديدة'}</h2>
              {editingPlanId && (
                <button type="button" className="button button-outline" onClick={resetPlanForm}>
                  باقة جديدة
                </button>
              )}
            </div>
            <p className="muted small">تعديل الباقة يؤثر على الطلبات والاشتراكات الجديدة فقط؛ الاشتراكات الحالية تحتفظ بلقطة الشروط والأسعار التي اعتُمدت بها.</p>
            <div className="m08-form-grid">
              <div className="m08-field">
                <label htmlFor="m08-plan-name">اسم الباقة</label>
                <input id="m08-plan-name" required minLength={2} maxLength={120} value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} />
              </div>
              <div className="m08-field">
                <label htmlFor="m08-plan-slug">المعرف المختصر (اختياري)</label>
                <input id="m08-plan-slug" dir="ltr" disabled={Boolean(editingPlanId)} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" placeholder="growth-monthly" value={planForm.slug} onChange={(e) => setPlanForm({ ...planForm, slug: e.target.value.toLowerCase() })} />
              </div>
              <div className="m08-field m08-span-2">
                <label htmlFor="m08-plan-short-desc">الوصف المختصر للبطاقة (سطر تعريفي سريع)</label>
                <input id="m08-plan-short-desc" maxLength={240} placeholder="مثال: مثالية للمتاجر الصاعدة ذات المنتجات المتعددة" value={planForm.shortDescription} onChange={(e) => setPlanForm({ ...planForm, shortDescription: e.target.value })} />
              </div>
              <div className="m08-field">
                <label htmlFor="m08-plan-kind">نوع الباقة</label>
                <select id="m08-plan-kind" value={planForm.planKind} onChange={(e) => setPlanForm({ ...planForm, planKind: e.target.value as PlanKind, priceMajor: e.target.value === 'free' ? '0' : planForm.priceMajor })}>
                  <option value="paid">مدفوعة</option>
                  <option value="free">مجانية دائماً (السعر 0)</option>
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="m08-plan-price">السعر ({currency})</label>
                <input id="m08-plan-price" dir="ltr" inputMode="decimal" disabled={planForm.planKind === 'free'} value={planForm.planKind === 'free' ? '0' : planForm.priceMajor} onChange={(e) => setPlanForm({ ...planForm, priceMajor: e.target.value })} />
              </div>
              <div className="m08-field">
                <label htmlFor="m08-plan-dur-val">المدة</label>
                <input id="m08-plan-dur-val" type="number" min={1} max={3650} required value={planForm.durationValue} onChange={(e) => setPlanForm({ ...planForm, durationValue: e.target.value })} />
              </div>
              <div className="m08-field">
                <label htmlFor="m08-plan-dur-unit">وحدة المدة</label>
                <select id="m08-plan-dur-unit" value={planForm.durationUnit} onChange={(e) => setPlanForm({ ...planForm, durationUnit: e.target.value as DurationUnit })}>
                  {Object.entries(DURATION_UNIT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="m08-plan-trial">أيام التجربة المجانية (تُمنح مرة واحدة)</label>
                <input id="m08-plan-trial" type="number" min={0} max={365} value={planForm.trialDays} onChange={(e) => setPlanForm({ ...planForm, trialDays: e.target.value })} />
              </div>
              <div className="m08-field">
                <label htmlFor="m08-plan-max">الحد الأقصى للمنتجات (1 منتج = 1)</label>
                <input id="m08-plan-max" type="number" min={0} max={1000000} required value={planForm.maxProducts} onChange={(e) => setPlanForm({ ...planForm, maxProducts: e.target.value })} />
              </div>
              <div className="m08-field">
                <label htmlFor="m08-plan-sort">ترتيب العرض</label>
                <input id="m08-plan-sort" type="number" min={0} max={10000} value={planForm.sortOrder} onChange={(e) => setPlanForm({ ...planForm, sortOrder: e.target.value })} />
              </div>
              <div className="m08-field m08-span-2">
                <span>أيقونة الباقة</span>
                <div className="m08-icon-picker" role="radiogroup" aria-label="اختيار أيقونة الباقة">
                  {PLAN_ICON_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      className={`m08-icon-choice${planForm.icon === opt.key ? ' is-selected' : ''}`}
                      onClick={() => setPlanForm({ ...planForm, icon: opt.key })}
                    >
                      <PlanIcon icon={opt.key} size={16} />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="m08-field m08-span-2">
                <label htmlFor="m08-plan-color-hex">لون التميّز البصري</label>
                <div className="m08-color-controls">
                  <div className="m08-swatch-row">
                    {ACCENT_COLOR_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`اختيار اللون ${hex}`}
                        className={`m08-swatch-btn${planForm.accentColor.toUpperCase() === hex.toUpperCase() ? ' is-selected' : ''}`}
                        style={planAccentStyle(hex)}
                        onClick={() => setPlanForm({ ...planForm, accentColor: hex })}
                      />
                    ))}
                  </div>
                  <input
                    aria-label="منتقي لون الباقة"
                    type="color"
                    className="m08-color-input"
                    value={normalizeHexAccent(planForm.accentColor)}
                    onChange={(e) => setPlanForm({ ...planForm, accentColor: e.target.value.toUpperCase() })}
                  />
                  <input
                    id="m08-plan-color-hex"
                    dir="ltr"
                    className="m08-hex-input"
                    pattern="^#[0-9A-Fa-f]{6}$"
                    value={planForm.accentColor}
                    onChange={(e) => setPlanForm({ ...planForm, accentColor: e.target.value })}
                  />
                </div>
              </div>
              <div className="m08-field m08-span-2">
                <label htmlFor="m08-plan-desc">الوصف التفصيلي للباقة</label>
                <textarea id="m08-plan-desc" rows={2} value={planForm.description} onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })} />
              </div>
              <div className="m08-field m08-span-2">
                <label htmlFor="m08-plan-features">المزايا (سطر لكل ميزة)</label>
                <textarea id="m08-plan-features" rows={3} placeholder="دعم المنتجات المتغيرة&#10;ظهور في نتائج البحث" value={planForm.featuresText} onChange={(e) => setPlanForm({ ...planForm, featuresText: e.target.value })} />
              </div>
              <div className="m08-field m08-span-2">
                <label htmlFor="m08-plan-terms">شروط الباقة</label>
                <textarea id="m08-plan-terms" rows={2} value={planForm.termsText} onChange={(e) => setPlanForm({ ...planForm, termsText: e.target.value })} />
              </div>
              <div className="m08-span-2 m08-check-row">
                <label className="m08-check"><input type="checkbox" checked={planForm.isActive} onChange={(e) => setPlanForm({ ...planForm, isActive: e.target.checked })} />باقة مفعّلة</label>
                <label className="m08-check"><input type="checkbox" checked={planForm.allowNewSignups} onChange={(e) => setPlanForm({ ...planForm, allowNewSignups: e.target.checked })} />تسمح باشتراكات جديدة</label>
                <label className="m08-check"><input type="checkbox" checked={planForm.isPublic} onChange={(e) => setPlanForm({ ...planForm, isPublic: e.target.checked })} />ظاهرة للعامة والتجار</label>
                <label className="m08-check"><input type="checkbox" checked={planForm.isFeatured} onChange={(e) => setPlanForm({ ...planForm, isFeatured: e.target.checked })} />باقة مميزة</label>
              </div>
            </div>
            <button type="submit" className="button" disabled={busy}>
              {busy ? 'جارٍ الحفظ…' : editingPlanId ? 'حفظ تعديلات الباقة' : 'إنشاء الباقة'}
            </button>
          </form>

          <div className="m08-page">
            <section className="m08-preview-panel" aria-label="معاينة بطاقة الباقة قبل الحفظ">
              <div className="m08-panel-head">
                <h3>معاينة حية لبطاقة الباقة</h3>
                <span className="muted small">تظهر بنفس الشكل في /plans ولوحة البائع</span>
              </div>
              <PlanCardPreview plan={livePreviewModel} />
            </section>

            <section className="m08-panel">
              <div className="m08-panel-head">
                <h2>الباقات المعرّفة</h2>
                <label className="m08-check">
                  <input type="checkbox" checked={includeArchivedPlans} onChange={(e) => setIncludeArchivedPlans(e.target.checked)} />
                  إظهار المؤرشفة
                </label>
              </div>
              <div className="m08-table-scroll">
                <table className="m08-table">
                  <thead>
                    <tr>
                      <th>الباقة والمظهر</th>
                      <th>السعر والمدة</th>
                      <th>الحد والتجربة</th>
                      <th>الحالة</th>
                      <th>المشتركون</th>
                      <th>إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plans.map((plan) => (
                      <tr key={plan.id}>
                        <td>
                          <div className="m08-plan-head">
                            <span className="m08-plan-icon-badge is-sm" style={planAccentStyle(plan.accentColor)}>
                              <PlanIcon icon={plan.icon} size={16} />
                            </span>
                            <div>
                              <strong>{plan.name}</strong>
                              {plan.shortDescription && (
                                <div className="m08-meta-line">{plan.shortDescription}</div>
                              )}
                              <div className="m08-meta-line">
                                <span dir="ltr">{plan.slug}</span>
                                <span>·</span>
                                <span dir="ltr">{plan.accentColor || DEFAULT_PLAN_ACCENT_COLOR}</span>
                                {plan.isFeatured && <><span>·</span><span>مميزة</span></>}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="m08-num">
                          <strong>{formatPlanPrice(plan.planKind, plan.priceMinor, plan.currency)}</strong>
                          <div className="m08-meta-line">{formatPlanDuration(plan.durationValue, plan.durationUnit)}</div>
                        </td>
                        <td className="m08-num">
                          <div>{formatNumber(plan.maxProducts)} منتج</div>
                          <div className="m08-meta-line">{plan.trialDays > 0 ? `تجربة ${formatNumber(plan.trialDays)} يوم` : 'دون تجربة'}</div>
                        </td>
                        <td>
                          <span className={`m08-state-label ${plan.isArchived ? 'm08-state-muted' : plan.isActive ? 'm08-state-ok' : 'm08-state-warn'}`}>
                            {plan.isArchived ? 'مؤرشفة' : plan.isActive ? 'مفعّلة' : 'موقوفة'}
                          </span>
                          <div className="m08-meta-line">
                            <span>{plan.isPublic ? 'عامة' : 'داخلية'}</span>
                            <span>·</span>
                            <span>{plan.allowNewSignups ? 'تقبل اشتراكات' : 'مغلقة'}</span>
                          </div>
                        </td>
                        <td className="m08-num">{formatNumber(plan.subscribersCount ?? 0)}</td>
                        <td>
                          <div className="m08-actions-row">
                            <button type="button" className="button button-outline" onClick={() => startEditPlan(plan)}>تعديل</button>
                            <button type="button" className="button button-outline" disabled={busy} onClick={() => void toggleArchivePlan(plan)}>
                              {plan.isArchived ? 'استرجاع' : 'أرشفة'}
                            </button>
                            <button type="button" className="button button-danger" disabled={busy} onClick={() => void deletePlan(plan)}>حذف</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!plans.length && (
                      <tr><td colSpan={6} className="muted">لا توجد باقات بعد.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ── TAB 2: SUBSCRIPTIONS (SERVER FILTERED/SORTED/PAGINATED + ASSIGN) ── */}
      {tab === 'subscriptions' && (
        <div className="m08-page">
          <form className="m08-panel" onSubmit={(e) => void submitAssign(e)}>
            <div className="m08-panel-head">
              <h2>تعيين أو ترقية اشتراك متجر يدوياً</h2>
              <span className="muted small">
                {selectedAssignPlan && (selectedAssignPlan.planKind === 'free' || assignIsTrial)
                  ? 'الباقات المجانية والتجريبية تُعيّن افتراضياً بحالة دفع «غير مطلوب».'
                  : 'الباقات المدفوعة تبدأ بحالة «غير مدفوع» ما لم يُوثّق مبلغ محصل مؤكد.'}
              </span>
            </div>
            <div className="m08-filter-bar">
              <div className="m08-field">
                <label htmlFor="assign-store">المتجر</label>
                <select
                  id="assign-store"
                  value={assignStoreId}
                  onChange={(e) => {
                    setAssignStoreId(e.target.value);
                    setAssignIdemKey(createIdempotencyKey('assign'));
                  }}
                >
                  <option value="">اختر متجراً…</option>
                  {storeOptions.map((s) => <option key={s.storeId} value={s.storeId}>{s.label}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="assign-plan">الباقة</label>
                <select
                  id="assign-plan"
                  value={assignPlanId}
                  onChange={(e) => updateAssignContext(e.target.value, assignIsTrial)}
                >
                  <option value="">اختر باقة…</option>
                  {plans.filter((p) => !p.isArchived).map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({formatPlanPrice(p.planKind, p.priceMinor, p.currency)})</option>
                  ))}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="assign-pay">حالة الدفع</label>
                <select
                  id="assign-pay"
                  value={assignPayStatus}
                  onChange={(e) => {
                    const nextStatus = e.target.value as ManualPaymentStatus;
                    setAssignPayStatus(nextStatus);
                    if (nextStatus === 'paid' && !assignPaidMajor.trim() && selectedAssignPlan && selectedAssignPlan.priceMinor > 0) {
                      setAssignPaidMajor(minorIntToMajorString(String(selectedAssignPlan.priceMinor), currency));
                    }
                    setAssignIdemKey(createIdempotencyKey('assign'));
                  }}
                >
                  {Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="assign-paid-major">المبلغ المحصل فعلياً ({currency})</label>
                <input
                  id="assign-paid-major"
                  dir="ltr"
                  inputMode="decimal"
                  disabled={assignPayStatus === 'not_required'}
                  required={assignPayStatus === 'paid'}
                  placeholder={assignPayStatus === 'paid' ? 'أدخل المبلغ المحصل' : '0.00'}
                  value={assignPaidMajor}
                  onChange={(e) => {
                    setAssignPaidMajor(e.target.value);
                    setAssignIdemKey(createIdempotencyKey('assign'));
                  }}
                />
              </div>
              <div className="m08-field">
                <label htmlFor="assign-method">وسيلة التحصيل</label>
                <select
                  id="assign-method"
                  value={assignPayMethod}
                  onChange={(e) => setAssignPayMethod(e.target.value as SubscriptionPaymentMethod)}
                >
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="assign-ref">مرجع الحوالة / الإيصال (اختياري)</label>
                <input
                  id="assign-ref"
                  dir="ltr"
                  value={assignPayRef}
                  onChange={(e) => {
                    setAssignPayRef(e.target.value);
                    setAssignIdemKey(createIdempotencyKey('assign'));
                  }}
                />
              </div>
              <div className="m08-field">
                <label htmlFor="assign-days">تخصيص أيام المدة (اختياري)</label>
                <input id="assign-days" type="number" min={1} max={3650} placeholder="حسب الباقة" value={assignDaysOverride} onChange={(e) => setAssignDaysOverride(e.target.value)} />
              </div>
              <div className="m08-field">
                <label htmlFor="assign-pay-note">ملاحظة مالية (اختياري)</label>
                <input id="assign-pay-note" value={assignPayNote} onChange={(e) => setAssignPayNote(e.target.value)} />
              </div>
              <div className="m08-field">
                <label htmlFor="assign-note">ملاحظة إدارية (اختياري)</label>
                <input id="assign-note" value={assignNote} onChange={(e) => setAssignNote(e.target.value)} />
              </div>
            </div>
            <div className="m08-panel-head">
              <label className="m08-check">
                <input
                  type="checkbox"
                  checked={assignIsTrial}
                  onChange={(e) => updateAssignContext(assignPlanId, e.target.checked)}
                />
                تفعيل كفترة تجريبية (إن وجدت أيام تجربة في الباقة)
              </label>
              <button type="submit" className="button" disabled={busy || !assignStoreId || !assignPlanId}>تعيين وتفعيل الاشتراك</button>
            </div>
          </form>

          {activeSubAction && (
            <form className="m08-panel" onSubmit={(e) => void submitSubAction(e)}>
              <div className="m08-panel-head">
                <h3>
                  {activeSubAction.kind === 'suspend'
                    ? `إيقاف اشتراك: ${activeSubAction.storeName}`
                    : activeSubAction.kind === 'reactivate'
                      ? `إعادة تفعيل / تمديد: ${activeSubAction.storeName}`
                      : `تسجيل حركة دفع / تحصيل: ${activeSubAction.storeName}`}
                </h3>
                <button type="button" className="button button-outline" onClick={() => setActiveSubAction(null)}>إلغاء</button>
              </div>
              {activeSubAction.kind === 'suspend' && (
                <div className="m08-field">
                  <label htmlFor="sub-suspend-reason">سبب الإيقاف الإلزامي (يظهر للبائع ويُخفي المتجر فوراً)</label>
                  <input id="sub-suspend-reason" required minLength={2} value={activeSubAction.reason} onChange={(e) => setActiveSubAction({ ...activeSubAction, reason: e.target.value })} />
                </div>
              )}
              {activeSubAction.kind === 'reactivate' && (
                <div className="m08-form-grid">
                  <div className="m08-field">
                    <label htmlFor="sub-extend-days">تمديد إضافي بالأيام (اختياري)</label>
                    <input id="sub-extend-days" type="number" min={1} max={3650} placeholder="دون تغيير المدة أو أدخل عدد الأيام" value={activeSubAction.extendDays} onChange={(e) => setActiveSubAction({ ...activeSubAction, extendDays: e.target.value })} />
                  </div>
                  <div className="m08-field">
                    <label htmlFor="sub-reactivate-note">ملاحظة</label>
                    <input id="sub-reactivate-note" value={activeSubAction.adminNote} onChange={(e) => setActiveSubAction({ ...activeSubAction, adminNote: e.target.value })} />
                  </div>
                </div>
              )}
              {activeSubAction.kind === 'payment' && (
                <div className="m08-form-grid">
                  <div className="m08-field">
                    <label htmlFor="sub-pay-status">حالة الدفع</label>
                    <select
                      id="sub-pay-status"
                      value={activeSubAction.paymentStatus}
                      onChange={(e) =>
                        setActiveSubAction({
                          ...activeSubAction,
                          paymentStatus: e.target.value as ManualPaymentStatus,
                          idempotencyKey: createIdempotencyKey('subpay'),
                        })
                      }
                    >
                      {Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </div>
                  <div className="m08-field">
                    <label htmlFor="sub-pay-amount">المبلغ المحصل فعلياً ({currency})</label>
                    <input
                      id="sub-pay-amount"
                      dir="ltr"
                      inputMode="decimal"
                      required={activeSubAction.paymentStatus === 'paid'}
                      value={activeSubAction.paidMajor}
                      onChange={(e) =>
                        setActiveSubAction({
                          ...activeSubAction,
                          paidMajor: e.target.value,
                          idempotencyKey: createIdempotencyKey('subpay'),
                        })
                      }
                    />
                  </div>
                  <div className="m08-field">
                    <label htmlFor="sub-pay-ref">مرجع الحوالة / الإيصال</label>
                    <input
                      id="sub-pay-ref"
                      dir="ltr"
                      value={activeSubAction.paymentRef}
                      onChange={(e) =>
                        setActiveSubAction({
                          ...activeSubAction,
                          paymentRef: e.target.value,
                          idempotencyKey: createIdempotencyKey('subpay'),
                        })
                      }
                    />
                  </div>
                  <div className="m08-field">
                    <label htmlFor="sub-pay-method">وسيلة التحصيل</label>
                    <select
                      id="sub-pay-method"
                      value={activeSubAction.paymentMethod}
                      onChange={(e) =>
                        setActiveSubAction({
                          ...activeSubAction,
                          paymentMethod: e.target.value as SubscriptionPaymentMethod,
                        })
                      }
                    >
                      {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </div>
                  <div className="m08-field">
                    <label htmlFor="sub-pay-ledger-note">ملاحظة السجل المالي</label>
                    <input id="sub-pay-ledger-note" value={activeSubAction.paymentNote} onChange={(e) => setActiveSubAction({ ...activeSubAction, paymentNote: e.target.value })} />
                  </div>
                  <div className="m08-field">
                    <label htmlFor="sub-pay-note">ملاحظة إدارية على الاشتراك</label>
                    <input id="sub-pay-note" value={activeSubAction.adminNote} onChange={(e) => setActiveSubAction({ ...activeSubAction, adminNote: e.target.value })} />
                  </div>
                </div>
              )}
              <button type="submit" className="button" disabled={busy}>
                {busy ? 'جارٍ التأكيد والحفظ…' : 'تأكيد وحفظ'}
              </button>
            </form>
          )}

          <section className="m08-panel">
            <div className="m08-panel-head">
              <h2>قائمة اشتراكات المتاجر</h2>
              <span className="muted small m08-num">إجمالي النتائج: {formatNumber(subsTotal)}</span>
            </div>

            <div className="m08-filter-bar">
              <div className="m08-field">
                <label htmlFor="sub-search">بحث بالمتجر أو البريد أو الباقة</label>
                <input id="sub-search" type="search" value={subQuery} onChange={(e) => { setSubQuery(e.target.value); setSubOffset(0); }} placeholder="ابحث…" />
              </div>
              <div className="m08-field">
                <label htmlFor="sub-filter-city">المدينة</label>
                <select id="sub-filter-city" value={subCityFilter} onChange={(e) => { setSubCityFilter(e.target.value); setSubOffset(0); }}>
                  <option value="">كل المدن</option>
                  {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="sub-filter-status">الحالة</label>
                <select id="sub-filter-status" value={subStatusFilter} onChange={(e) => { setSubStatusFilter(e.target.value); setSubOffset(0); }}>
                  <option value="">كل الحالات</option>
                  {Object.entries(SUBSCRIPTION_STATUS_LABELS).filter(([k]) => k !== 'none').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="sub-filter-plan">الباقة</label>
                <select id="sub-filter-plan" value={subPlanFilter} onChange={(e) => { setSubPlanFilter(e.target.value); setSubOffset(0); }}>
                  <option value="">كل الباقات</option>
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="sub-filter-kind">نوع الباقة</label>
                <select id="sub-filter-kind" value={subKindFilter} onChange={(e) => { setSubKindFilter(e.target.value); setSubOffset(0); }}>
                  <option value="">الكل (مجانية ومدفوعة)</option>
                  <option value="paid">مدفوعة</option>
                  <option value="free">مجانية</option>
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="sub-filter-pay">حالة الدفع</label>
                <select id="sub-filter-pay" value={subPayFilter} onChange={(e) => { setSubPayFilter(e.target.value); setSubOffset(0); }}>
                  <option value="">كل حالات الدفع</option>
                  {Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="sub-date-from">من تاريخ</label>
                <input id="sub-date-from" type="date" value={subDateFrom} onChange={(e) => { setSubDateFrom(e.target.value); setSubOffset(0); }} />
              </div>
              <div className="m08-field">
                <label htmlFor="sub-date-to">إلى تاريخ</label>
                <input id="sub-date-to" type="date" value={subDateTo} onChange={(e) => { setSubDateTo(e.target.value); setSubOffset(0); }} />
              </div>
              <div className="m08-field">
                <label htmlFor="sub-sort-by">الفرز حسب</label>
                <select id="sub-sort-by" value={subSortBy} onChange={(e) => { setSubSortBy(e.target.value as typeof subSortBy); setSubOffset(0); }}>
                  <option value="updatedAt">آخر تحديث</option>
                  <option value="expiresAt">تاريخ الانتهاء</option>
                  <option value="createdAt">تاريخ الإنشاء</option>
                  <option value="price">السعر</option>
                  <option value="maxProducts">حد المنتجات</option>
                  <option value="planName">اسم الباقة</option>
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="sub-sort-dir">الاتجاه</label>
                <select id="sub-sort-dir" value={subSortDir} onChange={(e) => { setSubSortDir(e.target.value as 'asc' | 'desc'); setSubOffset(0); }}>
                  <option value="desc">تنازلي</option>
                  <option value="asc">تصاعدي</option>
                </select>
              </div>
            </div>

            <div className="m08-table-scroll">
              <table className="m08-table">
                <thead>
                  <tr>
                    <th>المتجر والبائع</th>
                    <th>الباقة الحالية</th>
                    <th>الاستهلاك (1 منتج = 1)</th>
                    <th>الصلاحية</th>
                    <th>الحالة</th>
                    <th>التحصيل والمبلغ</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {subs.map((sub) => (
                    <tr key={sub.id}>
                      <td>
                        <strong>{sub.storeName}</strong>
                        <div className="m08-meta-line">
                          <span dir="ltr">{sub.vendorEmail}</span>
                          {sub.cityName && <><span>·</span><span>{sub.cityName}</span></>}
                        </div>
                      </td>
                      <td>
                        <strong>{sub.planNameSnapshot}</strong>
                        <div className="m08-meta-line">
                          <span>{sub.isTrial ? 'تجريبي' : sub.isFreePlan ? 'مجاني' : formatMinor(sub.priceMinorSnapshot, sub.currencySnapshot)}</span>
                        </div>
                      </td>
                      <td className="m08-num">
                        <strong>{formatNumber(sub.countedProducts)} / {formatNumber(sub.maxProductsSnapshot)}</strong>
                        {sub.excessProductsCount > 0 && (
                          <div className="m08-state-danger">تجاوز بـ {formatNumber(sub.excessProductsCount)} منتج</div>
                        )}
                      </td>
                      <td className="m08-num">
                        <div>ينتهي {formatDateAr(sub.expiresAt)}</div>
                        <div className="m08-meta-line">المتبقي: {formatNumber(sub.daysRemaining)} يوم</div>
                      </td>
                      <td>
                        <span className={`m08-state-label ${stateToneClass(sub.effectiveStatus)}`}>
                          {SUBSCRIPTION_STATUS_LABELS[sub.effectiveStatus] ?? sub.effectiveStatus}
                        </span>
                        {sub.suspensionReason && <div className="m08-meta-line">{sub.suspensionReason}</div>}
                      </td>
                      <td>
                        <span className={`m08-state-label ${stateToneClass(sub.manualPaymentStatus)}`}>
                          {PAYMENT_STATUS_LABELS[sub.manualPaymentStatus] ?? sub.manualPaymentStatus}
                        </span>
                        {sub.paidAmountMinor !== null && sub.paidAmountMinor > 0 && (
                          <div className="m08-meta-line m08-num">المحصل: {formatMinor(sub.paidAmountMinor, sub.currencySnapshot)}</div>
                        )}
                        {sub.manualPaymentRef && <div className="m08-meta-line" dir="ltr">{sub.manualPaymentRef}</div>}
                      </td>
                      <td>
                        <div className="m08-actions-row">
                          {sub.effectiveStatus !== 'suspended' ? (
                            <button type="button" className="button button-outline" onClick={() => setActiveSubAction({ id: sub.id, storeName: sub.storeName, kind: 'suspend', reason: '', extendDays: '', paymentStatus: sub.manualPaymentStatus, paymentRef: sub.manualPaymentRef ?? '', paidMajor: '', paymentMethod: 'manual_bank_transfer', paymentNote: '', adminNote: sub.adminNote ?? '', idempotencyKey: createIdempotencyKey('susp') })}>إيقاف</button>
                          ) : null}
                          <button type="button" className="button button-outline" onClick={() => setActiveSubAction({ id: sub.id, storeName: sub.storeName, kind: 'reactivate', reason: '', extendDays: '30', paymentStatus: sub.manualPaymentStatus, paymentRef: sub.manualPaymentRef ?? '', paidMajor: '', paymentMethod: 'manual_bank_transfer', paymentNote: '', adminNote: sub.adminNote ?? '', idempotencyKey: createIdempotencyKey('react') })}>تمديد / تفعيل</button>
                          <button
                            type="button"
                            className="button button-outline"
                            onClick={() => {
                              const suggestedStatus: ManualPaymentStatus =
                                sub.isFreePlan || sub.isTrial || sub.priceMinorSnapshot === 0
                                  ? sub.manualPaymentStatus
                                  : sub.manualPaymentStatus === 'paid'
                                    ? 'paid'
                                    : 'paid';
                              const remainingMinor = Math.max(0, sub.priceMinorSnapshot - (sub.paidAmountMinor ?? 0));
                              const defaultAmountMinor = remainingMinor > 0 ? remainingMinor : sub.priceMinorSnapshot;
                              setActiveSubAction({
                                id: sub.id,
                                storeName: sub.storeName,
                                kind: 'payment',
                                reason: '',
                                extendDays: '',
                                paymentStatus: suggestedStatus,
                                paymentRef: sub.manualPaymentRef ?? '',
                                paidMajor: defaultAmountMinor > 0 ? minorIntToMajorString(String(defaultAmountMinor), sub.currencySnapshot || currency) : '',
                                paymentMethod: 'manual_bank_transfer',
                                paymentNote: '',
                                adminNote: sub.adminNote ?? '',
                                idempotencyKey: createIdempotencyKey('subpay'),
                              });
                            }}
                          >
                            تسجيل تحصيل
                          </button>
                          <button type="button" className="button button-outline" onClick={() => void viewStoreHistory(sub)}>السجل</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!subs.length && <tr><td colSpan={7} className="muted">لا توجد اشتراكات مطابقة.</td></tr>}
                </tbody>
              </table>
            </div>

            <div className="m08-pagination">
              <div className="m08-meta-line m08-num">
                صفحة {formatNumber(subsCurrentPage)} من {formatNumber(subsPageCount)} · الإجمالي {formatNumber(subsTotal)}
              </div>
              <div className="m08-actions-row">
                <select aria-label="عدد الصفوف للاشتراكات" value={subLimit} onChange={(e) => { setSubLimit(Number(e.target.value)); setSubOffset(0); }}>
                  <option value={10}>10 / صفحة</option>
                  <option value={25}>25 / صفحة</option>
                  <option value={50}>50 / صفحة</option>
                </select>
                <button type="button" className="button button-outline" disabled={subOffset === 0} onClick={() => setSubOffset(Math.max(0, subOffset - subLimit))}>السابق</button>
                <button type="button" className="button button-outline" disabled={subOffset + subLimit >= subsTotal} onClick={() => setSubOffset(subOffset + subLimit)}>التالي</button>
              </div>
            </div>
          </section>

          {selectedStoreHistory && (
            <section className="m08-panel">
              <div className="m08-panel-head">
                <h3>السجل الزمني والمالي لمتجر: {selectedStoreHistory.storeName}</h3>
                <button type="button" className="button button-outline" onClick={() => setSelectedStoreHistory(null)}>إغلاق</button>
              </div>
              {selectedStoreHistory.payments.length > 0 && (
                <>
                  <h4>الحركات المالية المسجلة ({formatNumber(selectedStoreHistory.payments.length)})</h4>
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
                        {selectedStoreHistory.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="m08-num">{formatDateAr(p.paidAt ?? p.createdAt)}</td>
                            <td>{p.planNameSnapshot}</td>
                            <td>
                              <span className={`m08-state-label ${stateToneClass(p.paymentStatus)}`}>
                                {PAYMENT_STATUS_LABELS[p.paymentStatus] ?? p.paymentStatus}
                              </span>
                            </td>
                            <td className="m08-num"><strong>{formatMinor(p.amountMinor, p.currency)}</strong></td>
                            <td>
                              {p.paymentReference && <div dir="ltr">{p.paymentReference}</div>}
                              {p.note && <div className="m08-meta-line">{p.note}</div>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              <div className="m08-timeline">
                {selectedStoreHistory.items.map((h) => (
                  <article key={h.id} className="m08-timeline-item">
                    <div>
                      <strong>{HISTORY_EVENT_LABELS[h.eventType] ?? h.eventType}</strong>
                      <div className="m08-meta-line">
                        {h.previousStatus && <span>من: {SUBSCRIPTION_STATUS_LABELS[h.previousStatus] ?? h.previousStatus}</span>}
                        {h.newStatus && <><span>←</span><span>إلى: {SUBSCRIPTION_STATUS_LABELS[h.newStatus] ?? h.newStatus}</span></>}
                      </div>
                    </div>
                    <time className="m08-num muted small">{formatDateAr(h.createdAt)}</time>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ── TAB 3: REQUESTS (SERVER FILTERED/SORTED/PAGINATED + SAFE PAYMENT COLLECTION) ── */}
      {tab === 'requests' && (
        <div className="m08-page">
          {activeReqAction && (
            <form className="m08-panel" onSubmit={(e) => void submitReqAction(e)}>
              <div className="m08-panel-head">
                <h3>
                  {activeReqAction.kind === 'approve'
                    ? `اعتماد الطلب ${activeReqAction.refNumber}`
                    : activeReqAction.kind === 'reject'
                      ? `رفض الطلب ${activeReqAction.refNumber}`
                      : `تسجيل / تحديث دفع الطلب ${activeReqAction.refNumber}`}
                </h3>
                <button type="button" className="button button-outline" onClick={() => setActiveReqAction(null)}>إلغاء</button>
              </div>
              <div className="m08-form-grid">
                {activeReqAction.kind !== 'reject' && (
                  <>
                    <div className="m08-field">
                      <label htmlFor="req-pay-status">حالة التحصيل</label>
                      <select
                        id="req-pay-status"
                        value={activeReqAction.paymentStatus}
                        onChange={(e) =>
                          setActiveReqAction({
                            ...activeReqAction,
                            paymentStatus: e.target.value as ManualPaymentStatus,
                            idempotencyKey: createIdempotencyKey('reqpay'),
                          })
                        }
                      >
                        {Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </div>
                    <div className="m08-field">
                      <label htmlFor="req-pay-amount">المبلغ المحصل فعلياً ({currency})</label>
                      <input
                        id="req-pay-amount"
                        dir="ltr"
                        inputMode="decimal"
                        required={activeReqAction.paymentStatus === 'paid'}
                        value={activeReqAction.paidMajor}
                        onChange={(e) =>
                          setActiveReqAction({
                            ...activeReqAction,
                            paidMajor: e.target.value,
                            idempotencyKey: createIdempotencyKey('reqpay'),
                          })
                        }
                      />
                    </div>
                    <div className="m08-field">
                      <label htmlFor="req-pay-ref">مرجع الحوالة / السداد</label>
                      <input
                        id="req-pay-ref"
                        dir="ltr"
                        value={activeReqAction.paymentReference}
                        onChange={(e) =>
                          setActiveReqAction({
                            ...activeReqAction,
                            paymentReference: e.target.value,
                            idempotencyKey: createIdempotencyKey('reqpay'),
                          })
                        }
                      />
                    </div>
                    <div className="m08-field">
                      <label htmlFor="req-pay-method">وسيلة التحصيل</label>
                      <select
                        id="req-pay-method"
                        value={activeReqAction.paymentMethod}
                        onChange={(e) =>
                          setActiveReqAction({
                            ...activeReqAction,
                            paymentMethod: e.target.value as SubscriptionPaymentMethod,
                          })
                        }
                      >
                        {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </div>
                    <div className="m08-field m08-span-2">
                      <label htmlFor="req-pay-note">ملاحظة السجل المالي (اختياري)</label>
                      <input id="req-pay-note" value={activeReqAction.paymentNote} onChange={(e) => setActiveReqAction({ ...activeReqAction, paymentNote: e.target.value })} />
                    </div>
                  </>
                )}
                {activeReqAction.kind === 'reject' && (
                  <div className="m08-field m08-span-2">
                    <label htmlFor="req-reject-reason">سبب الرفض الإلزامي (يصل للبائع)</label>
                    <input id="req-reject-reason" required minLength={2} value={activeReqAction.rejectionReason} onChange={(e) => setActiveReqAction({ ...activeReqAction, rejectionReason: e.target.value })} />
                  </div>
                )}
                {activeReqAction.kind !== 'payment' && (
                  <div className="m08-field m08-span-2">
                    <label htmlFor="req-decision-note">ملاحظة القرار الإداري (اختياري)</label>
                    <input id="req-decision-note" value={activeReqAction.decisionNote} onChange={(e) => setActiveReqAction({ ...activeReqAction, decisionNote: e.target.value })} />
                  </div>
                )}
              </div>
              <button type="submit" className="button" disabled={busy}>
                {busy ? 'جارٍ التأكيد والحفظ…' : 'تأكيد الإجراء'}
              </button>
            </form>
          )}

          <section className="m08-panel">
            <div className="m08-panel-head">
              <h2>مركز طلبات الاشتراك والتجديد</h2>
              <span className="muted small m08-num">إجمالي النتائج: {formatNumber(reqsTotal)}</span>
            </div>

            <div className="m08-filter-bar">
              <div className="m08-field">
                <label htmlFor="req-search">بحث برقم الطلب أو المتجر أو البريد</label>
                <input id="req-search" type="search" value={reqQuery} onChange={(e) => { setReqQuery(e.target.value); setReqOffset(0); }} />
              </div>
              <div className="m08-field">
                <label htmlFor="req-filter-city">المدينة</label>
                <select id="req-filter-city" value={reqCityFilter} onChange={(e) => { setReqCityFilter(e.target.value); setReqOffset(0); }}>
                  <option value="">كل المدن</option>
                  {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="req-filter-plan">الباقة</label>
                <select id="req-filter-plan" value={reqPlanFilter} onChange={(e) => { setReqPlanFilter(e.target.value); setReqOffset(0); }}>
                  <option value="">كل الباقات</option>
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="req-filter-kind">نوع الباقة</label>
                <select id="req-filter-kind" value={reqKindFilter} onChange={(e) => { setReqKindFilter(e.target.value); setReqOffset(0); }}>
                  <option value="">الكل</option>
                  <option value="paid">مدفوعة</option>
                  <option value="free">مجانية</option>
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="req-filter-status">حالة الطلب</label>
                <select id="req-filter-status" value={reqStatusFilter} onChange={(e) => { setReqStatusFilter(e.target.value); setReqOffset(0); }}>
                  <option value="">كل الحالات</option>
                  {Object.entries(REQUEST_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="req-filter-type">نوع الطلب</label>
                <select id="req-filter-type" value={reqTypeFilter} onChange={(e) => { setReqTypeFilter(e.target.value); setReqOffset(0); }}>
                  <option value="">كل الأنواع</option>
                  {Object.entries(REQUEST_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="req-filter-pay">حالة الدفع</label>
                <select id="req-filter-pay" value={reqPayFilter} onChange={(e) => { setReqPayFilter(e.target.value); setReqOffset(0); }}>
                  <option value="">كل الحالات</option>
                  {Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="req-date-from">من تاريخ</label>
                <input id="req-date-from" type="date" value={reqDateFrom} onChange={(e) => { setReqDateFrom(e.target.value); setReqOffset(0); }} />
              </div>
              <div className="m08-field">
                <label htmlFor="req-date-to">إلى تاريخ</label>
                <input id="req-date-to" type="date" value={reqDateTo} onChange={(e) => { setReqDateTo(e.target.value); setReqOffset(0); }} />
              </div>
              <div className="m08-field">
                <label htmlFor="req-sort-by">الفرز</label>
                <select id="req-sort-by" value={reqSortBy} onChange={(e) => { setReqSortBy(e.target.value as typeof reqSortBy); setReqOffset(0); }}>
                  <option value="createdAt">التاريخ</option>
                  <option value="amountMinor">المبلغ</option>
                  <option value="requestStatus">الحالة</option>
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="req-sort-dir">الاتجاه</label>
                <select id="req-sort-dir" value={reqSortDir} onChange={(e) => { setReqSortDir(e.target.value as 'asc' | 'desc'); setReqOffset(0); }}>
                  <option value="desc">تنازلي</option>
                  <option value="asc">تصاعدي</option>
                </select>
              </div>
            </div>

            <div className="m08-table-scroll">
              <table className="m08-table">
                <thead>
                  <tr>
                    <th>المرجع</th>
                    <th>المتجر</th>
                    <th>النوع والباقة</th>
                    <th>المبلغ والحد</th>
                    <th>الدفع</th>
                    <th>حالة الطلب</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((reqRow) => (
                    <tr key={reqRow.id}>
                      <td className="m08-num">
                        <strong dir="ltr">{reqRow.refNumber}</strong>
                        <div className="m08-meta-line">{formatDateAr(reqRow.createdAt)}</div>
                      </td>
                      <td>
                        <strong>{reqRow.storeName}</strong>
                        <div className="m08-meta-line">
                          <span dir="ltr">{reqRow.vendorEmail}</span>
                          {reqRow.cityName && <><span>·</span><span>{reqRow.cityName}</span></>}
                        </div>
                      </td>
                      <td>
                        <div>{REQUEST_TYPE_LABELS[reqRow.requestType] ?? reqRow.requestType}</div>
                        <div className="m08-meta-line">{reqRow.planNameSnapshot}</div>
                      </td>
                      <td className="m08-num">
                        <strong>{reqRow.amountMinor === 0 ? 'مجاني / تجريبي' : formatMinor(reqRow.amountMinor, reqRow.currency)}</strong>
                        <div className="m08-meta-line">حد {formatNumber(reqRow.maxProductsSnapshot)} منتج</div>
                      </td>
                      <td>
                        <span className={`m08-state-label ${stateToneClass(reqRow.paymentStatus)}`}>
                          {PAYMENT_STATUS_LABELS[reqRow.paymentStatus] ?? reqRow.paymentStatus}
                        </span>
                        {reqRow.paymentReference && <div className="m08-meta-line" dir="ltr">{reqRow.paymentReference}</div>}
                      </td>
                      <td>
                        <span className={`m08-state-label ${stateToneClass(reqRow.requestStatus)}`}>
                          {REQUEST_STATUS_LABELS[reqRow.requestStatus] ?? reqRow.requestStatus}
                        </span>
                        {reqRow.rejectionReason && <div className="m08-meta-line">{reqRow.rejectionReason}</div>}
                      </td>
                      <td>
                        <div className="m08-actions-row">
                          {reqRow.requestStatus === 'pending_review' && (
                            <>
                              <button
                                type="button"
                                className="button"
                                onClick={() => {
                                  const isFreeOrTrial =
                                    reqRow.amountMinor === 0 ||
                                    reqRow.requestType === 'free' ||
                                    reqRow.requestType === 'trial';
                                  const defaultPayStatus: ManualPaymentStatus = isFreeOrTrial
                                    ? 'not_required'
                                    : reqRow.paymentStatus === 'paid'
                                      ? 'paid'
                                      : reqRow.paymentReference
                                        ? 'pending'
                                        : 'unpaid';
                                  setActiveReqAction({
                                    id: reqRow.id,
                                    refNumber: reqRow.refNumber,
                                    kind: 'approve',
                                    decisionNote: '',
                                    rejectionReason: '',
                                    paymentStatus: defaultPayStatus,
                                    paymentReference: reqRow.paymentReference ?? '',
                                    paidMajor:
                                      defaultPayStatus === 'paid' && reqRow.amountMinor > 0
                                        ? minorIntToMajorString(String(reqRow.amountMinor), reqRow.currency)
                                        : '',
                                    paymentMethod: 'manual_bank_transfer',
                                    paymentNote: '',
                                    idempotencyKey: createIdempotencyKey('approve'),
                                  });
                                }}
                              >
                                اعتماد
                              </button>
                              <button
                                type="button"
                                className="button button-danger"
                                onClick={() =>
                                  setActiveReqAction({
                                    id: reqRow.id,
                                    refNumber: reqRow.refNumber,
                                    kind: 'reject',
                                    decisionNote: '',
                                    rejectionReason: '',
                                    paymentStatus: reqRow.paymentStatus,
                                    paymentReference: reqRow.paymentReference ?? '',
                                    paidMajor: '',
                                    paymentMethod: 'manual_bank_transfer',
                                    paymentNote: '',
                                    idempotencyKey: createIdempotencyKey('reject'),
                                  })
                                }
                              >
                                رفض
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            className="button button-outline"
                            onClick={() =>
                              setActiveReqAction({
                                id: reqRow.id,
                                refNumber: reqRow.refNumber,
                                kind: 'payment',
                                decisionNote: '',
                                rejectionReason: '',
                                paymentStatus: reqRow.paymentStatus === 'unpaid' && reqRow.amountMinor > 0 ? 'paid' : reqRow.paymentStatus,
                                paymentReference: reqRow.paymentReference ?? '',
                                paidMajor: reqRow.amountMinor > 0 ? minorIntToMajorString(String(reqRow.amountMinor), reqRow.currency) : '',
                                paymentMethod: 'manual_bank_transfer',
                                paymentNote: '',
                                idempotencyKey: createIdempotencyKey('reqpay'),
                              })
                            }
                          >
                            الدفع
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!requests.length && <tr><td colSpan={7} className="muted">لا توجد طلبات مطابقة.</td></tr>}
                </tbody>
              </table>
            </div>

            <div className="m08-pagination">
              <div className="m08-meta-line m08-num">
                صفحة {formatNumber(reqsCurrentPage)} من {formatNumber(reqsPageCount)} · الإجمالي {formatNumber(reqsTotal)}
              </div>
              <div className="m08-actions-row">
                <select aria-label="عدد الصفوف للطلبات" value={reqLimit} onChange={(e) => { setReqLimit(Number(e.target.value)); setReqOffset(0); }}>
                  <option value={10}>10 / صفحة</option>
                  <option value={25}>25 / صفحة</option>
                  <option value={50}>50 / صفحة</option>
                </select>
                <button type="button" className="button button-outline" disabled={reqOffset === 0} onClick={() => setReqOffset(Math.max(0, reqOffset - reqLimit))}>السابق</button>
                <button type="button" className="button button-outline" disabled={reqOffset + reqLimit >= reqsTotal} onClick={() => setReqOffset(reqOffset + reqLimit)}>التالي</button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ── TAB 4: FINANCIAL REPORTS & PAYMENTS LEDGER ── */}
      {tab === 'reports' && (
        <div className="m08-page">
          <section className="m08-panel">
            <div className="m08-panel-head">
              <div>
                <h2>التقارير المالية وسجل التحصيلات</h2>
                <p className="muted small">يُفصل التحصيل المؤكد عن المبالغ المعلقة والمستحقة والمستردة، وتُعرض كل عملة بشكل مستقل دون خلط.</p>
              </div>
              <button
                type="button"
                className="button button-outline"
                onClick={() => {
                  setRepQuery('');
                  setRepCityFilter('');
                  setRepPlanFilter('');
                  setRepPayStatusFilter('');
                  setRepDateFrom('');
                  setRepDateTo('');
                  setRepOffset(0);
                }}
              >
                إعادة ضبط الفلاتر
              </button>
            </div>

            <div className="m08-filter-bar">
              <div className="m08-field">
                <label htmlFor="rep-search">بحث بالمرجع أو المتجر أو الملاحظة</label>
                <input id="rep-search" type="search" value={repQuery} onChange={(e) => { setRepQuery(e.target.value); setRepOffset(0); }} placeholder="TRX / اسم المتجر…" />
              </div>
              <div className="m08-field">
                <label htmlFor="rep-city">المدينة</label>
                <select id="rep-city" value={repCityFilter} onChange={(e) => { setRepCityFilter(e.target.value); setRepOffset(0); }}>
                  <option value="">كل المدن</option>
                  {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="rep-plan">الباقة</label>
                <select id="rep-plan" value={repPlanFilter} onChange={(e) => { setRepPlanFilter(e.target.value); setRepOffset(0); }}>
                  <option value="">كل الباقات</option>
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="rep-pay-status">حالة الدفع</label>
                <select id="rep-pay-status" value={repPayStatusFilter} onChange={(e) => { setRepPayStatusFilter(e.target.value); setRepOffset(0); }}>
                  <option value="">كل الحالات</option>
                  {Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="rep-date-from">من تاريخ</label>
                <input id="rep-date-from" type="date" value={repDateFrom} onChange={(e) => { setRepDateFrom(e.target.value); setRepOffset(0); }} />
              </div>
              <div className="m08-field">
                <label htmlFor="rep-date-to">إلى تاريخ</label>
                <input id="rep-date-to" type="date" value={repDateTo} onChange={(e) => { setRepDateTo(e.target.value); setRepOffset(0); }} />
              </div>
              <div className="m08-field">
                <label htmlFor="rep-sort-by">الفرز</label>
                <select id="rep-sort-by" value={repSortBy} onChange={(e) => { setRepSortBy(e.target.value as typeof repSortBy); setRepOffset(0); }}>
                  <option value="createdAt">تاريخ التسجيل</option>
                  <option value="paidAt">تاريخ السداد</option>
                  <option value="amountMinor">المبلغ</option>
                </select>
              </div>
              <div className="m08-field">
                <label htmlFor="rep-sort-dir">الاتجاه</label>
                <select id="rep-sort-dir" value={repSortDir} onChange={(e) => { setRepSortDir(e.target.value as 'asc' | 'desc'); setRepOffset(0); }}>
                  <option value="desc">تنازلي</option>
                  <option value="asc">تصاعدي</option>
                </select>
              </div>
            </div>

            {reports && (
              <div className="m08-kpi-grid" aria-label="ملخص السجل المالي متعدد العملات">
                <article className="m08-kpi-card">
                  <span>التحصيل المؤكد (مدفوع)</span>
                  <CurrencyTotalsPills totals={reports.revenue.confirmedByCurrency} fallbackCurrency={currency} />
                  <small>{formatNumber(reports.revenue.paidTransactionsCount)} حركة مؤكدة من أصل {formatNumber(reports.revenue.totalTransactionsCount)}</small>
                </article>
                <article className="m08-kpi-card">
                  <span>مبالغ قيد التحصيل / المراجعة</span>
                  <CurrencyTotalsPills totals={reports.revenue.pendingByCurrency} fallbackCurrency={currency} />
                  <small>مستقلة عن التحصيل المؤكد</small>
                </article>
                <article className="m08-kpi-card">
                  <span>مستحقات غير مدفوعة</span>
                  <CurrencyTotalsPills totals={reports.revenue.unpaidByCurrency} fallbackCurrency={currency} />
                  <small>التزامات مالية مفتوحة</small>
                </article>
                <article className="m08-kpi-card">
                  <span>المبالغ المستردة</span>
                  <CurrencyTotalsPills totals={reports.revenue.refundedByCurrency} fallbackCurrency={currency} />
                  <small>سجلات الاسترداد الموثقة</small>
                </article>
              </div>
            )}
          </section>

          {reports && (
            <div className="m08-split">
              <section className="m08-panel">
                <h3>الأداء حسب الباقة والمدينة</h3>
                <div className="m08-table-scroll">
                  <table className="m08-table">
                    <thead>
                      <tr>
                        <th>الباقة / التصنيف</th>
                        <th>الاشتراكات</th>
                        <th>التحصيل المؤكد</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reports.byPlan.map((row) => (
                        <tr key={row.planId}>
                          <td>
                            <strong>{row.planName}</strong>
                            <div className="m08-meta-line">{row.planKind === 'free' ? 'مجانية' : 'مدفوعة'}</div>
                          </td>
                          <td className="m08-num">{formatNumber(row.subscriptionsCount)}</td>
                          <td><CurrencyTotalsPills totals={row.confirmedByCurrency} fallbackCurrency={currency} /></td>
                        </tr>
                      ))}
                      {!reports.byPlan.length && <tr><td colSpan={3} className="muted">لا توجد بيانات للباقات ضمن الفلتر.</td></tr>}
                    </tbody>
                  </table>
                </div>

                <h4>توزيع المدن</h4>
                <div className="m08-table-scroll">
                  <table className="m08-table">
                    <thead>
                      <tr>
                        <th>المدينة</th>
                        <th>الاشتراكات</th>
                        <th>التحصيل المؤكد</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reports.byCity.map((row) => (
                        <tr key={row.cityId ?? '__none__'}>
                          <td><strong>{row.cityName}</strong></td>
                          <td className="m08-num">{formatNumber(row.subscriptionsCount)}</td>
                          <td><CurrencyTotalsPills totals={row.confirmedByCurrency} fallbackCurrency={currency} /></td>
                        </tr>
                      ))}
                      {!reports.byCity.length && <tr><td colSpan={3} className="muted">لا توجد بيانات للمدن ضمن الفلتر.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="m08-panel">
                <h3>توزيع الحالات وأنواع الطلبات</h3>
                <div className="m08-kpi-grid">
                  {Object.entries(reports.byStatus).map(([st, cnt]) => (
                    <article key={st} className="m08-kpi-card">
                      <span>{SUBSCRIPTION_STATUS_LABELS[st] ?? st}</span>
                      <strong className="m08-num">{formatNumber(cnt)}</strong>
                    </article>
                  ))}
                </div>
                <div className="m08-kpi-grid">
                  {Object.entries(reports.byRequestType).map(([rt, cnt]) => (
                    <article key={rt} className="m08-kpi-card">
                      <span>{REQUEST_TYPE_LABELS[rt] ?? rt}</span>
                      <strong className="m08-num">{formatNumber(cnt)}</strong>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          )}

          <section className="m08-panel">
            <div className="m08-panel-head">
              <div>
                <h3>دفتر الحركات المالية (subscription_payments)</h3>
                {paymentsSummary && (
                  <div className="m08-meta-line">
                    <span>إجمالي المطابق: {formatNumber(paymentsTotal)}</span>
                    <span>·</span>
                    <span>مؤكد حسب الفلتر:</span>
                    {formatCurrencyTotalsList(paymentsSummary.confirmedByCurrency, currency).map((c) => (
                      <strong key={c.currency} className="m08-num">{c.formatted}</strong>
                    ))}
                  </div>
                )}
              </div>
              <span className="muted small m08-num">إجمالي النتائج: {formatNumber(paymentsTotal)}</span>
            </div>

            <div className="m08-table-scroll">
              <table className="m08-table">
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>المتجر والمدينة</th>
                    <th>الباقة</th>
                    <th>الحالة</th>
                    <th>المبلغ والعملة</th>
                    <th>المرجع والملاحظة</th>
                  </tr>
                </thead>
                <tbody>
                  {paymentRows.map((p) => (
                    <tr key={p.id}>
                      <td className="m08-num">
                        <div>{formatDateAr(p.paidAt ?? p.createdAt)}</div>
                        <div className="m08-meta-line" dir="ltr">{p.idempotencyKey.slice(0, 18)}</div>
                      </td>
                      <td>
                        <strong>{p.storeName || p.storeId}</strong>
                        {p.cityName && <div className="m08-meta-line">{p.cityName}</div>}
                      </td>
                      <td>{p.planName || p.planNameSnapshot}</td>
                      <td>
                        <span className={`m08-state-label ${stateToneClass(p.paymentStatus)}`}>
                          {PAYMENT_STATUS_LABELS[p.paymentStatus] ?? p.paymentStatus}
                        </span>
                      </td>
                      <td className="m08-num">
                        <strong>{formatMinor(p.amountMinor, p.currency)}</strong>
                      </td>
                      <td>
                        {p.paymentReference && <div dir="ltr">{p.paymentReference}</div>}
                        {p.note && <div className="m08-meta-line">{p.note}</div>}
                        {!p.paymentReference && !p.note && '—'}
                      </td>
                    </tr>
                  ))}
                  {!paymentRows.length && <tr><td colSpan={6} className="muted">لا توجد حركات مالية مطابقة للفلاتر الحالية.</td></tr>}
                </tbody>
              </table>
            </div>

            <div className="m08-pagination">
              <div className="m08-meta-line m08-num">
                صفحة {formatNumber(repCurrentPage)} من {formatNumber(repPageCount)} · الإجمالي {formatNumber(paymentsTotal)}
              </div>
              <div className="m08-actions-row">
                <select aria-label="عدد صفوف المدفوعات" value={repLimit} onChange={(e) => { setRepLimit(Number(e.target.value)); setRepOffset(0); }}>
                  <option value={10}>10 / صفحة</option>
                  <option value={20}>20 / صفحة</option>
                  <option value={50}>50 / صفحة</option>
                </select>
                <button type="button" className="button button-outline" disabled={repOffset === 0} onClick={() => setRepOffset(Math.max(0, repOffset - repLimit))}>السابق</button>
                <button type="button" className="button button-outline" disabled={repOffset + repLimit >= paymentsTotal} onClick={() => setRepOffset(repOffset + repLimit)}>التالي</button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ── TAB 5: VERIFICATION DOCUMENTS ── */}
      {tab === 'documents' && (
        <div className="m08-page">
          {activeDocReject && (
            <form className="m08-panel" onSubmit={(e) => void submitDocReject(e)}>
              <div className="m08-panel-head">
                <h3>رفض الوثيقة: {activeDocReject.label}</h3>
                <button type="button" className="button button-outline" onClick={() => setActiveDocReject(null)}>إلغاء</button>
              </div>
              <div className="m08-field">
                <label htmlFor="doc-reject-reason">سبب الرفض الإلزامي</label>
                <input id="doc-reject-reason" required minLength={2} value={activeDocReject.reason} onChange={(e) => setActiveDocReject({ ...activeDocReject, reason: e.target.value })} />
              </div>
              <button type="submit" className="button button-danger" disabled={busy}>تأكيد الرفض</button>
            </form>
          )}

          <section className="m08-panel">
            <div className="m08-filter-bar">
              <div className="m08-field">
                <label htmlFor="doc-search">بحث بالمتجر أو الوثيقة</label>
                <input id="doc-search" type="search" value={docQuery} onChange={(e) => setDocQuery(e.target.value)} />
              </div>
              <div className="m08-field">
                <label htmlFor="doc-filter-status">حالة الوثيقة</label>
                <select id="doc-filter-status" value={docStatusFilter} onChange={(e) => setDocStatusFilter(e.target.value)}>
                  <option value="">كل الحالات</option>
                  {Object.entries(DOC_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            </div>

            <div className="m08-table-scroll">
              <table className="m08-table">
                <thead>
                  <tr>
                    <th>المتجر والبيانات التجارية</th>
                    <th>الوثيقة</th>
                    <th>الملف والحجم</th>
                    <th>الحالة</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDocs.map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <strong>{doc.storeName}</strong>
                        <div className="m08-meta-line" dir="ltr">{doc.vendorEmail}</div>
                        {doc.commercialProfile?.commercialRegNumber && (
                          <div className="m08-meta-line">س.ت: <span dir="ltr">{doc.commercialProfile.commercialRegNumber}</span></div>
                        )}
                      </td>
                      <td>
                        <strong>{doc.label}</strong>
                        <div className="m08-meta-line">{DOC_TYPE_LABELS[doc.docType] ?? doc.docType}</div>
                      </td>
                      <td>
                        <div dir="ltr">{doc.originalName}</div>
                        <div className="m08-meta-line m08-num">{formatBytes(doc.byteSize)} · {formatDateAr(doc.createdAt)}</div>
                      </td>
                      <td>
                        <span className={`m08-state-label ${stateToneClass(doc.status)}`}>
                          {DOC_STATUS_LABELS[doc.status] ?? doc.status}
                        </span>
                        {doc.rejectionReason && <div className="m08-meta-line">{doc.rejectionReason}</div>}
                      </td>
                      <td>
                        <div className="m08-actions-row">
                          <a className="button button-outline" href={doc.downloadUrl} target="_blank" rel="noreferrer">عرض خاص</a>
                          <button type="button" className="button" disabled={busy || doc.status === 'approved'} onClick={() => void approveDoc(doc)}>اعتماد</button>
                          <button type="button" className="button button-danger" disabled={busy} onClick={() => setActiveDocReject({ id: doc.id, label: doc.label, reason: '' })}>رفض</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!filteredDocs.length && <tr><td colSpan={5} className="muted">لا توجد وثائق مرفوعة حالياً.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ── TAB 6: REGISTRATION SETTINGS ── */}
      {tab === 'registration' && regSettings && (
        <form className="m08-panel" onSubmit={(e) => void saveRegistrationSettings(e)}>
          <div className="m08-panel-head">
            <h2>إعدادات تسجيل البائعين والتوثيق</h2>
            <button type="submit" className="button" disabled={busy}>حفظ إعدادات التسجيل</button>
          </div>
          <p className="muted">حدد لكل حقل في نموذج تسجيل التاجر وملفه التجاري ما إذا كان إلزامياً أو اختيارياً أو غير مطلوب.</p>

          <div className="m08-reg-matrix">
            {(Object.keys(FIELD_LABEL_MAP) as Array<keyof RegistrationFieldsConfig>).map((key) => (
              <div key={key} className="m08-reg-matrix-item">
                <label htmlFor={`reg-field-${key}`}>{FIELD_LABEL_MAP[key]}</label>
                <select
                  id={`reg-field-${key}`}
                  value={regSettings.fieldsConfig[key]}
                  onChange={(e) =>
                    setRegSettings({
                      ...regSettings,
                      fieldsConfig: {
                        ...regSettings.fieldsConfig,
                        [key]: e.target.value as FieldMode,
                      },
                    })
                  }
                >
                  <option value="required">إلزامي</option>
                  <option value="optional">اختياري</option>
                  <option value="not_required">غير مطلوب</option>
                </select>
              </div>
            ))}
          </div>

          <div className="m08-form-grid">
            <label className="m08-check">
              <input
                type="checkbox"
                checked={regSettings.requireActiveSubscription}
                onChange={(e) => setRegSettings({ ...regSettings, requireActiveSubscription: e.target.checked })}
              />
              اشتراط اشتراك مفعّل لظهور المتجر ومنتجاته وإدارة الكتالوج
            </label>
            <label className="m08-check">
              <input
                type="checkbox"
                checked={regSettings.allowPublicPlanSelectionOnRegister}
                onChange={(e) => setRegSettings({ ...regSettings, allowPublicPlanSelectionOnRegister: e.target.checked })}
              />
              إتاحة اختيار الباقة أثناء صفحة تسجيل التاجر
            </label>
            <label className="m08-check">
              <input
                type="checkbox"
                checked={regSettings.requireDocumentsBeforeStoreApproval}
                onChange={(e) => setRegSettings({ ...regSettings, requireDocumentsBeforeStoreApproval: e.target.checked })}
              />
              اشتراط وجود وثيقة معتمدة واحدة على الأقل قبل اعتماد المتجر
            </label>
            <div className="m08-field">
              <label htmlFor="reg-max-doc-bytes">الحد الأقصى لحجم الوثيقة (بايت، حتى 5 م.ب)</label>
              <input
                id="reg-max-doc-bytes"
                type="number"
                min={102400}
                max={5242880}
                value={regSettings.maxDocumentSizeBytes}
                onChange={(e) => setRegSettings({ ...regSettings, maxDocumentSizeBytes: Number(e.target.value) })}
              />
            </div>
          </div>
        </form>
      )}

      {/* ── TAB 7: NOTIFICATIONS & AUDIT LOG ── */}
      {tab === 'notifications' && (
        <div className="m08-page">
          {notifSettings && (
            <form className="m08-panel" onSubmit={(e) => void saveNotificationSettings(e)}>
              <div className="m08-panel-head">
                <h2>إعدادات تنبيهات الاشتراكات</h2>
                <div className="m08-actions-row">
                  <button type="button" className="button button-outline" disabled={busy} onClick={() => void runNotificationSweep()}>
                    تشغيل فحص التنبيهات الآن
                  </button>
                  <button type="submit" className="button" disabled={busy}>حفظ الإعدادات</button>
                </div>
              </div>
              <p className="muted">تُرسل التنبيهات عبر نظام الرسائل الداخلي القائم (vendor_admin) مع حفظ سجل المنع من التكرار وقابلية ربط القنوات مستقبلاً.</p>

              <div className="m08-form-grid">
                <label className="m08-check m08-span-2">
                  <input type="checkbox" checked={notifSettings.enabled} onChange={(e) => setNotifSettings({ ...notifSettings, enabled: e.target.checked })} />
                  تفعيل تنبيهات الاشتراكات تلقائياً
                </label>
                <div className="m08-field">
                  <label htmlFor="notif-days">أيام التنبيه قبل الانتهاء (مفصولة بفاصلة)</label>
                  <input id="notif-days" dir="ltr" value={daysBeforeText} onChange={(e) => setDaysBeforeText(e.target.value)} />
                </div>
                <div className="m08-field">
                  <label htmlFor="notif-cooldown">فترة التهدئة بين التنبيهات المتكررة (ساعة)</label>
                  <input id="notif-cooldown" type="number" min={1} max={720} value={cooldownHoursText} onChange={(e) => setCooldownHoursText(e.target.value)} />
                </div>
                <div className="m08-span-2 m08-check-row">
                  <label className="m08-check"><input type="checkbox" checked={notifSettings.channelsConfig.inApp} onChange={(e) => setNotifSettings({ ...notifSettings, channelsConfig: { ...notifSettings.channelsConfig, inApp: e.target.checked } })} />تنبيهات نظام الرسائل الداخلي</label>
                  <label className="m08-check"><input type="checkbox" checked={notifSettings.channelsConfig.emailReady} onChange={(e) => setNotifSettings({ ...notifSettings, channelsConfig: { ...notifSettings.channelsConfig, emailReady: e.target.checked } })} />جاهزية البريد الإلكتروني</label>
                  <label className="m08-check"><input type="checkbox" checked={notifSettings.channelsConfig.whatsappReady} onChange={(e) => setNotifSettings({ ...notifSettings, channelsConfig: { ...notifSettings.channelsConfig, whatsappReady: e.target.checked } })} />جاهزية واتساب</label>
                  <label className="m08-check"><input type="checkbox" checked={notifSettings.channelsConfig.smsReady} onChange={(e) => setNotifSettings({ ...notifSettings, channelsConfig: { ...notifSettings.channelsConfig, smsReady: e.target.checked } })} />جاهزية الرسائل القصيرة SMS</label>
                </div>
              </div>
            </form>
          )}

          <section className="m08-panel">
            <h2>التنبيهات التي تعذر إرسالها</h2>
            {failedNotifications.length === 0 ? <p className="muted">لا توجد تنبيهات بانتظار إعادة الإرسال.</p> : (
              <ul>
                {failedNotifications.map(item => (
                  <li key={item.id} className="m08-actions-row">
                    <span>{item.storeName} · {item.title} · {formatDateAr(item.sentAt)}</span>
                    <button type="button" className="button button-outline" disabled={busy} onClick={() => void retryNotification(item.id)}>إعادة إرسال</button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="m08-panel">
            <h2>سجل أحداث الاشتراكات والتدقيق</h2>
            <div className="m08-table-scroll">
              <table className="m08-table">
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>المتجر</th>
                    <th>الحدث</th>
                    <th>الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {historyRows.map((h) => (
                    <tr key={h.id}>
                      <td className="m08-num">{formatDateAr(h.createdAt)}</td>
                      <td><strong>{h.storeName || h.storeId}</strong></td>
                      <td>{HISTORY_EVENT_LABELS[h.eventType] ?? h.eventType}</td>
                      <td>
                        <div className="m08-meta-line">
                          {h.previousStatus && <span>{SUBSCRIPTION_STATUS_LABELS[h.previousStatus] ?? h.previousStatus}</span>}
                          {h.newStatus && <><span>←</span><strong>{SUBSCRIPTION_STATUS_LABELS[h.newStatus] ?? h.newStatus}</strong></>}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!historyRows.length && <tr><td colSpan={4} className="muted">لا توجد أحداث مسجلة بعد.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
