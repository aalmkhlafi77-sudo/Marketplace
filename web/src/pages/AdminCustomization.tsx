import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { api } from '../api';
import { fromLocalDateTimeInput, isSectionActive, toLocalDateTimeInput } from '../lib/customization';

interface Section {
  id: string;
  enabled: boolean;
  title: string;
  type: 'hero' | 'promo-banner' | 'category-grid' | 'product-carousel' | 'text';
  body?: string;
  image?: string | null;
  actionLabel?: string;
  actionPath?: string | null;
  categoryIds?: string[];
  categoryId?: string | null;
  limit?: number;
  startsAt?: string | null;
  endsAt?: string | null;
}
interface Document {
  schemaVersion: 1;
  tokens: {
    brand: string; brandDark: string; accent: string; surface: string;
    surfaceSoft: string; ink: string; muted: string; radius: string; spacing: string; contentWidth: string; font: string;
  };
  brandIdentity: { businessName: string; logoPath: string | null; iconPath: string | null; headerBackground: string; headerForeground: 'light' | 'dark'; footerBackground: string; footerForeground: 'light' | 'dark' };
  navigation: { showProducts: boolean; showStores: boolean; showCategories: boolean; megaMenu: boolean; rootLimit: number };
  footer: { tagline: string; links: Array<{ label: string; path: string }> };
  contact: { whatsappTemplate: string };
  sections: Section[];
}
interface HistoryItem { id: string; revision: number; status: string; createdAt: string; publishedAt: string | null }
interface Category { id: string; name: string; slug: string; parentId: string | null }
interface State {
  draft: Document | null; draftRevision: number | null;
  published: Document | null; publishedRevision: number | null;
  history: HistoryItem[];
}

const fallback: Document = {
  schemaVersion: 1,
  tokens: { brand: '#245b48', brandDark: '#183f33', accent: '#c38b55', surface: '#ffffff', surfaceSoft: '#f3f5f1', ink: '#202a25', muted: '#65736b', radius: '16px', spacing: '16px', contentWidth: '1200px', font: 'system' },
  brandIdentity: { businessName: 'Marketplace', logoPath: null, iconPath: null, headerBackground: '#ffffff', headerForeground: 'dark', footerBackground: '#183f33', footerForeground: 'light' },
  navigation: { showProducts: true, showStores: true, showCategories: true, megaMenu: true, rootLimit: 8 },
  footer: { tagline: 'اكتشف منتجات المتاجر وتواصل معها مباشرة.', links: [] },
  contact: { whatsappTemplate: 'مرحباً، أستفسر عن {{productTitle}} في متجر {{storeName}}. {{variant}} {{note}} {{productUrl}}' },
  sections: [],
};
async function uploadMediaFile(file: File): Promise<string> {
  const form = new FormData(); form.append('file', file);
  const response = await fetch('/api/admin/storefront-customization/media', { method: 'POST', credentials: 'same-origin', body: form });
  const result = await response.json() as { imagePath?: string; error?: { message?: string } };
  if (!response.ok || !result.imagePath) throw new Error(result.error?.message || 'upload failed');
  return result.imagePath;
}

const tokenLabels: Array<[keyof Document['tokens'], string]> = [
  ['brand', 'اللون الرئيسي'], ['brandDark', 'اللون الرئيسي الداكن'], ['accent', 'لون الإبراز'],
  ['surface', 'لون الخلفية'], ['surfaceSoft', 'الخلفية الثانوية'], ['ink', 'لون النص'], ['muted', 'لون النص الثانوي'],
];

export default function AdminCustomization() {
  const [state, setState] = useState<State | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [document, setDocument] = useState<Document>(fallback);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [result, catalog] = await Promise.all([
        api<State>('GET', '/api/admin/storefront-customization'),
        api<{ categories: Category[] }>('GET', '/api/categories'),
      ]);
      setState(result);
      setCategories(catalog.categories);
      const current = result.draft ?? result.published ?? fallback;
      setDocument(current);
    } catch {
      setError('تعذر تحميل إعدادات الواجهة. تحقق من اتصالك وصلاحية الحساب ثم أعد المحاولة.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  function updateToken(key: keyof Document['tokens'], value: string) {
    setDocument((current) => ({ ...current, tokens: { ...current.tokens, [key]: value } }));
  }
  function updateSection(id: string, patch: Partial<Section>) {
    setDocument((current) => ({ ...current, sections: current.sections.map((section) => section.id === id ? { ...section, ...patch } : section) }));
  }
  function addSection(type: Section['type']) {
    const id = crypto.randomUUID();
    const common = { id, enabled: true, title: type === 'hero' ? 'عنوان رئيسي' : type === 'promo-banner' ? 'إعلان ترويجي' : type === 'category-grid' ? 'تصفح حسب التصنيف' : type === 'product-carousel' ? 'منتجات مختارة' : 'محتوى نصي' };
    const section: Section = type === 'hero' || type === 'promo-banner'
      ? { ...common, type, body: '', image: null, actionLabel: 'تصفح المنتجات', actionPath: '/products' }
      : type === 'category-grid' ? { ...common, type, categoryIds: [] }
        : type === 'product-carousel' ? { ...common, type, categoryId: null, limit: 8 }
          : { ...common, type, body: '' };
    setDocument((current) => ({ ...current, sections: [...current.sections, section] }));
  }

  function moveSection(index: number, delta: -1 | 1) {
    setDocument((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.sections.length) return current;
      const sections = [...current.sections];
      [sections[index], sections[target]] = [sections[target]!, sections[index]!];
      return { ...current, sections };
    });
  }

  async function uploadImage(id: string, file: File) {
    setBusy(true); setError(''); setNotice('');
    try {
      const imagePath = await uploadMediaFile(file);
      updateSection(id, { image: imagePath });
      setNotice('حُفظت الصورة في مساحة الوسائط الدائمة؛ احفظ المسودة لحفظ رابطها.');
    } catch { setError('تعذر رفع الصورة. اقبل PNG أو JPEG أو WebP بحجم أقصى 5 ميغابايت.'); }
    finally { setBusy(false); }
  }
  async function uploadBrandAsset(key: 'logoPath' | 'iconPath', file: File) {
    setBusy(true); setError(''); setNotice('');
    try {
      const imagePath = await uploadMediaFile(file);
      setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, [key]: imagePath } }));
      setNotice('تم رفع الأصل إلى مساحة الوسائط الدائمة؛ احفظ المسودة لتثبيت التغيير.');
    } catch { setError('تعذر رفع الصورة. اقبل PNG أو JPEG أو WebP بحجم أقصى 5 ميغابايت.'); }
    finally { setBusy(false); }
  }

  async function saveDraft() {
    setBusy(true); setError(''); setNotice('');
    try {
      await api('PUT', '/api/admin/storefront-customization/draft', document);
      setNotice('حُفظت المسودة. التغييرات غير منشورة بعد.');
      await refresh();
    } catch { setError('لم تُحفظ المسودة. راجع ألوانك وأقسامك ثم حاول مجدداً.'); }
    finally { setBusy(false); }
  }
  async function publish() {
    setBusy(true); setError(''); setNotice('');
    try {
      await api('PUT', '/api/admin/storefront-customization/draft', document);
      await api('POST', '/api/admin/storefront-customization/publish');
      setNotice('نُشرت الإعدادات الجديدة وأصبحت ظاهرة للزوار.');
      await refresh();
    } catch { setError('تعذر النشر. لم تتغير الواجهة العامة؛ أعد المحاولة بعد التحقق من المسودة.'); }
    finally { setBusy(false); }
  }
  async function restore(id: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      await api('POST', `/api/admin/storefront-customization/restore/${id}`);
      setNotice('استُعيد الإصدار كمسودة جديدة. راجع المعاينة قبل النشر.');
      await refresh();
    } catch { setError('تعذر استعادة هذا الإصدار.'); }
    finally { setBusy(false); }
  }

  const previewStyle = {
    '--preview-brand': document.tokens.brand, '--preview-brand-dark': document.tokens.brandDark,
    '--preview-accent': document.tokens.accent, '--preview-surface': document.tokens.surface,
    '--preview-surface-soft': document.tokens.surfaceSoft, '--preview-ink': document.tokens.ink,
    '--preview-muted': document.tokens.muted, '--preview-radius': document.tokens.radius,
    '--preview-spacing': document.tokens.spacing, '--preview-content-width': document.tokens.contentWidth,
    '--preview-header-bg': document.brandIdentity.headerBackground, '--preview-header-fg': document.brandIdentity.headerForeground === 'light' ? '#ffffff' : '#202a25',
    '--preview-footer-bg': document.brandIdentity.footerBackground, '--preview-footer-fg': document.brandIdentity.footerForeground === 'light' ? '#ffffff' : '#202a25',
    fontFamily: document.tokens.font === 'noto-sans-arabic' ? '"Noto Sans Arabic", Tahoma, sans-serif' : 'Tahoma, "Segoe UI", Arial, sans-serif',
  } as CSSProperties;

  return (
    <div className="admin-dashboard customization-page">
      <div className="admin-page-intro"><div><span className="eyebrow">مظهر السوق</span><h1>تخصيص الواجهة</h1><p>عدّل ألوان العرض وأقسام الصفحة الرئيسية، ثم راجع المعاينة قبل النشر.</p></div><span className="customization-version">{state?.publishedRevision ? `المنشور ${state.publishedRevision}` : 'الإعداد الافتراضي'}</span></div>
      {error && <div className="error" role="alert"><strong>لم تكتمل العملية</strong><p>{error}</p><button className="button button-outline" onClick={() => void refresh()}>إعادة التحميل</button></div>}
      {notice && <p className="success" role="status">{notice}</p>}
      {loading ? <div className="panel" role="status">جارٍ تحميل إعدادات الواجهة…</div> : (
        <div className="customization-layout">
          <section className="panel customization-controls" aria-labelledby="customization-controls-title">
            <h2 id="customization-controls-title">هوية المتجر</h2>
            <p className="muted">اسم وشعار وأيقونة المتجر، مع ألوان خلفية مستقلة للهيدر والفوتر.</p>
            <label className="form-field"><span>الاسم التجاري</span><input maxLength={100} value={document.brandIdentity.businessName} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, businessName: event.target.value } }))} /></label>
            <div className="customization-brand-assets">
              {([['logoPath', 'الشعار', 'يفضل صورة أفقية شفافة.'], ['iconPath', 'أيقونة المتجر', 'تظهر كأيقونة تبويب المتصفح.']] as const).map(([key, label, hint]) => <div className="customization-brand-asset" key={key}>
                <label className="form-field"><span>{label}</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadBrandAsset(key, file); event.currentTarget.value = ''; }} /></label>
                <small className="muted">{hint} PNG أو JPEG أو WebP، حتى 5 ميغابايت.</small>
                {document.brandIdentity[key] && <div className={`brand-asset-preview ${key === 'iconPath' ? 'is-icon' : ''}`}><img src={document.brandIdentity[key]!} alt={`معاينة ${label}`} /><button type="button" className="text-button" onClick={() => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, [key]: null } }))}>إزالة</button></div>}
              </div>)}
            </div>
            <div className="customization-settings-grid">
              <label className="customization-color-field"><span>خلفية الهيدر</span><span className="color-field-control"><input type="color" value={document.brandIdentity.headerBackground} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, headerBackground: event.target.value } }))} /><code dir="ltr">{document.brandIdentity.headerBackground}</code></span></label>
              <label className="form-field"><span>نص الهيدر</span><select value={document.brandIdentity.headerForeground} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, headerForeground: event.target.value as 'light' | 'dark' } }))}><option value="dark">داكن لخلفية فاتحة</option><option value="light">فاتح لخلفية داكنة</option></select></label>
              <label className="customization-color-field"><span>خلفية الفوتر</span><span className="color-field-control"><input type="color" value={document.brandIdentity.footerBackground} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, footerBackground: event.target.value } }))} /><code dir="ltr">{document.brandIdentity.footerBackground}</code></span></label>
              <label className="form-field"><span>نص الفوتر</span><select value={document.brandIdentity.footerForeground} onChange={(event) => setDocument((current) => ({ ...current, brandIdentity: { ...current.brandIdentity, footerForeground: event.target.value as 'light' | 'dark' } }))}><option value="light">فاتح لخلفية داكنة</option><option value="dark">داكن لخلفية فاتحة</option></select></label>
            </div>
            <h2 className="customization-subheading">ألوان الواجهة</h2>
            <p className="muted">ألوان صريحة ومتحقق منها؛ لا تُغيّر إعدادات الكتالوج أو التشغيل.</p>
            <div className="customization-token-grid">
              {tokenLabels.map(([key, label]) => <label className="customization-color-field" key={key}><span>{label}</span><span className="color-field-control"><input type="color" value={document.tokens[key]} onChange={(event) => updateToken(key, event.target.value)} aria-label={label} /><code dir="ltr">{document.tokens[key]}</code></span></label>)}
            </div>
            <label className="form-field"><span>استدارة البطاقات</span><select value={document.tokens.radius} onChange={(event) => updateToken('radius', event.target.value)}><option value="8px">ناعمة — 8</option><option value="12px">متوسطة — 12</option><option value="16px">واسعة — 16</option><option value="20px">بارزة — 20</option></select></label>
            <label className="form-field"><span>الخط</span><select value={document.tokens.font} onChange={(event) => updateToken('font', event.target.value)}><option value="system">خط النظام</option><option value="noto-sans-arabic">Noto Sans Arabic</option></select></label>
            <label className="form-field"><span>المسافة بين العناصر</span><select value={document.tokens.spacing} onChange={(event) => updateToken('spacing', event.target.value)}>{['12px', '16px', '20px', '24px'].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <label className="form-field"><span>عرض محتوى الصفحة</span><select value={document.tokens.contentWidth} onChange={(event) => updateToken('contentWidth', event.target.value)}>{['1100px', '1200px', '1320px'].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <h2 className="customization-subheading">التنقل الرئيسي</h2>
            <div className="customization-settings-grid">
              {([['showProducts', 'إظهار رابط المنتجات'], ['showStores', 'إظهار رابط المتاجر'], ['showCategories', 'إظهار التصنيفات'], ['megaMenu', 'استخدام القائمة متعددة الأعمدة']] as const).map(([key, label]) => <label className="checkbox-field" key={key}><input type="checkbox" checked={document.navigation[key]} onChange={(event) => setDocument((current) => ({ ...current, navigation: { ...current.navigation, [key]: event.target.checked } }))} /><span>{label}</span></label>)}
            </div>
            <label className="form-field"><span>عدد التصنيفات الرئيسية في القائمة</span><select value={document.navigation.rootLimit} onChange={(event) => setDocument((current) => ({ ...current, navigation: { ...current.navigation, rootLimit: Number(event.target.value) } }))}>{[4, 6, 8, 10, 12].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <h2 className="customization-subheading">تذييل السوق</h2>
            <label className="form-field"><span>وصف السوق</span><textarea maxLength={240} value={document.footer.tagline} onChange={(event) => setDocument((current) => ({ ...current, footer: { ...current.footer, tagline: event.target.value } }))} /></label>
            {document.footer.links.map((link, index) => <div className="customization-footer-link" key={index}><label className="form-field"><span>عنوان الرابط</span><input maxLength={60} value={link.label} onChange={(event) => setDocument((current) => ({ ...current, footer: { ...current.footer, links: current.footer.links.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item) } }))} /></label><label className="form-field"><span>مسار داخلي</span><input dir="ltr" maxLength={300} value={link.path} onChange={(event) => setDocument((current) => ({ ...current, footer: { ...current.footer, links: current.footer.links.map((item, itemIndex) => itemIndex === index ? { ...item, path: event.target.value } : item) } }))} /></label><button type="button" className="text-button" onClick={() => setDocument((current) => ({ ...current, footer: { ...current.footer, links: current.footer.links.filter((_, itemIndex) => itemIndex !== index) } }))}>حذف الرابط</button></div>)}
            <button className="button button-outline" type="button" disabled={document.footer.links.length >= 8} onClick={() => setDocument((current) => ({ ...current, footer: { ...current.footer, links: [...current.footer.links, { label: '', path: '/products' }] } }))}>إضافة رابط داخلي</button>
            <h2 className="customization-subheading">رسالة واتساب للاستفسار</h2>
            <label className="form-field"><span>قالب الرسالة الموحد</span><textarea dir="auto" maxLength={500} value={document.contact.whatsappTemplate} onChange={(event) => setDocument((current) => ({ ...current, contact: { ...current.contact, whatsappTemplate: event.target.value } }))} /></label>
            <p className="muted small">الحقول المسموح بها: {'{{productTitle}}'}, {'{{storeName}}'}, {'{{variant}}'}, {'{{note}}'}, {'{{productUrl}}'}. لا يتم إرسال الرسالة من المنصة؛ يفتح الرابط تطبيق واتساب للمستخدم.</p>
            <h2 className="customization-subheading">أقسام الرئيسية</h2>
            <p className="muted">أضف أقساماً نصية أو بطاقات مهيكلة. لا يسمح بإدخال HTML أو سكربت.</p>
            <div className="customization-section-list">
              {document.sections.length === 0 && <p className="empty-state compact-empty">لا توجد أقسام مخصصة. أضف قسماً لمعاينته قبل النشر.</p>}
              {document.sections.map((section, index) => <article className="customization-section-item" key={section.id}>
                <div className="customization-section-heading"><strong>{index + 1}. {section.type === 'hero' ? 'واجهة رئيسية' : section.type === 'promo-banner' ? 'إعلان ترويجي' : section.type === 'category-grid' ? 'تصنيفات' : section.type === 'product-carousel' ? 'منتجات' : 'نص'}</strong><div className="customization-section-tools"><button className="text-button" type="button" aria-label="تحريك القسم لأعلى" disabled={index === 0} onClick={() => moveSection(index, -1)}>↑</button><button className="text-button" type="button" aria-label="تحريك القسم لأسفل" disabled={index === document.sections.length - 1} onClick={() => moveSection(index, 1)}>↓</button><button className="text-button" type="button" onClick={() => setDocument((current) => ({ ...current, sections: current.sections.filter((item) => item.id !== section.id) }))}>إزالة</button></div></div>
                <label className="form-field"><span>العنوان</span><input value={section.title} maxLength={120} onChange={(event) => updateSection(section.id, { title: event.target.value })} /></label>
                {'body' in section && <label className="form-field"><span>النص</span><textarea value={section.body ?? ''} maxLength={section.type === 'text' ? 1200 : 500} onChange={(event) => updateSection(section.id, { body: event.target.value })} /></label>}
                {(section.type === 'hero' || section.type === 'promo-banner') && <>
                  <label className="form-field"><span>صورة القسم (اختيارية)</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadImage(section.id, file); event.currentTarget.value = ''; }} /></label>
                  {section.image && <p className="muted">الصورة المرفوعة: <code dir="ltr">{section.image}</code></p>}
                  <label className="form-field"><span>نص الزر</span><input value={section.actionLabel ?? ''} maxLength={60} onChange={(event) => updateSection(section.id, { actionLabel: event.target.value })} /></label>
                  <label className="form-field"><span>مسار داخلي للزر</span><input dir="ltr" value={section.actionPath ?? ''} maxLength={300} placeholder="/products" onChange={(event) => updateSection(section.id, { actionPath: event.target.value || null })} /></label>
                  {section.type === 'promo-banner' && <fieldset className="customization-campaign-schedule"><legend>جدولة الحملة (اختيارية)</legend><div className="customization-settings-grid"><label className="form-field"><span>تبدأ في</span><input type="datetime-local" value={toLocalDateTimeInput(section.startsAt)} onChange={(event) => updateSection(section.id, { startsAt: fromLocalDateTimeInput(event.target.value) })} /></label><label className="form-field"><span>تنتهي في</span><input type="datetime-local" value={toLocalDateTimeInput(section.endsAt)} onChange={(event) => updateSection(section.id, { endsAt: fromLocalDateTimeInput(event.target.value) })} /></label></div><small className="muted">تُحفظ التواريخ بتوقيت UTC؛ البداية شاملة والنهاية غير شاملة. اترك الحقل فارغاً بلا حد زمني.</small></fieldset>}
                </>}
                {section.type === 'category-grid' && <fieldset className="customization-category-options"><legend>التصنيفات الظاهرة</legend>{categories.map((category) => <label className="checkbox-field" key={category.id}><input type="checkbox" checked={section.categoryIds?.includes(category.id) ?? false} disabled={!(section.categoryIds?.includes(category.id) ?? false) && (section.categoryIds?.length ?? 0) >= 24} onChange={(event) => { const current = section.categoryIds ?? []; updateSection(section.id, { categoryIds: event.target.checked ? [...current, category.id] : current.filter((id) => id !== category.id) }); }} /><span>{category.name}</span></label>)}</fieldset>}
                {section.type === 'product-carousel' && <><label className="form-field"><span>قصر المنتجات على تصنيف (اختياري)</span><select value={section.categoryId ?? ''} onChange={(event) => updateSection(section.id, { categoryId: event.target.value || null })}><option value="">كل التصنيفات</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label className="form-field"><span>عدد المنتجات</span><select value={section.limit ?? 8} onChange={(event) => updateSection(section.id, { limit: Number(event.target.value) })}>{[4, 8, 12, 16, 24].map((limit) => <option key={limit} value={limit}>{limit}</option>)}</select></label></>}
                <label className="checkbox-field"><input type="checkbox" checked={section.enabled} onChange={(event) => updateSection(section.id, { enabled: event.target.checked })} /><span>إظهار في المعاينة والنشر</span></label>
              </article>)}
            </div>
            <div className="btn-row customization-actions customization-add-actions">{(['hero', 'promo-banner', 'category-grid', 'product-carousel', 'text'] as Section['type'][]).map((type) => <button className="button button-outline" type="button" key={type} onClick={() => addSection(type)} disabled={busy}>{type === 'hero' ? 'واجهة رئيسية' : type === 'promo-banner' ? 'إعلان' : type === 'category-grid' ? 'تصنيفات' : type === 'product-carousel' ? 'كروسيل منتجات' : 'نص'}</button>)}</div>
            <div className="btn-row customization-actions"><button className="button button-outline" type="button" onClick={() => void saveDraft()} disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ كمسودة'}</button><button className="button" type="button" onClick={() => void publish()} disabled={busy}>{busy ? 'جارٍ النشر…' : 'حفظ ونشر'}</button></div>
          </section>

          <aside className="customization-preview-column">
            <section className="panel customization-preview" style={previewStyle} aria-label="معاينة المسودة">
              <div className="preview-toolbar"><span className="eyebrow">معاينة المسودة</span><span className="preview-pill">غير منشورة</span></div>
              <div className="preview-mini-header"><strong>{document.brandIdentity.logoPath && <img src={document.brandIdentity.logoPath} alt="" />}{!document.brandIdentity.logoPath && document.brandIdentity.iconPath && <img className="preview-brand-icon" src={document.brandIdentity.iconPath} alt="" />}{document.brandIdentity.businessName}</strong><span>الرئيسية{document.navigation.showProducts ? '　 المنتجات' : ''}{document.navigation.showStores ? '　 المتاجر' : ''}{document.navigation.showCategories ? '　 التصنيفات' : ''}</span></div>
              {document.sections.filter((section) => section.enabled).map((section) => <article className={`preview-section preview-${section.type}`} key={section.id}>
                {section.image && <img className="preview-section-image" src={section.image} alt="" />}
                {section.type === 'promo-banner' && <span className="preview-campaign-status">{isSectionActive(section) ? 'نشطة الآن' : section.startsAt && Date.parse(section.startsAt) > Date.now() ? 'مجدولة لوقت لاحق' : 'انتهت الحملة'}</span>}
                {section.title && <h3>{section.title}</h3>}{'body' in section && section.body && <p>{section.body}</p>}
                {(section.type === 'hero' || section.type === 'promo-banner') && section.actionLabel && <span className="preview-action">{section.actionLabel}</span>}
                {section.type === 'category-grid' && <div className="preview-live-categories">{categories.filter((category) => section.categoryIds?.includes(category.id)).map((category) => <span key={category.id}>{category.name}</span>)}</div>}
                {section.type === 'product-carousel' && <span className="preview-live-note">يعرض هذا القسم المنتجات المنشورة المطابقة من الكتالوج.</span>}
              </article>)}
              {document.sections.filter((section) => section.enabled).length === 0 && <div className="preview-empty"><span>معاينة الألوان</span><h3>لا توجد أقسام مخصصة</h3><p>ستبقى الصفحة الرئيسية الحالية كما هي حتى تضيف أقساماً وتنشرها.</p></div>}
              <div className="preview-mini-footer"><strong>{document.brandIdentity.businessName}</strong><span>{document.footer.tagline}</span>{document.footer.links.some((link) => link.label.trim()) && <span className="preview-footer-links">{document.footer.links.filter((link) => link.label.trim()).map((link) => link.label).join('　')}</span>}</div>
            </section>
            <section className="panel customization-history"><h2>الإصدارات المنشورة</h2>{!state?.history.length ? <p className="muted">لا توجد إصدارات منشورة بعد.</p> : <ol>{state.history.map((item) => <li key={item.id}><span><strong>الإصدار {item.revision}</strong><small>{item.status === 'published' ? 'منشور حالياً' : 'إصدار سابق'}</small></span><button type="button" className="button button-outline button-compact" disabled={busy} onClick={() => void restore(item.id)}>استعادة كمسودة</button></li>)}</ol>}</section>
          </aside>
        </div>
      )}
    </div>
  );
}
