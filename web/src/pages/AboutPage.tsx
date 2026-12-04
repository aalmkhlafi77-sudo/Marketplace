import { Link } from 'react-router';
import SocialLinksBar from '../components/SocialLinksBar';
import {
  DEFAULT_ABOUT_PAGE_CONFIG,
  useCustomization,
  type AboutSectionKey,
} from '../contexts/CustomizationContext';
import { formatNumber } from '../lib/catalog';

export default function AboutPage() {
  const { customization } = useCustomization();
  const cfg = customization?.aboutPage ?? DEFAULT_ABOUT_PAGE_CONFIG;
  const hidden = new Set(cfg.hiddenSections ?? []);
  const order: AboutSectionKey[] = cfg.sectionOrder?.length
    ? cfg.sectionOrder
    : DEFAULT_ABOUT_PAGE_CONFIG.sectionOrder;

  const renderSection = (key: AboutSectionKey) => {
    if (hidden.has(key)) return null;
    switch (key) {
      case 'hero':
        return (
          <header
            key="hero"
            className="about-hero-card"
            style={
              cfg.coverImage
                ? {
                    backgroundImage: `linear-gradient(120deg, rgba(16, 51, 40, 0.88), rgba(16, 51, 40, 0.72)), url('${cfg.coverImage}')`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    color: '#fff',
                  }
                : undefined
            }
          >
            <span className="eyebrow">تعريف بالمنصة</span>
            <h1>{cfg.title}</h1>
            <p className="about-hero-subtitle">{cfg.subtitle}</p>
          </header>
        );
      case 'intro':
        if (!cfg.introTitle && !cfg.introBody) return null;
        return (
          <section key="intro" className="about-block-card">
            {cfg.introTitle && <h2>{cfg.introTitle}</h2>}
            {cfg.introBody && <p className="about-prose">{cfg.introBody}</p>}
          </section>
        );
      case 'vision_mission':
        return (
          <section key="vision_mission" className="about-two-col">
            <article className="about-block-card">
              <span className="eyebrow">الرؤية</span>
              <h2>{cfg.visionTitle}</h2>
              <p>{cfg.visionBody}</p>
            </article>
            <article className="about-block-card">
              <span className="eyebrow">الرسالة</span>
              <h2>{cfg.missionTitle}</h2>
              <p>{cfg.missionBody}</p>
            </article>
          </section>
        );
      case 'goals':
        if (!cfg.goals.length) return null;
        return (
          <section key="goals" className="about-block-card">
            <span className="eyebrow">الأهداف</span>
            <h2>أهدافنا الأساسية</h2>
            <ul className="about-goals-list">
              {cfg.goals.map((goal, idx) => (
                <li key={idx}>
                  <span className="about-step-num" aria-hidden="true">{formatNumber(idx + 1)}</span>
                  <span>{goal}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      case 'value':
        return (
          <section key="value" className="about-two-col">
            <article className="about-block-card">
              <span className="eyebrow">قيمة المتسوق</span>
              <h2>{cfg.buyerValueTitle}</h2>
              <p>{cfg.buyerValueBody}</p>
            </article>
            <article className="about-block-card">
              <span className="eyebrow">قيمة التاجر</span>
              <h2>{cfg.vendorValueTitle}</h2>
              <p>{cfg.vendorValueBody}</p>
            </article>
          </section>
        );
      case 'how_it_works':
        if (!cfg.howItWorksSteps.length) return null;
        return (
          <section key="how_it_works" className="about-block-card">
            <span className="eyebrow">آلية العمل</span>
            <h2>كيف يعمل السوق؟</h2>
            <div className="about-steps-grid">
              {cfg.howItWorksSteps.map((step, idx) => (
                <article key={idx} className="about-step-item">
                  <span className="about-step-num">{formatNumber(idx + 1)}</span>
                  <h3>{step.title}</h3>
                  <p className="muted small">{step.body}</p>
                </article>
              ))}
            </div>
          </section>
        );
      case 'social':
        if (!cfg.showContactLinks) return null;
        return (
          <section key="social" className="about-block-card about-social-card">
            <div>
              <span className="eyebrow">تواصل معنا</span>
              <h2>الحسابات الرسمية للمنصة</h2>
              <p className="muted small">تابع آخر المستجدات أو تواصل معنا عبر القنوات الرسمية المعتمدة.</p>
            </div>
            <SocialLinksBar placement="about" />
          </section>
        );
      case 'cta':
        return (
          <section key="cta" className="about-cta-band">
            <div>
              <h2>جاهز للبدء في السوق؟</h2>
              <p className="muted small">تصفح تشكيلة المنتجات المحلية أو افتح صفحة متجرك المستقلة الآن.</p>
            </div>
            <div className="btn-row">
              {cfg.primaryCtaLabel && cfg.primaryCtaPath && (
                <Link className="button" to={cfg.primaryCtaPath}>{cfg.primaryCtaLabel}</Link>
              )}
              {cfg.secondaryCtaLabel && cfg.secondaryCtaPath && (
                <Link className="button button-outline" to={cfg.secondaryCtaPath}>{cfg.secondaryCtaLabel}</Link>
              )}
            </div>
          </section>
        );
    }
  };

  return (
    <section className="site-container page-content about-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <Link to="/">الرئيسية</Link>
        <span aria-hidden="true">/</span>
        <span>من نحن</span>
      </nav>
      <div className="about-sections-stack">
        {order.map((key) => renderSection(key))}
      </div>
    </section>
  );
}
