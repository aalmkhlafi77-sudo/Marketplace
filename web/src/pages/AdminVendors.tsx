import CityPicker from '../components/CityPicker';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { formatNumber } from '../lib/catalog';

type City = { id: string; name: string; slug: string };
type Vendor = {
  id: string; email: string; displayName: string; status: 'active' | 'disabled'; createdAt: string;
  store: { id: string; name: string; slug: string; description: string; status: string; cityId: string | null; cityName: string | null; phone: string; whatsapp: string };
};
type VendorForm = {
  email: string; password: string; displayName: string; storeName: string; storeSlug: string;
  description: string; cityId: string; phone: string; whatsapp: string; status: 'active' | 'disabled';
};
type VisibilityMode = 'always_public' | 'vendor_choice' | 'hidden';
type VisibilityFieldMeta = {
  key: string;
  label: string;
  group: 'identity' | 'location' | 'contact' | 'metrics';
  hint: string;
};

const GROUP_LABELS: Record<VisibilityFieldMeta['group'], string> = {
  identity: 'هوية المتجر',
  location: 'الموقع وساعات العمل',
  contact: 'قنوات التواصل والروابط',
  metrics: 'المؤشرات والتقييمات',
};

const freshForm = (): VendorForm => ({ email: '', password: '', displayName: '', storeName: '', storeSlug: '', description: '', cityId: '', phone: '', whatsapp: '', status: 'active' });
const storeStatusLabel: Record<string, string> = {
  registered: 'مسجل', pending_review: 'بانتظار الاعتماد', approved: 'معتمد', selling_enabled: 'مفعّل', on_hold: 'معلّق', disabled: 'معطّل',
};

export default function AdminVendors() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [vendorQuery, setVendorQuery] = useState('');
  const [cities, setCities] = useState<City[]>([]);
  const [form, setForm] = useState<VendorForm>(freshForm());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  const [visibilityPolicy, setVisibilityPolicy] = useState<Record<string, VisibilityMode>>({});
  const [visibilityMeta, setVisibilityMeta] = useState<VisibilityFieldMeta[]>([]);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyNotice, setPolicyNotice] = useState<string | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      api<{ vendors: Vendor[] }>('GET', '/api/admin/vendors'),
      api<{ cities: City[] }>('GET', '/api/admin/vendors/cities'),
      api<{ policy: Record<string, VisibilityMode>; fieldsMeta: VisibilityFieldMeta[] }>('GET', '/api/admin/vendor-visibility'),
    ]).then(([vendorResult, cityResult, visResult]) => {
      if (!active) return;
      setVendors(vendorResult.vendors);
      setCities(cityResult.cities);
      setVisibilityPolicy(visResult.policy ?? {});
      setVisibilityMeta(visResult.fieldsMeta ?? []);
      setError(null);
    }).catch((cause: Error) => active && setError(cause.message || 'تعذر تحميل البائعين والمتاجر.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [reload]);

  function edit(vendor: Vendor) {
    setEditingId(vendor.id);
    setForm({ email: vendor.email, password: '', displayName: vendor.displayName, storeName: vendor.store.name,
      storeSlug: vendor.store.slug, description: vendor.store.description, cityId: vendor.store.cityId ?? '',
      phone: vendor.store.phone, whatsapp: vendor.store.whatsapp, status: vendor.status });
    setError(null); setNotice(null);
  }
  function reset() { setEditingId(null); setForm(freshForm()); }
  function set<K extends keyof VendorForm>(key: K, value: VendorForm[K]) { setForm((current) => ({ ...current, [key]: value })); }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(null); setNotice(null);
    const { password, cityId, ...data } = form;
    const payload = { ...data, cityId: cityId || null, ...(password ? { password } : {}) };
    try {
      if (editingId) {
        await api('PATCH', `/api/admin/vendors/${editingId}`, payload);
        setNotice('تم حفظ بيانات البائع والمتجر.');
      } else {
        await api('POST', '/api/admin/vendors', payload);
        setNotice('تم إنشاء حساب البائع والمتجر. حالة المتجر: بانتظار الاعتماد. احفظ كلمة المرور الأولية لدى البائع بأمان.');
      }
      reset(); setReload((value) => value + 1);
    } catch (cause) { setError((cause as Error).message || 'تعذر حفظ بيانات البائع.'); }
    finally { setSaving(false); }
  }

  async function transition(vendor: Vendor, action: 'approve' | 'enable' | 'hold' | 'resume') {
    setError(null); setNotice(null);
    const endpoint = action === 'approve' ? `/api/admin/stores/${vendor.store.id}/review`
      : `/api/admin/stores/${vendor.store.id}/${action}`;
    const body = action === 'approve' ? { action: 'approve', note: 'اعتماد من لوحة إدارة المنصة' }
      : action === 'hold' ? { reason: 'تعليق من لوحة إدارة المنصة' } : undefined;
    try {
      await api('POST', endpoint, body);
      setNotice(action === 'approve' ? 'تم اعتماد المتجر. فعّله للسماح بالنشر.' : action === 'enable' ? 'تم تفعيل المتجر.' : action === 'hold' ? 'تم تعليق المتجر.' : 'تمت إعادة تفعيل المتجر.');
      setReload((value) => value + 1);
    } catch (cause) { setError((cause as Error).message || 'تعذر تغيير حالة المتجر.'); }
  }

  async function remove(vendor: Vendor) {
    if (!window.confirm(`حذف حساب ${vendor.displayName} ومتجر ${vendor.store.name}؟ لا يسمح بالحذف عند وجود منتجات مرتبطة.`)) return;
    try {
      await api<void>('DELETE', `/api/admin/vendors/${vendor.id}`);
      if (editingId === vendor.id) reset();
      setNotice('تم حذف الحساب والمتجر لعدم وجود منتجات مرتبطة.'); setReload((value) => value + 1);
    } catch (cause) { setError((cause as Error).message || 'تعذر الحذف؛ قد تكون هناك سجلات مرتبطة.'); }
  }

  async function saveVisibilityPolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingPolicy(true);
    setPolicyError(null);
    setPolicyNotice(null);
    try {
      const res = await api<{ policy: Record<string, VisibilityMode>; fieldsMeta: VisibilityFieldMeta[] }>(
        'PUT',
        '/api/admin/vendor-visibility',
        { policy: visibilityPolicy },
      );
      setVisibilityPolicy(res.policy);
      setPolicyNotice('تم حفظ سياسة ظهور بيانات المتاجر للزوار وتطبيقها على واجهات العرض العامة.');
    } catch (cause) {
      setPolicyError((cause as Error).message || 'تعذر حفظ سياسة الظهور.');
    } finally {
      setSavingPolicy(false);
    }
  }

  const normalizedQuery = vendorQuery.trim().toLocaleLowerCase();
  const visibleVendors = vendors.filter((vendor) => [vendor.displayName, vendor.email, vendor.store.name, vendor.store.slug, vendor.store.cityName ?? ''].some((value) => value.toLocaleLowerCase().includes(normalizedQuery)));

  return <div className="admin-vendors-page">
    <div className="admin-page-intro"><div><span className="eyebrow">إدارة المنصة</span><h1>البائعون والمتاجر</h1><p>إدارة الحسابات والمتاجر الأساسية باستخدام نواة البائعين الحالية، وضبط سياسة ظهور بيانات البائعين للزوار.</p></div></div>
    {error && <p className="error" role="alert">{error}</p>}{notice && <p className="success" role="status">{notice}</p>}
    <div className="admin-vendor-layout">
      <form className="admin-vendor-form" onSubmit={(event) => void save(event)}>
        <div className="section-heading"><h2>{editingId ? 'تعديل بائع ومتجر' : 'إضافة بائع ومتجر'}</h2>{editingId && <button className="button button-outline" type="button" onClick={reset}>جديد</button>}</div>
        <div className="admin-form-grid">
          <label>اسم البائع<input required maxLength={100} value={form.displayName} onChange={(event) => set('displayName', event.target.value)} /></label>
          <label>البريد الإلكتروني للحساب<input required type="email" dir="ltr" maxLength={254} value={form.email} onChange={(event) => set('email', event.target.value)} /></label>
          {!editingId && <label>كلمة مرور أولية (10 أحرف على الأقل)<input required type="password" minLength={10} maxLength={200} autoComplete="new-password" value={form.password} onChange={(event) => set('password', event.target.value)} /><small>تُخزّن مجزأة ولا تعاد في أي استجابة.</small></label>}
          {editingId && <label>حالة حساب البائع<select value={form.status} onChange={(event) => set('status', event.target.value as VendorForm['status'])}><option value="active">نشط</option><option value="disabled">معطّل</option></select></label>}
          <label>اسم المتجر<input required minLength={2} maxLength={120} value={form.storeName} onChange={(event) => set('storeName', event.target.value)} /></label>
          <label>الرابط اللاتيني للمتجر<input required minLength={3} maxLength={60} dir="ltr" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={form.storeSlug} onChange={(event) => set('storeSlug', event.target.value)} placeholder="مثال: al-nour-store" /></label>
          <CityPicker label="المدينة" value={form.cityId} onChange={(value) => set('cityId', value)} />
          <label>الهاتف<input type="tel" dir="ltr" maxLength={200} value={form.phone} onChange={(event) => set('phone', event.target.value)} /></label>
          <label>واتساب<input type="tel" dir="ltr" maxLength={200} value={form.whatsapp} onChange={(event) => set('whatsapp', event.target.value)} /></label>
          <label className="admin-vendor-description">وصف المتجر<textarea rows={3} maxLength={2000} value={form.description} onChange={(event) => set('description', event.target.value)} /></label>
        </div>
        <button className="button" type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ…' : editingId ? 'حفظ التعديلات' : 'إنشاء البائع والمتجر'}</button>
        {!editingId && <p className="muted small">يُنشأ المتجر بحالة «بانتظار الاعتماد». بعد الاعتماد، فعّله من الجدول ليظهر مؤهلاً للاستخدام والنشر في نموذج المنتج.</p>}
      </form>
      <section className="admin-vendor-list"><div className="section-heading"><div><span className="eyebrow">شبكة السوق</span><h2>البائعون والمتاجر</h2></div><span className="admin-count-pill">{loading ? '…' : `${formatNumber(visibleVendors.length)} من ${formatNumber(vendors.length)}`}</span></div>
        <label className="admin-list-filter"><span className="sr-only">ابحث عن بائع أو متجر</span><span aria-hidden="true">⌕</span><input type="search" value={vendorQuery} onChange={(event) => setVendorQuery(event.target.value)} placeholder="ابحث بالاسم أو البريد أو المدينة" /></label>
        {loading ? <div className="admin-list-skeleton" role="status" aria-label="جارٍ تحميل السجلات"><span /><span /><span /></div> : vendors.length === 0 ? <div className="empty-state compact-empty"><strong>لا يوجد بائعون بعد</strong><p>أنشئ حساب بائع ومتجراً ليظهر هنا.</p></div> : visibleVendors.length === 0 ? <div className="empty-state compact-empty"><strong>لا توجد نتائج مطابقة</strong><p>جرّب اسماً أو بريداً إلكترونياً مختلفاً.</p></div> : <div className="admin-vendor-table-wrap"><table className="table admin-vendor-table"><thead><tr><th>البائع</th><th>المتجر</th><th>المدينة والتواصل</th><th>الحالات</th><th>إجراءات</th></tr></thead><tbody>{visibleVendors.map((vendor) => <tr key={vendor.id}>
          <td><strong>{vendor.displayName}</strong><small dir="ltr">{vendor.email}</small>{vendor.status === 'disabled' && <small className="danger-text">حساب معطّل</small>}</td>
          <td><strong>{vendor.store.name}</strong><small dir="ltr">{vendor.store.slug}</small><small>{vendor.store.description || 'دون وصف'}</small></td>
          <td><span>{vendor.store.cityName ?? 'دون مدينة'}</span><small dir="ltr">{vendor.store.phone || '—'} · {vendor.store.whatsapp || '—'}</small></td>
          <td>{storeStatusLabel[vendor.store.status] ?? vendor.store.status}</td>
          <td><div className="admin-vendor-actions">
            {vendor.store.status === 'pending_review' && <button className="button button-outline" type="button" onClick={() => void transition(vendor, 'approve')}>اعتماد</button>}
            {vendor.store.status === 'approved' && <button className="button" type="button" onClick={() => void transition(vendor, 'enable')}>تفعيل</button>}
            {['approved', 'selling_enabled'].includes(vendor.store.status) && <button className="button button-outline" type="button" onClick={() => void transition(vendor, 'hold')}>تعليق</button>}
            {vendor.store.status === 'on_hold' && <button className="button" type="button" onClick={() => void transition(vendor, 'resume')}>إعادة التفعيل</button>}
            {vendor.status === 'disabled' && <button className="button button-outline" type="button" onClick={() => void api('PATCH', `/api/admin/vendors/${vendor.id}`, { status: 'active' }).then(() => { setNotice('أُعيد تفعيل حساب البائع.'); setReload((value) => value + 1); }).catch((cause: Error) => setError(cause.message))}>تنشيط الحساب</button>}
            <button className="button button-outline" type="button" onClick={() => edit(vendor)}>تعديل</button>
            <button className="button button-danger" type="button" onClick={() => void remove(vendor)}>حذف</button>
          </div></td>
        </tr>)}</tbody></table></div>}
      </section>
    </div>

    <section className="panel visibility-matrix-panel" id="admin-vendor-visibility-matrix">
      <div className="section-heading">
        <div>
          <span className="eyebrow">الخصوصية وحوكمة البيانات العامة</span>
          <h2>سياسة ظهور بيانات المتاجر للزوار</h2>
          <p className="muted small">تتحكم هذه المصفوفة في الحقول المتاحة في واجهات المتاجر والمنتجات العامة. بيانات السجل التجاري والضريبي والهوية والآيبان تبقى خاصة بالإدارة دائماً ولا تظهر للزوار مطلقاً.</p>
        </div>
      </div>
      {policyError && <p className="error" role="alert">{policyError}</p>}
      {policyNotice && <p className="success" role="status">{policyNotice}</p>}
      <form onSubmit={(event) => void saveVisibilityPolicy(event)}>
        {(['identity', 'location', 'contact', 'metrics'] as const).map((group) => {
          const items = visibilityMeta.filter((m) => m.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} className="visibility-group-block">
              <h3>{GROUP_LABELS[group]}</h3>
              <div className="visibility-matrix-grid">
                {items.map((item) => (
                  <label key={item.key} className="visibility-matrix-row">
                    <div>
                      <strong>{item.label}</strong>
                      <small className="muted">{item.hint}</small>
                    </div>
                    <select
                      aria-label={`سياسة ظهور ${item.label}`}
                      value={visibilityPolicy[item.key] ?? 'vendor_choice'}
                      onChange={(e) =>
                        setVisibilityPolicy((prev) => ({
                          ...prev,
                          [item.key]: e.target.value as VisibilityMode,
                        }))
                      }
                    >
                      <option value="always_public">ظاهر دائماً (إلزامي)</option>
                      <option value="vendor_choice">حسب اختيار البائع</option>
                      <option value="hidden">مخفي بقرار الإدارة</option>
                    </select>
                  </label>
                ))}
              </div>
            </div>
          );
        })}
        <div className="visibility-matrix-actions">
          <button className="button" type="submit" disabled={savingPolicy || visibilityMeta.length === 0}>
            {savingPolicy ? 'جارٍ حفظ السياسة…' : 'حفظ سياسة الظهور'}
          </button>
        </div>
      </form>
    </section>
  </div>;
}
