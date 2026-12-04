import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api';

interface PolicyItem {
  id: string;
  slug: string;
  title: string;
  summary: string;
  content: string;
  policyType: string;
  isPublished: boolean;
  isDraft: boolean;
  sortOrder: number;
  publishedAt: string | null;
  updatedAt: string;
}

const POLICY_TYPE_LABELS: Record<string, string> = {
  privacy: 'الخصوصية',
  terms: 'الشروط والأحكام',
  vendor_terms: 'شروط البائعين',
  disclaimer: 'إخلاء المسؤولية',
  policy: 'سياسة عامة',
};

export default function PoliciesPage() {
  const { slug } = useParams<{ slug?: string }>();
  const [policies, setPolicies] = useState<PolicyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api<{ policies: PolicyItem[] }>('GET', '/api/policies')
      .then((res) => {
        if (!active) return;
        setPolicies(res.policies);
      })
      .catch(() => active && setError('تعذر تحميل صفحات السياسات حالياً.'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const currentPolicy = slug
    ? policies.find((p) => p.slug === slug) ?? null
    : policies[0] ?? null;

  return (
    <section className="site-container page-content policies-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <Link to="/">الرئيسية</Link>
        <span aria-hidden="true">/</span>
        <Link to="/policies">السياسات والشروط</Link>
        {currentPolicy && slug && (
          <>
            <span aria-hidden="true">/</span>
            <span>{currentPolicy.title}</span>
          </>
        )}
      </nav>

      <div className="page-heading">
        <div>
          <span className="eyebrow">الوثائق والسياسات</span>
          <h1>سياسات المنصة والشروط القانونية</h1>
          <p className="muted small">الوثائق المعتمدة والمنشورة لتوضيح حقوق المستخدمين والبائعين وآلية العمل.</p>
        </div>
      </div>

      {loading ? (
        <div className="admin-loading" role="status">جارٍ تحميل السياسات…</div>
      ) : error ? (
        <div className="state-panel state-error" role="alert">
          <p>{error}</p>
        </div>
      ) : policies.length === 0 ? (
        <div className="empty-state">
          <strong>لا توجد سياسات منشورة حالياً</strong>
          <p>يمكن لمدير المنصة إضافة ونشر السياسات من لوحة التحكم.</p>
        </div>
      ) : (
        <div className="policies-layout">
          <aside className="policies-sidebar" aria-label="قائمة السياسات">
            {policies.map((p) => {
              const active = currentPolicy?.id === p.id;
              return (
                <Link
                  key={p.id}
                  to={`/policies/${encodeURIComponent(p.slug)}`}
                  className={`policy-nav-link${active ? ' is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  <strong>{p.title}</strong>
                  <small>{POLICY_TYPE_LABELS[p.policyType] ?? 'سياسة'}</small>
                </Link>
              );
            })}
          </aside>

          <article className="policy-document-card">
            {!currentPolicy ? (
              <div className="empty-state compact-empty">
                <strong>السياسة المطلوبة غير متوفرة</strong>
                <p>تأكد من الرابط أو اختر إحدى السياسات المتاحة في القائمة الجانبية.</p>
                <Link className="button button-outline" to="/policies">العودة للسياسات</Link>
              </div>
            ) : (
              <>
                <div className="policy-doc-head">
                  <span className="badge">{POLICY_TYPE_LABELS[currentPolicy.policyType] ?? 'سياسة'}</span>
                  {currentPolicy.isDraft && (
                    <span className="badge warn">مسودة للمراجعة</span>
                  )}
                </div>
                <h2>{currentPolicy.title}</h2>
                {currentPolicy.summary && <p className="policy-doc-summary">{currentPolicy.summary}</p>}
                <div className="policy-doc-body">
                  {currentPolicy.content.split(/\n{2,}/).map((block, index) => (
                    <p key={index} className="policy-doc-paragraph">
                      {block}
                    </p>
                  ))}
                </div>
              </>
            )}
          </article>
        </div>
      )}
    </section>
  );
}
