import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api, RequestError } from '../api';

interface AdminPolicy {
  id: string;
  slug: string;
  title: string;
  summary: string;
  content: string;
  policyType: 'privacy' | 'terms' | 'vendor_terms' | 'disclaimer' | 'policy';
  isPublished: boolean;
  isDraft: boolean;
  sortOrder: number;
}

interface AdminFaq {
  id: string;
  audience: 'buyer' | 'seller' | 'all';
  category: string;
  question: string;
  answer: string;
  sortOrder: number;
  isPublished: boolean;
}

const EMPTY_POLICY: Omit<AdminPolicy, 'id'> = {
  slug: '',
  title: '',
  summary: '',
  content: '',
  policyType: 'policy',
  isPublished: true,
  isDraft: true,
  sortOrder: 0,
};

const EMPTY_FAQ: Omit<AdminFaq, 'id'> = {
  audience: 'buyer',
  category: 'عام',
  question: '',
  answer: '',
  sortOrder: 0,
  isPublished: true,
};

export default function AdminContent() {
  const [tab, setTab] = useState<'policies' | 'faqs'>('policies');
  const [policies, setPolicies] = useState<AdminPolicy[]>([]);
  const [faqs, setFaqs] = useState<AdminFaq[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [editingPolicyId, setEditingPolicyId] = useState<string | null>(null);
  const [policyForm, setPolicyForm] = useState<Omit<AdminPolicy, 'id'>>(EMPTY_POLICY);

  const [editingFaqId, setEditingFaqId] = useState<string | null>(null);
  const [faqForm, setFaqForm] = useState<Omit<AdminFaq, 'id'>>(EMPTY_FAQ);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [polRes, faqRes] = await Promise.all([
        api<{ policies: AdminPolicy[] }>('GET', '/api/admin/policies'),
        api<{ faqs: AdminFaq[] }>('GET', '/api/admin/faqs'),
      ]);
      setPolicies(polRes.policies);
      setFaqs(faqRes.faqs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function savePolicy(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      if (editingPolicyId) {
        await api('PATCH', `/api/admin/policies/${editingPolicyId}`, policyForm);
        setFeedback('تم تحديث السياسة بنجاح.');
      } else {
        await api('POST', '/api/admin/policies', policyForm);
        setFeedback('تم إنشاء السياسة بنجاح.');
      }
      setEditingPolicyId(null);
      setPolicyForm(EMPTY_POLICY);
      await loadAll();
    } catch (err) {
      setError(err instanceof RequestError ? err.message : 'تعذر حفظ السياسة.');
    }
  }

  async function deletePolicy(id: string) {
    await api('DELETE', `/api/admin/policies/${id}`);
    if (editingPolicyId === id) {
      setEditingPolicyId(null);
      setPolicyForm(EMPTY_POLICY);
    }
    setFeedback('تم حذف السياسة.');
    await loadAll();
  }

  async function saveFaq(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      if (editingFaqId) {
        await api('PATCH', `/api/admin/faqs/${editingFaqId}`, faqForm);
        setFeedback('تم تحديث السؤال بنجاح.');
      } else {
        await api('POST', '/api/admin/faqs', faqForm);
        setFeedback('تم إضافة السؤال بنجاح.');
      }
      setEditingFaqId(null);
      setFaqForm(EMPTY_FAQ);
      await loadAll();
    } catch (err) {
      setError(err instanceof RequestError ? err.message : 'تعذر حفظ السؤال.');
    }
  }

  async function deleteFaq(id: string) {
    await api('DELETE', `/api/admin/faqs/${id}`);
    if (editingFaqId === id) {
      setEditingFaqId(null);
      setFaqForm(EMPTY_FAQ);
    }
    setFeedback('تم حذف السؤال.');
    await loadAll();
  }

  return (
    <div className="admin-page">
      <div className="admin-header">
        <div>
          <h1>إدارة المحتوى والسياسات</h1>
          <p className="muted">تحرير ونشر صفحات السياسات والشروط القانونية، وإدارة الأسئلة الشائعة لمركز المساعدة.</p>
        </div>
        <div className="btn-row">
          <button
            type="button"
            className={`button ${tab === 'policies' ? '' : 'button-outline'}`}
            onClick={() => setTab('policies')}
          >
            السياسات القانونية ({policies.length})
          </button>
          <button
            type="button"
            className={`button ${tab === 'faqs' ? '' : 'button-outline'}`}
            onClick={() => setTab('faqs')}
          >
            الأسئلة الشائعة ({faqs.length})
          </button>
        </div>
      </div>

      {feedback && <div className="admin-feedback" role="status">{feedback}</div>}
      {error && <div className="state-panel state-error" role="alert">{error}</div>}

      {loading ? (
        <div className="admin-loading" role="status">جارٍ التحميل…</div>
      ) : tab === 'policies' ? (
        <div className="admin-split-grid">
          <section className="panel">
            <h2>{editingPolicyId ? 'تعديل سياسة' : 'إضافة سياسة جديدة'}</h2>
            <form className="stack-form" onSubmit={savePolicy}>
              <label className="form-field">
                <span>العنوان</span>
                <input required maxLength={200} value={policyForm.title} onChange={(e) => setPolicyForm((p) => ({ ...p, title: e.target.value }))} />
              </label>
              <div className="form-grid-2">
                <label className="form-field">
                  <span>المعرّف (Slug)</span>
                  <input dir="ltr" required pattern="[a-z0-9-]+" maxLength={120} value={policyForm.slug} onChange={(e) => setPolicyForm((p) => ({ ...p, slug: e.target.value.toLowerCase() }))} placeholder="privacy-policy" />
                </label>
                <label className="form-field">
                  <span>النوع</span>
                  <select value={policyForm.policyType} onChange={(e) => setPolicyForm((p) => ({ ...p, policyType: e.target.value as AdminPolicy['policyType'] }))}>
                    <option value="privacy">الخصوصية</option>
                    <option value="terms">الشروط والأحكام</option>
                    <option value="vendor_terms">شروط البائعين</option>
                    <option value="disclaimer">إخلاء المسؤولية</option>
                    <option value="policy">سياسة عامة</option>
                  </select>
                </label>
              </div>
              <label className="form-field">
                <span>ملخص قصير</span>
                <input maxLength={500} value={policyForm.summary} onChange={(e) => setPolicyForm((p) => ({ ...p, summary: e.target.value }))} />
              </label>
              <label className="form-field">
                <span>النص الكامل</span>
                <textarea required rows={8} maxLength={25000} value={policyForm.content} onChange={(e) => setPolicyForm((p) => ({ ...p, content: e.target.value }))} />
              </label>
              <div className="form-grid-2">
                <label className="form-field">
                  <span>الترتيب</span>
                  <input type="number" min={0} max={1000} value={policyForm.sortOrder} onChange={(e) => setPolicyForm((p) => ({ ...p, sortOrder: Number(e.target.value) || 0 }))} />
                </label>
                <div className="checkbox-stack">
                  <label className="checkbox-field">
                    <input type="checkbox" checked={policyForm.isPublished} onChange={(e) => setPolicyForm((p) => ({ ...p, isPublished: e.target.checked }))} />
                    <span>منشورة للزوار</span>
                  </label>
                  <label className="checkbox-field">
                    <input type="checkbox" checked={policyForm.isDraft} onChange={(e) => setPolicyForm((p) => ({ ...p, isDraft: e.target.checked }))} />
                    <span>موسومة كمسودة للمراجعة</span>
                  </label>
                </div>
              </div>
              <div className="btn-row">
                <button type="submit" className="button">{editingPolicyId ? 'حفظ التعديلات' : 'إضافة السياسة'}</button>
                {editingPolicyId && (
                  <button type="button" className="button button-outline" onClick={() => { setEditingPolicyId(null); setPolicyForm(EMPTY_POLICY); }}>إلغاء</button>
                )}
              </div>
            </form>
          </section>

          <section className="panel">
            <h2>السياسات المسجلة</h2>
            <ul className="cms-item-list" role="list">
              {policies.map((pol) => (
                <li key={pol.id} className="cms-item-row">
                  <div>
                    <strong>{pol.title}</strong>
                    <div className="cms-item-badges">
                      <span className="badge" dir="ltr">/{pol.slug}</span>
                      <span className={`badge${pol.isPublished ? ' ok' : ''}`}>{pol.isPublished ? 'منشور' : 'مخفي'}</span>
                      {pol.isDraft && <span className="badge warn">مسودة</span>}
                    </div>
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="button button-outline button-compact"
                      onClick={() => {
                        setEditingPolicyId(pol.id);
                        setPolicyForm({
                          slug: pol.slug,
                          title: pol.title,
                          summary: pol.summary,
                          content: pol.content,
                          policyType: pol.policyType,
                          isPublished: pol.isPublished,
                          isDraft: pol.isDraft,
                          sortOrder: pol.sortOrder,
                        });
                      }}
                    >
                      تعديل
                    </button>
                    <button type="button" className="text-button danger-text" onClick={() => void deletePolicy(pol.id)}>حذف</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : (
        <div className="admin-split-grid">
          <section className="panel">
            <h2>{editingFaqId ? 'تعديل سؤال شائع' : 'إضافة سؤال جديد'}</h2>
            <form className="stack-form" onSubmit={saveFaq}>
              <div className="form-grid-2">
                <label className="form-field">
                  <span>الفئة المستهدفة</span>
                  <select value={faqForm.audience} onChange={(e) => setFaqForm((f) => ({ ...f, audience: e.target.value as AdminFaq['audience'] }))}>
                    <option value="buyer">للمتسوقين</option>
                    <option value="seller">للبائعين</option>
                    <option value="all">للجميع</option>
                  </select>
                </label>
                <label className="form-field">
                  <span>التصنيف</span>
                  <input required maxLength={80} value={faqForm.category} onChange={(e) => setFaqForm((f) => ({ ...f, category: e.target.value }))} />
                </label>
              </div>
              <label className="form-field">
                <span>السؤال</span>
                <input required maxLength={300} value={faqForm.question} onChange={(e) => setFaqForm((f) => ({ ...f, question: e.target.value }))} />
              </label>
              <label className="form-field">
                <span>الإجابة</span>
                <textarea required rows={5} maxLength={5000} value={faqForm.answer} onChange={(e) => setFaqForm((f) => ({ ...f, answer: e.target.value }))} />
              </label>
              <div className="form-grid-2">
                <label className="form-field">
                  <span>الترتيب</span>
                  <input type="number" min={0} max={1000} value={faqForm.sortOrder} onChange={(e) => setFaqForm((f) => ({ ...f, sortOrder: Number(e.target.value) || 0 }))} />
                </label>
                <label className="checkbox-field">
                  <input type="checkbox" checked={faqForm.isPublished} onChange={(e) => setFaqForm((f) => ({ ...f, isPublished: e.target.checked }))} />
                  <span>ظاهر في مركز المساعدة</span>
                </label>
              </div>
              <div className="btn-row">
                <button type="submit" className="button">{editingFaqId ? 'حفظ التعديل' : 'إضافة السؤال'}</button>
                {editingFaqId && (
                  <button type="button" className="button button-outline" onClick={() => { setEditingFaqId(null); setFaqForm(EMPTY_FAQ); }}>إلغاء</button>
                )}
              </div>
            </form>
          </section>

          <section className="panel">
            <h2>الأسئلة المنشورة والمجدولة</h2>
            <ul className="cms-item-list" role="list">
              {faqs.map((faq) => (
                <li key={faq.id} className="cms-item-row">
                  <div>
                    <strong>{faq.question}</strong>
                    <div className="cms-item-badges">
                      <span className="badge">{faq.audience === 'buyer' ? 'متسوقون' : faq.audience === 'seller' ? 'بائعون' : 'الجميع'}</span>
                      <span className="badge">{faq.category}</span>
                      <span className={`badge${faq.isPublished ? ' ok' : ''}`}>{faq.isPublished ? 'منشور' : 'مخفي'}</span>
                    </div>
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="button button-outline button-compact"
                      onClick={() => {
                        setEditingFaqId(faq.id);
                        setFaqForm({
                          audience: faq.audience,
                          category: faq.category,
                          question: faq.question,
                          answer: faq.answer,
                          sortOrder: faq.sortOrder,
                          isPublished: faq.isPublished,
                        });
                      }}
                    >
                      تعديل
                    </button>
                    <button type="button" className="text-button danger-text" onClick={() => void deleteFaq(faq.id)}>حذف</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
