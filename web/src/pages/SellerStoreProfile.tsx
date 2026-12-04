import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import CityPicker from '../components/CityPicker';
import { StarRatingBadge } from '../components/StarRating';
import { STORE_STATUS_LABELS, type VendorStore } from '../lib/vendor-product-model';
import { useVendorUnsaved } from '../lib/use-vendor-unsaved';

type VisibilityMode = 'always_public' | 'vendor_choice' | 'hidden';
type SocialPlatform = 'whatsapp' | 'instagram' | 'x' | 'facebook' | 'tiktok' | 'snapchat' | 'youtube' | 'linkedin' | 'email';

interface StoreSocialLink {
  platform: SocialPlatform;
  url: string;
  label?: string;
}

interface VisibilityFieldMeta {
  key: string;
  label: string;
  group: 'identity' | 'location' | 'contact' | 'metrics';
  hint: string;
}

interface VendorVisibilityResponse {
  profile: {
    publicRegion: string | null;
    publicAddress: string | null;
    websiteUrl: string | null;
    workingHours: string | null;
    storeSocialLinks: StoreSocialLink[];
    visibilityFlags: Record<string, boolean>;
  };
  platformPolicy: Record<string, VisibilityMode>;
  fieldsMeta: VisibilityFieldMeta[];
  effectiveVisibility: Record<string, boolean>;
  previewStore: Record<string, unknown>;
}

const PLATFORM_OPTIONS: Array<{ value: SocialPlatform; label: string }> = [
  { value: 'instagram', label: 'إنستغرام' },
  { value: 'whatsapp', label: 'واتساب' },
  { value: 'x', label: 'إكس (تويتر)' },
  { value: 'tiktok', label: 'تيك توك' },
  { value: 'snapchat', label: 'سناب شات' },
  { value: 'facebook', label: 'فيسبوك' },
  { value: 'youtube', label: 'يوتيوب' },
  { value: 'linkedin', label: 'لينكدإن' },
  { value: 'email', label: 'بريد إلكتروني' },
];

function initial(store: VendorStore) {
  const channel = (type: string) => store.contactChannels.find((item) => item.type === type)?.value ?? '';
  return {
    name: store.name,
    description: store.description,
    cityId: store.cityId ?? '',
    whatsapp: channel('whatsapp'),
    phone: channel('phone'),
    email: channel('email'),
    url: channel('url'),
  };
}

export default function SellerStoreProfile({ store, onSaved }: { store: VendorStore; onSaved: () => void }) {
  const [form, setForm] = useState(() => initial(store));
  const [baseline, setBaseline] = useState(() => JSON.stringify(initial(store)));
  const [logo, setLogo] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inFlight = useRef(false);
  const guard = useVendorUnsaved(JSON.stringify(form) !== baseline || Boolean(logo || cover), busy);

  // R08 Public visibility & extended public profile state
  const [visData, setVisData] = useState<VendorVisibilityResponse | null>(null);
  const [publicRegion, setPublicRegion] = useState('');
  const [publicAddress, setPublicAddress] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [workingHours, setWorkingHours] = useState('');
  const [storeSocialLinks, setStoreSocialLinks] = useState<StoreSocialLink[]>([]);
  const [visibilityFlags, setVisibilityFlags] = useState<Record<string, boolean>>({});
  const [visBusy, setVisBusy] = useState(false);
  const [visError, setVisError] = useState('');
  const [visNotice, setVisNotice] = useState('');

  useEffect(() => {
    setForm(initial(store));
    setBaseline(JSON.stringify(initial(store)));
  }, [store.id]);

  useEffect(() => {
    let active = true;
    api<VendorVisibilityResponse>('GET', '/api/vendor/visibility')
      .then((res) => {
        if (!active) return;
        setVisData(res);
        setPublicRegion(res.profile.publicRegion ?? '');
        setPublicAddress(res.profile.publicAddress ?? '');
        setWebsiteUrl(res.profile.websiteUrl ?? '');
        setWorkingHours(res.profile.workingHours ?? '');
        setStoreSocialLinks(res.profile.storeSocialLinks ?? []);
        setVisibilityFlags(res.profile.visibilityFlags ?? {});
      })
      .catch(() => {
        /* Handled softly if visibility endpoint fails */
      });
    return () => {
      active = false;
    };
  }, [store.id]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const contactChannels = ['whatsapp', 'phone', 'email', 'url'].flatMap((type) => {
        const value = form[type as keyof typeof form].trim();
        return value ? [{ type, value }] : [];
      });
      await api('PATCH', '/api/vendor/store', {
        name: form.name.trim(),
        description: form.description,
        cityId: form.cityId || null,
        contactChannels,
      });
      setBaseline(JSON.stringify(form));
      for (const [kind, file] of [['logo', logo], ['cover', cover]] as const) {
        if (!file) continue;
        const data = new FormData();
        data.append('file', file);
        await api('POST', `/api/vendor/store/media?kind=${kind}`, data);
        if (kind === 'logo') setLogo(null);
        else setCover(null);
      }
      guard.current = { dirty: false, busy: false };
      setNotice('حُفظ ملف المتجر وقنوات التواصل.');
      onSaved();
      // Refresh visitor preview too
      api<VendorVisibilityResponse>('GET', '/api/vendor/visibility')
        .then((res) => setVisData(res))
        .catch(() => {});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ ملف المتجر.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function saveVisibility(event: FormEvent) {
    event.preventDefault();
    if (visBusy) return;
    setVisBusy(true);
    setVisError('');
    setVisNotice('');
    try {
      const cleanedLinks = storeSocialLinks.filter((l) => l.url.trim().length > 0);
      const res = await api<VendorVisibilityResponse>('PATCH', '/api/vendor/visibility', {
        publicRegion: publicRegion.trim() || null,
        publicAddress: publicAddress.trim() || null,
        websiteUrl: websiteUrl.trim() || null,
        workingHours: workingHours.trim() || null,
        storeSocialLinks: cleanedLinks,
        visibilityFlags,
      });
      setVisData(res);
      setStoreSocialLinks(res.profile.storeSocialLinks);
      setVisibilityFlags(res.profile.visibilityFlags);
      setVisNotice('تم حفظ بيانات الظهور والخصوصية وتحديث معاينة الزائر.');
      onSaved();
    } catch (cause) {
      setVisError(cause instanceof Error ? cause.message : 'تعذر حفظ إعدادات الخصوصية والظهور.');
    } finally {
      setVisBusy(false);
    }
  }

  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('POST', '/api/vendor/store/submit');
      setNotice('أُرسل طلب المتجر إلى إدارة المنصة. لا يمكن تفعيل البيع قبل الاعتماد الإداري.');
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إرسال طلب المتجر.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  // Live local effective visibility computation matching backend logic
  const liveEffective = useMemo(() => {
    const out: Record<string, boolean> = {};
    const policy = visData?.platformPolicy ?? {};
    for (const meta of visData?.fieldsMeta ?? []) {
      const mode = policy[meta.key] ?? 'vendor_choice';
      if (mode === 'always_public') out[meta.key] = true;
      else if (mode === 'hidden') out[meta.key] = false;
      else out[meta.key] = visibilityFlags[meta.key] !== false;
    }
    return out;
  }, [visData, visibilityFlags]);

  const previewChannels = useMemo(() => {
    const out: Array<{ label: string; value: string }> = [];
    if (liveEffective.contactWhatsapp && form.whatsapp.trim()) out.push({ label: 'واتساب', value: form.whatsapp.trim() });
    if (liveEffective.contactPhone && form.phone.trim()) out.push({ label: 'هاتف', value: form.phone.trim() });
    if (liveEffective.contactEmail && form.email.trim()) out.push({ label: 'بريد إلكتروني', value: form.email.trim() });
    if (liveEffective.websiteUrl && (websiteUrl.trim() || form.url.trim())) {
      out.push({ label: 'الموقع الإلكتروني', value: websiteUrl.trim() || form.url.trim() });
    }
    return out;
  }, [liveEffective, form.whatsapp, form.phone, form.email, form.url, websiteUrl]);

  return (
    <section className="vendor-page">
      <header className="vendor-page-heading">
        <div>
          <span className="eyebrow">هوية المتجر وقنوات التواصل والخصوصية</span>
          <h1>ملف المتجر</h1>
          <p>{STORE_STATUS_LABELS[store.status]}</p>
        </div>
        {['approved', 'selling_enabled', 'on_hold'].includes(store.status) && (
          <Link className="button" to={`/stores/${store.slug}`} target="_blank">
            معاينة المتجر العام
          </Link>
        )}
      </header>

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status" className="vendor-notice">{notice}</p>}
      {store.reviewNote && <p className="vendor-notice">ملاحظة الإدارة: {store.reviewNote}</p>}
      {store.holdReason && <p className="vendor-notice">سبب التعليق: {store.holdReason}</p>}

      <form className="vendor-panel seller-store-form" onSubmit={save}>
        <fieldset disabled={busy || store.status === 'disabled'}>
          <legend>بيانات المتجر الأساسية</legend>
          <div className="vendor-form-grid">
            <label>اسم المتجر<input required minLength={2} maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
            <label>وصف المتجر<textarea aria-label="وصف المتجر" maxLength={2000} rows={4} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
            <CityPicker label="المدينة" value={form.cityId} onChange={(cityId) => setForm({ ...form, cityId })} />
            <label>واتساب<input type="tel" dir="ltr" value={form.whatsapp} onChange={(event) => setForm({ ...form, whatsapp: event.target.value })} /></label>
            <label>الهاتف<input type="tel" dir="ltr" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
            <label>البريد<input type="email" dir="ltr" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
            <label>موقع خارجي آمن HTTPS<input type="url" dir="ltr" value={form.url} onChange={(event) => setForm({ ...form, url: event.target.value })} /></label>
            <label>شعار المتجر{store.logoPath && <img className="vendor-store-logo-preview" src={`/${store.logoPath}`} alt="شعار المتجر الحالي" />}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setLogo(event.target.files?.[0] ?? null)} />{logo && <small>{logo.name}</small>}</label>
            <label>غلاف المتجر{store.coverPath && <img className="vendor-store-cover-preview" src={`/${store.coverPath}`} alt="غلاف المتجر الحالي" />}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setCover(event.target.files?.[0] ?? null)} />{cover && <small>{cover.name}</small>}</label>
          </div>
          <button className="button" type="submit">{busy ? 'جارٍ الحفظ…' : 'حفظ ملف المتجر'}</button>
        </fieldset>
      </form>

      {visData && (
        <div className="vendor-visibility-grid">
          <form className="vendor-panel" onSubmit={saveVisibility}>
            <fieldset disabled={visBusy || store.status === 'disabled'}>
              <legend>البيانات الاختيارية للزوار وضبط الخصوصية</legend>
              <p className="muted small">
                يُفصل هذا القسم عن بيانات التوثيق الخاصة بالتسجيل (السجل التجاري والآيبان والهوية لا تظهر للزوار أبداً).
              </p>
              {visError && <p className="error" role="alert">{visError}</p>}
              {visNotice && <p className="vendor-notice" role="status">{visNotice}</p>}

              <div className="vendor-form-grid">
                <label>
                  المنطقة المعلنة للزوار
                  <input maxLength={120} value={publicRegion} onChange={(e) => setPublicRegion(e.target.value)} placeholder="مثال: منطقة الرياض" />
                </label>
                <label>
                  ساعات العمل
                  <input maxLength={500} value={workingHours} onChange={(e) => setWorkingHours(e.target.value)} placeholder="مثال: السبت - الخميس: 10 ص - 10 م" />
                </label>
                <label>
                  العنوان المعلن للزوار (اختياري)
                  <input maxLength={500} value={publicAddress} onChange={(e) => setPublicAddress(e.target.value)} placeholder="الحي أو المعرض المفتوح للزيارة" />
                </label>
                <label>
                  الموقع الإلكتروني الرسمي
                  <input type="url" dir="ltr" maxLength={500} value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://example.com" />
                </label>
              </div>

              <div className="vendor-social-editor">
                <div className="section-heading">
                  <h3>روابط التواصل الاجتماعي الخاصة بالمتجر</h3>
                  <button
                    type="button"
                    className="button button-outline button-compact"
                    onClick={() =>
                      setStoreSocialLinks((prev) => [
                        ...prev,
                        { platform: 'instagram', url: 'https://', label: '' },
                      ])
                    }
                  >
                    + إضافة رابط
                  </button>
                </div>
                {storeSocialLinks.length === 0 ? (
                  <p className="muted small">لا توجد روابط مضافة حالياً.</p>
                ) : (
                  <div className="vendor-social-list">
                    {storeSocialLinks.map((item, idx) => (
                      <div key={idx} className="vendor-social-row">
                        <select
                          aria-label="المنصة"
                          value={item.platform}
                          onChange={(e) =>
                            setStoreSocialLinks((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, platform: e.target.value as SocialPlatform } : row)),
                            )
                          }
                        >
                          {PLATFORM_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                        <input
                          type="url"
                          dir="ltr"
                          required
                          placeholder="https://..."
                          value={item.url}
                          onChange={(e) =>
                            setStoreSocialLinks((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, url: e.target.value } : row)),
                            )
                          }
                        />
                        <input
                          type="text"
                          placeholder="تسمية مخصصة (اختياري)"
                          value={item.label ?? ''}
                          onChange={(e) =>
                            setStoreSocialLinks((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, label: e.target.value } : row)),
                            )
                          }
                        />
                        <button
                          type="button"
                          className="button button-outline button-compact"
                          onClick={() => setStoreSocialLinks((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          حذف
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="vendor-visibility-toggles">
                <h3>التحكم بظهور البيانات للزوار</h3>
                <div className="visibility-toggles-grid">
                  {visData.fieldsMeta.map((field) => {
                    const policyMode = visData.platformPolicy[field.key] ?? 'vendor_choice';
                    const isLocked = policyMode !== 'vendor_choice';
                    const isChecked = liveEffective[field.key] ?? true;
                    return (
                      <label key={field.key} className={`visibility-toggle-item${isLocked ? ' is-locked' : ''}`}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={isLocked}
                          onChange={(e) =>
                            setVisibilityFlags((prev) => ({ ...prev, [field.key]: e.target.checked }))
                          }
                        />
                        <div>
                          <strong>{field.label}</strong>
                          <small className="muted">
                            {policyMode === 'always_public'
                              ? 'ظاهر دائماً بقرار المنصة'
                              : policyMode === 'hidden'
                                ? 'مخفي بقرار إدارة المنصة'
                                : isChecked
                                  ? 'يظهر للزوار'
                                  : 'مخفي باختيارك'}
                          </small>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <button className="button" type="submit" disabled={visBusy}>
                {visBusy ? 'جارٍ حفظ الخصوصية…' : 'حفظ إعدادات الظهور والخصوصية'}
              </button>
            </fieldset>
          </form>

          <aside className="vendor-panel vendor-preview-card" aria-label="معاينة كما يراها الزائر">
            <span className="eyebrow">معاينة حية للجمهور</span>
            <h2>معاينة كما يراها الزائر</h2>
            <div className="vendor-preview-surface">
              <div className="vendor-preview-head">
                {liveEffective.logoPath && store.logoPath ? (
                  <img src={`/${store.logoPath}`} alt="" className="vendor-preview-logo" />
                ) : (
                  <span className="store-initial" aria-hidden="true">
                    {(liveEffective.name ? form.name : 'م').slice(0, 1)}
                  </span>
                )}
                <div>
                  <strong>{liveEffective.name ? form.name : 'متجر معتمد (الاسم مخفي)'}</strong>
                  {liveEffective.city && typeof visData.previewStore.city === 'object' && visData.previewStore.city !== null && (
                    <small className="muted">{(visData.previewStore.city as { name?: string }).name}</small>
                  )}
                  {liveEffective.ratingSummary && (
                    <StarRatingBadge
                      avg={(visData.previewStore.ratingAvg as number | null) ?? null}
                      count={(visData.previewStore.ratingCount as number) ?? 0}
                    />
                  )}
                </div>
              </div>

              {liveEffective.description && form.description && (
                <p className="vendor-preview-desc">{form.description}</p>
              )}

              <dl className="vendor-preview-facts">
                {liveEffective.publicRegion && publicRegion.trim() && (
                  <div><dt>المنطقة:</dt><dd>{publicRegion.trim()}</dd></div>
                )}
                {liveEffective.publicAddress && publicAddress.trim() && (
                  <div><dt>العنوان المعلن:</dt><dd>{publicAddress.trim()}</dd></div>
                )}
                {liveEffective.workingHours && workingHours.trim() && (
                  <div><dt>ساعات العمل:</dt><dd>{workingHours.trim()}</dd></div>
                )}
                {liveEffective.productCount && typeof visData.previewStore.productCount === 'number' && (
                  <div><dt>المنتجات المنشورة:</dt><dd>{visData.previewStore.productCount}</dd></div>
                )}
              </dl>

              {previewChannels.length > 0 ? (
                <div className="vendor-preview-channels">
                  {previewChannels.map((c) => (
                    <span key={c.label} className="channel-chip">
                      {c.label}: <bdi dir="ltr">{c.value}</bdi>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="muted small">لن تظهر أي قنوات تواصل للزوار بالإعدادات الحالية.</p>
              )}
            </div>
          </aside>
        </div>
      )}

      {store.status === 'registered' && (
        <div className="vendor-panel">
          <h2>طلب اعتماد المتجر</h2>
          <p>احفظ بيانات المتجر أولاً ثم أرسلها للمراجعة.</p>
          <button className="button" disabled={busy || guard.current.dirty} onClick={() => void submit()}>
            إرسال طلب المتجر للمراجعة
          </button>
        </div>
      )}
    </section>
  );
}
