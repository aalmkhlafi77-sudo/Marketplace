import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';

interface FaqItem {
  id: string;
  audience: 'buyer' | 'seller' | 'all';
  category: string;
  question: string;
  answer: string;
  sortOrder: number;
}

export default function HelpCenterPage() {
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [audience, setAudience] = useState<'all' | 'buyer' | 'seller'>('all');
  const [category, setCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api<{ faqs: FaqItem[] }>('GET', '/api/faqs')
      .then((res) => {
        if (!active) return;
        setFaqs(res.faqs);
        if (res.faqs[0]) setOpenIds(new Set([res.faqs[0].id]));
      })
      .catch(() => active && setError('تعذر تحميل الأسئلة الشائعة حالياً.'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const audienceFiltered = useMemo(
    () => (audience === 'all' ? faqs : faqs.filter((f) => f.audience === audience || f.audience === 'all')),
    [faqs, audience],
  );

  const categories = useMemo(
    () => [...new Set(audienceFiltered.map((f) => f.category))],
    [audienceFiltered],
  );

  const visibleFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return audienceFiltered.filter((f) => {
      if (category !== 'all' && f.category !== category) return false;
      if (!q) return true;
      return (
        f.question.toLowerCase().includes(q) ||
        f.answer.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
      );
    });
  }, [audienceFiltered, category, search]);

  function toggleFaq(id: string) {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <section className="site-container page-content help-center-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <Link to="/">الرئيسية</Link>
        <span aria-hidden="true">/</span>
        <span>مركز المساعدة والأسئلة الشائعة</span>
      </nav>

      <header className="help-hero-box">
        <span className="eyebrow">مركز المساعدة</span>
        <h1>كيف يمكننا مساعدتك؟</h1>
        <p className="muted">إجابات واضحة حول التصفح، التقييمات، المفضلة، فتح المتجر، والاشتراكات.</p>
        <div className="help-search-row">
          <label className="sr-only" htmlFor="help-faq-search">ابحث في الأسئلة الشائعة</label>
          <input
            id="help-faq-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="اكتب كلمة للبحث في الأسئلة والأجوبة…"
          />
        </div>
        <div className="help-audience-tabs" role="tablist" aria-label="تصنيف المستفيد">
          <button
            type="button"
            role="tab"
            aria-selected={audience === 'all'}
            className={`help-tab-btn${audience === 'all' ? ' is-active' : ''}`}
            onClick={() => { setAudience('all'); setCategory('all'); }}
          >
            الجميع
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={audience === 'buyer'}
            className={`help-tab-btn${audience === 'buyer' ? ' is-active' : ''}`}
            onClick={() => { setAudience('buyer'); setCategory('all'); }}
          >
            للمتسوقين والمشترين
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={audience === 'seller'}
            className={`help-tab-btn${audience === 'seller' ? ' is-active' : ''}`}
            onClick={() => { setAudience('seller'); setCategory('all'); }}
          >
            للبائعين والتجار
          </button>
        </div>
      </header>

      {categories.length > 0 && (
        <div className="help-category-chips" role="group" aria-label="فئات الأسئلة">
          <button
            type="button"
            className={`help-cat-chip${category === 'all' ? ' is-active' : ''}`}
            onClick={() => setCategory('all')}
          >
            كل الفئات
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`help-cat-chip${category === cat ? ' is-active' : ''}`}
              onClick={() => setCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="admin-loading" role="status">جارٍ تحميل مركز المساعدة…</div>
      ) : error ? (
        <div className="state-panel state-error" role="alert"><p>{error}</p></div>
      ) : visibleFaqs.length === 0 ? (
        <div className="empty-state compact-empty">
          <strong>لا توجد أسئلة مطابقة لبحثك</strong>
          <p>جرّب كلمة أخرى أو استعرض جميع الفئات.</p>
          <button type="button" className="button button-outline" onClick={() => { setSearch(''); setCategory('all'); setAudience('all'); }}>
            إظهار كل الأسئلة
          </button>
        </div>
      ) : (
        <div className="faq-accordion-list">
          {visibleFaqs.map((faq) => {
            const isOpen = openIds.has(faq.id);
            return (
              <article key={faq.id} className={`faq-item-card${isOpen ? ' is-open' : ''}`}>
                <button
                  type="button"
                  className="faq-question-btn"
                  aria-expanded={isOpen}
                  onClick={() => toggleFaq(faq.id)}
                >
                  <div className="faq-q-meta">
                    <span className="badge">{faq.category}</span>
                    <strong>{faq.question}</strong>
                  </div>
                  <span className="faq-chevron" aria-hidden="true">{isOpen ? '−' : '+'}</span>
                </button>
                {isOpen && (
                  <div className="faq-answer-panel">
                    <p>{faq.answer}</p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <aside className="help-footer-cta">
        <div>
          <strong>تحتاج إلى مساعدة إضافية؟</strong>
          <p className="muted small">يمكنك مراجعة سياسات المنصة أو التواصل مع الدعم عبر صندوق المراسلات.</p>
        </div>
        <div className="btn-row">
          <Link className="button button-outline" to="/policies">السياسات والشروط</Link>
          <Link className="button" to="/messages">صندوق المراسلات</Link>
        </div>
      </aside>
    </section>
  );
}
