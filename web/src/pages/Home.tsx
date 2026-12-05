import { FormEvent, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { api } from '../api';
import ProductCard, { PriceRange, type ProductListItem } from '../components/ProductCard';
import HeroMedia from '../components/HeroMedia';
import CarouselRail from '../components/CarouselRail';
import CinematicCategoryCarousel from '../components/CinematicCategoryCarousel';
import CinematicPromoSlider from '../components/CinematicPromoSlider';
import AnnouncementTicker from '../components/AnnouncementTicker';
import HomeProductGallery, { type HomeCatalogPage } from '../components/HomeProductGallery';
import { CategoryHierarchyStrip } from '../components/CatalogDiscoveryBar';
import { DEFAULT_HOME_PAGE } from '../../../src/modules/customization/home-page';
import UnifiedCatalogFilters from '../components/UnifiedCatalogFilters';
import { categoryBrowseHref, productSearchHref } from '../lib/navigation';
import { isSectionActive } from '../lib/customization';
import { useCustomization, type CustomizationSection } from '../contexts/CustomizationContext';
import { useCatalogCity } from '../contexts/CatalogCity';

interface Profile {
  commerceMode: string;
}

type CustomSection = CustomizationSection;

function sectionLayoutClass(section: CustomSection): string {
  return `custom-home-block custom-home-block-${section.width ?? 'wide'}`;
}

function sectionLayoutStyle(section: CustomSection): CSSProperties {
  return { '--section-custom-width': `${section.customWidth ?? 1200}px` } as CSSProperties;
}

function heroLayoutStyle(section: CustomSection): CSSProperties {
  return {
    ...sectionLayoutStyle(section),
    '--hero-height-desktop': `${section.heightDesktop ?? 680}px`,
    '--hero-height-tablet': `${section.heightTablet ?? 540}px`,
    '--hero-height-mobile': `${section.heightMobile ?? 460}px`,
    '--hero-focus-x': `${section.focalX ?? 50}%`,
    '--hero-focus-y': `${section.focalY ?? 50}%`,
    '--hero-overlay-opacity': (section.overlayOpacity ?? 46) / 100,
    '--hero-text-color': section.textTone === 'dark' ? '#1c241f' : '#ffffff',
    '--hero-title-size': `${section.titleSize ?? 56}px`,
    '--hero-content-align': section.contentAlign ?? 'start',
    '--hero-corner-radius': section.cornerRadius ?? '0px',
    '--hero-gradient-enabled': section.gradient === false ? 0 : 1,
  } as CSSProperties;
}

interface Category {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  icon: string | null;
  imagePath: string | null;
}

interface PartnerStore {
  id: string;
  name?: string;
  slug?: string;
  description?: string;
  status: string;
  city: { name: string; slug: string } | null;
}

function loadHomeData(city: string) {
  const params = new URLSearchParams({ limit: '10', offset: '0' });
  if (city) params.set('city', city);
  return Promise.all([
    api<{ founded: boolean; profile?: Profile }>('GET', '/api/profile'),
    api<{ categories: Category[] }>('GET', '/api/categories'),
    api<HomeCatalogPage>('GET', `/api/products?${params}`),
  ]);
}

export default function Home() {
  const navigate = useNavigate();
  const { city } = useCatalogCity();
  const [founded, setFounded] = useState<boolean | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<ProductListItem[]>([]);
  const [catalog, setCatalog] = useState<{ city: string; page: HomeCatalogPage } | null>(null);
  const initialCatalogPage = catalog?.city === city ? catalog.page : null;
  const [partnerStores, setPartnerStores] = useState<PartnerStore[]>([]);
  const { customization, previewMode } = useCustomization();
  const homePage = customization?.homePage ?? DEFAULT_HOME_PAGE;
  const [carouselProducts, setCarouselProducts] = useState<Record<string, ProductListItem[]>>({});
  const [carouselErrors, setCarouselErrors] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const initialRequest = useRef<{ city: string; reload: number; work: ReturnType<typeof loadHomeData> } | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const [failedCategoryImages, setFailedCategoryImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    if (initialRequest.current?.reload !== reload) setLoading(true);
    if (initialRequest.current?.reload !== reload || initialRequest.current.city !== city) {
      initialRequest.current = { city, reload, work: loadHomeData(city) };
    }
    initialRequest.current.work
      .then(([profileResult, categoryResult, productResult]) => {
        if (!active) return;
        setFounded(profileResult.founded);
        setProfile(profileResult.profile ?? null);
        setCategories(categoryResult.categories);
        setProducts(productResult.items);
        setCatalog({ city, page: productResult });
        setError(null);
      })
      .catch(() => active && setError('تعذر تحميل السوق الآن. تحقق من اتصالك ثم حاول مرة أخرى.'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [city, reload]);

  useEffect(() => {
    if (!homePage.showPartnerStores) return;
    let active = true;
    api<{ stores: PartnerStore[] }>('GET', '/api/stores?limit=12&offset=0')
      .then(result => { if (active) setPartnerStores(result.stores.filter(store => Boolean(store.slug))); })
      .catch(() => { if (active) setPartnerStores([]); });
    return () => { active = false; };
  }, [homePage.showPartnerStores, reload]);

  useEffect(() => {
    let active = true;
    const sections = customization?.sections.filter((section) => section.enabled && section.type === 'product-carousel') ?? [];
    setCarouselProducts({});
    setCarouselErrors({});
    if (!sections.length || !categories.length || !initialCatalogPage) {
      return () => {
        active = false;
      };
    }
    const requests = new Map<string, Promise<{ items: ProductListItem[] }>>();
    void Promise.all(
      sections.map(async (section) => {
        const categorySlug = section.categoryId ? categories.find((category) => category.id === section.categoryId)?.slug : undefined;
        if (section.categoryId && !categorySlug) return { id: section.id, items: [] as ProductListItem[], failed: false };
        const params = new URLSearchParams({ limit: String(section.limit ?? 10), offset: '0' });
        if (categorySlug) params.set('category', categorySlug);
        if (city) params.set('city', city);
        try {
          const key = params.toString();
          const result = !categorySlug && (section.limit ?? 10) === 10 ? initialCatalogPage : await (requests.get(key) ?? (() => { const request = api<{ items: ProductListItem[] }>('GET', `/api/products?${key}`); requests.set(key, request); return request; })());
          return { id: section.id, items: result.items, failed: false };
        } catch {
          return { id: section.id, items: [] as ProductListItem[], failed: true };
        }
      }),
    ).then((results) => {
      if (!active) return;
      setCarouselProducts(Object.fromEntries(results.map((result) => [result.id, result.items])));
      setCarouselErrors(Object.fromEntries(results.map((result) => [result.id, result.failed])));
    });
    return () => {
      active = false;
    };
  }, [customization, categories, city, initialCatalogPage, reload]);

  if (founded === false) return <Navigate to="/setup" replace />;

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(productSearchHref(query));
  }

  function scrollToContent() {
    const target = document.getElementById('home-below-hero');
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const rootCategories = categories.filter((category) => category.parentId === null);
  const customSections = customization?.sections.filter((section) => section.enabled && (previewMode || isSectionActive(section, clock))) ?? [];
  const hasExplicitCategoryConfig = (customization?.sections ?? []).some(
    (s) => s.type === 'category-carousel' || s.type === 'category-grid',
  );
  const heroFeatured = products[0];

  const topTickerId = customSections.find((s) => s.type === 'announcement-ticker' && (s.body ?? '').trim().length > 0)?.id ?? null;
  const leadHero = customSections.find((s) => s.type === 'hero') ?? null;
  const leadCategorySection = customSections.find((s) => s.type === 'category-carousel' || s.type === 'category-grid') ?? null;
  const seenProductCarouselKeys = new Set<string>();
  const remainingSections = customSections.filter((s) => {
    if (s.id === topTickerId || s.id === leadHero?.id || s.id === leadCategorySection?.id) return false;
    if (s.type === 'partner-carousel' && !homePage.showPartnerStores) return false;
    if (s.type === 'product-carousel' && (!s.title?.trim() || s.title.trim() === 'منتجات مختارة')) {
      const key = `${s.categoryId ?? '__all__'}:${s.limit}`;
      if (seenProductCarouselKeys.has(key)) return false;
      seenProductCarouselKeys.add(key);
    }
    return true;
  });
  const defaultFeatured = (section: CustomSection) => section.type === 'product-carousel' && !section.categoryId && (!section.title?.trim() || section.title.trim() === 'منتجات مختارة');
  remainingSections.sort((a, b) => Number(defaultFeatured(b)) - Number(defaultFeatured(a)));
  const hasGeneralProductCarousel = remainingSections.some((s) => s.type === 'product-carousel' && !s.categoryId);
  const headerOverlayActive =
    customization?.brandIdentity.headerAppearance === 'transparent' ||
    customization?.brandIdentity.headerAppearance === 'glass';

  // R12: Float circular category carousel inside lower Hero when lead Hero is active
  const floatCarouselInHero = Boolean(
    leadHero && leadHero.heroMode !== 'split' && (loading || rootCategories.length > 0) &&
    (
      leadCategorySection?.type === 'category-carousel' ||
      (!leadCategorySection && !hasExplicitCategoryConfig && (loading || rootCategories.length > 0))
    ),
  );

  function resolveHeroFloatingCategories() {
    if (leadCategorySection && leadCategorySection.type === 'category-carousel') {
      const configured = categories.filter((category) => leadCategorySection.categoryIds?.includes(category.id));
      const selected = (configured.length ? configured : rootCategories).slice(0, leadCategorySection.limit ?? 12);
      return {
        section: leadCategorySection,
        selected,
      };
    }
    return {
      section: null,
      selected: rootCategories,
    };
  }

  function renderHeroFloatingCategories() {
    if (!floatCarouselInHero) return null;
    const { section, selected } = resolveHeroFloatingCategories();
    const widthClass = section ? `custom-home-block-${section.width ?? 'wide'}` : 'custom-home-block-wide';
    const layoutStyle = section ? sectionLayoutStyle(section) : undefined;
    if (loading) {
      return (
        <div className={`hero-floating-categories ${widthClass}`} style={layoutStyle}>
          <div className="category-skeletons is-hero-overlay" role="status" aria-label="جارٍ تحميل التصنيفات">
            <span /><span /><span /><span /><span />
          </div>
        </div>
      );
    }
    if (!selected.length) return null;
    return (
      <div className={`hero-floating-categories ${widthClass}`} style={layoutStyle}>
        <CinematicCategoryCarousel
          categories={selected}
          label={section?.title || 'تصنيفات مختارة'}
          itemsPerView={Number(section?.itemsPerView ?? 5)}
          gap={Number(section?.gap ?? 20)}
          intervalSeconds={section?.intervalSeconds}
          autoplay={section?.autoplay ?? true}
          circleSize={section?.circleSize}
          variant="hero-overlay"
        />
      </div>
    );
  }

  function renderHeroSection(section: CustomSection, isLead: boolean) {
    const mode = section.heroMode ?? 'split';
    const tone = section.textTone ?? 'light';
    const withFloatingCats = isLead && floatCarouselInHero;
    return (
      <div className={`hero-stage-cluster${isLead ? ' is-lead-hero-cluster' : ''}`} key={section.id}>
        <section
          className={`${sectionLayoutClass(section)} custom-home-section custom-home-hero hero-mode-${mode} hero-tone-${tone}${section.fullScreen ? ' is-fullscreen' : ''}${isLead ? ' is-lead-hero' : ''}${isLead && headerOverlayActive ? ' has-floating-header' : ''}${withFloatingCats ? ' has-hero-floating-categories' : ''}`}
          style={heroLayoutStyle(section)}
        >
          <HeroMedia
            items={section.mediaItems ?? []}
            legacyImage={section.image}
            mode={mode}
            intervalSeconds={section.intervalSeconds}
          />
          <div className="custom-home-copy">
            {section.title && <h1>{section.title}</h1>}
            {section.body && <p>{section.body}</p>}
            {section.actionLabel && section.actionPath && (
              <div className="custom-hero-actions">
                <Link className="button" to={section.actionPath}>
                  {section.actionLabel} <span aria-hidden="true">←</span>
                </Link>
              </div>
            )}
          </div>
          {withFloatingCats && renderHeroFloatingCategories()}
          {isLead && (
            <button
              type="button"
              className="hero-scroll-cue"
              aria-label="التمرير لاستكشاف الأقسام والمنتجات"
              onClick={scrollToContent}
            >
              <span>اكتشف السوق</span>
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
          )}
        </section>
      </div>
    );
  }

  function renderCategoryCard(category: Category) {
    const src = category.imagePath
      ? (category.imagePath.startsWith('/') || category.imagePath.startsWith('http') ? category.imagePath : `/${category.imagePath}`)
      : null;
    return (
      <article className="cinematic-cat-grid-item" key={category.id}>
        <Link className="cinematic-cat-link" to={categoryBrowseHref(category.slug)}>
          <div className="cinematic-cat-circle">
            {src && !failedCategoryImages[category.id] ? (
              <img
                src={src}
                alt=""
                loading="lazy"
                onError={() => setFailedCategoryImages((prev) => (prev[category.id] ? prev : { ...prev, [category.id]: true }))}
              />
            ) : (
              <span className="cinematic-cat-fallback" aria-hidden="true">{category.icon || category.name.slice(0, 1)}</span>
            )}
          </div>
          <span className="cinematic-cat-title">{category.name}</span>
        </Link>
      </article>
    );
  }

  function renderCategorySection(section: CustomSection, isImmediate = false) {
    if (section.type === 'category-grid') {
      const selected = categories.filter((category) => section.categoryIds?.includes(category.id));
      return (
        <section
          id={isImmediate ? 'home-below-hero' : undefined}
          className={`custom-home-block-content custom-home-block-${section.width ?? 'wide'} content-section${isImmediate ? ' home-immediate-categories' : ''}`}
          style={sectionLayoutStyle(section)}
          key={section.id}
        >
          <div className="section-heading">
            <div>
              <span className="eyebrow">استكشف السوق</span>
              <h2>{section.title || 'تصفح حسب التصنيف'}</h2>
            </div>
            <Link to="/products">كل المنتجات <span aria-hidden="true">←</span></Link>
          </div>
          {loading ? (
            <div className="category-skeletons" role="status" aria-label="جارٍ تحميل التصنيفات"><span /><span /><span /><span /></div>
          ) : selected.length ? (
            <div className={`category-circle-grid count-${Math.min(selected.length, 6)}`}>
              {selected.map((category) => renderCategoryCard(category))}
            </div>
          ) : (
            <div className="empty-state compact-empty">
              <strong>لا توجد تصنيفات متاحة في هذا القسم</strong>
              <p>اختر تصنيفات منشورة في إعدادات القسم.</p>
            </div>
          )}
        </section>
      );
    }

    const configured = categories.filter((category) => section.categoryIds?.includes(category.id));
    const selected = (configured.length ? configured : rootCategories).slice(0, section.limit ?? 12);
    return (
      <section
        id={isImmediate ? 'home-below-hero' : undefined}
        className={`custom-home-block-content custom-home-block-${section.width ?? 'wide'} content-section${isImmediate ? ' home-immediate-categories' : ''}`}
        style={sectionLayoutStyle(section)}
        key={section.id}
      >
        <div className="section-heading">
          <div>
            <span className="eyebrow">استكشف السوق</span>
            <h2>{section.title || 'تصنيفات مختارة'}</h2>
          </div>
          <Link to="/products">تصفح الكل <span aria-hidden="true">←</span></Link>
        </div>
        {loading ? (
          <div className="category-skeletons" role="status" aria-label="جارٍ تحميل التصنيفات"><span /><span /><span /><span /></div>
        ) : selected.length ? (
          <CinematicCategoryCarousel
            categories={selected}
            circleSize={section.circleSize}
            label={section.title || 'تصنيفات مختارة'}
            itemsPerView={Number(section.itemsPerView ?? 5)}
            gap={Number(section.gap ?? 20)}
            intervalSeconds={section.intervalSeconds}
            autoplay={section.autoplay ?? true}
          />
        ) : (
          <div className="empty-state compact-empty">
            <strong>اختر التصنيفات لعرضها في الكروسيل</strong>
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="home-page ui-studio-storefront">
      {customSections.length === 0 && (
        <section className={`hero-section is-lead-hero${headerOverlayActive ? ' has-floating-header' : ''}`}>
          <div className="site-container hero-layout">
            <div className="hero-copy">
              <span className="eyebrow"><span className="eyebrow-dot" /> سوق متعدد المتاجر</span>
              <h1>
                منتجات مختارة،
                <br />
                <span>وتواصل مباشر مع صُنّاعها.</span>
              </h1>
              <p>تصفّح تشكيلات المتاجر المحلية، قارن الألوان والمقاسات، وتواصل مباشرة مع المتجر الذي يناسب ذوقك.</p>
              {profile?.commerceMode === 'direct_contact' && (
                <p className="hero-note">استعراض كتالوج وتنسيق مباشر مع المتاجر المعتمدة.</p>
              )}
              <form className="hero-search" role="search" onSubmit={search}>
                <label className="sr-only" htmlFor="home-search">ما الذي تبحث عنه؟</label>
                <span className="hero-search-symbol" aria-hidden="true">⌕</span>
                <input
                  id="home-search"
                  type="search"
                  placeholder="ابحث عن منتج، خامة، أو متجر"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <button className="button" type="submit">ابدأ البحث <span aria-hidden="true">←</span></button>
              </form>
              <div className="hero-quick-links" aria-label="روابط سريعة">
                <span>تصفّح سريع:</span>
                <Link to="/products">كل المنتجات</Link>
                <Link to="/stores">المتاجر</Link>
                {rootCategories.slice(0, 3).map((cat) => (
                  <Link key={cat.id} to={categoryBrowseHref(cat.slug)}>{cat.name}</Link>
                ))}
              </div>
            </div>

            {heroFeatured ? (
              <article className="hero-feature-card" aria-label="منتج مميز من الكتالوج">
                <Link className="hero-feature-visual" to={`/products/${heroFeatured.slug}`} aria-label={`عرض ${heroFeatured.title}`}>
                  {heroFeatured.imagePath ? (
                    <img src={`/${heroFeatured.imagePath}`} alt={heroFeatured.title} />
                  ) : (
                    <span className="hero-feature-placeholder" aria-hidden="true">M</span>
                  )}
                  <span className="hero-feature-chip"><span aria-hidden="true">✦</span> مختارات الكتالوج</span>
                </Link>
                <div className="hero-feature-details">
                  <div className="hero-feature-meta">
                    <span>{heroFeatured.brand?.name ?? 'اختيار المتجر'}</span>
                    {heroFeatured.cityName && <span>{heroFeatured.cityName}</span>}
                  </div>
                  <h2><Link to={`/products/${heroFeatured.slug}`}>{heroFeatured.title}</Link></h2>
                  <div className="hero-feature-bottom">
                    <span className="hero-feature-store">
                      من {heroFeatured.store.slug ? <Link to={`/stores/${heroFeatured.store.slug}`}>{heroFeatured.store.name ?? 'متجر معتمد'}</Link>
                        : heroFeatured.store.name ?? 'متجر معتمد'}
                    </span>
                    <PriceRange item={heroFeatured} />
                  </div>
                </div>
              </article>
            ) : (
              <div className={`hero-showcase${loading ? ' is-loading' : ''}`} aria-hidden="true">
                <span className="showcase-halo halo-large" />
                <span className="showcase-halo halo-small" />
                <div className="showcase-object">
                  <span className="showcase-object-top" />
                  <span className="showcase-object-face" />
                  <span className="showcase-object-label">M</span>
                </div>
                <span className="showcase-caption">Marketplace <i>•</i> اكتشف ما يلهمك</span>
              </div>
            )}
          </div>
          <button
            type="button"
            className="hero-scroll-cue"
            aria-label="التمرير لاستكشاف الأقسام والمنتجات"
            onClick={scrollToContent}
          >
            <span>اكتشف السوق</span>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        </section>
      )}

      {(() => {
        const showBelowHeroCategories = Boolean(
          (!floatCarouselInHero && leadCategorySection) ||
          (!leadHero && !hasExplicitCategoryConfig && (loading || rootCategories.length > 0)),
        );
        return customSections.length > 0 ? (
        <div className="home-content custom-home-content">
          {leadHero && renderHeroSection(leadHero, true)}

          {error && (
            <div className="custom-home-block custom-home-block-wide">
              <div className="state-panel state-error" role="alert">
                <div><strong>تعذر تحميل محتوى السوق</strong><p className="muted">{error}</p></div>
                <button className="button button-outline" onClick={() => setReload((value) => value + 1)}>إعادة المحاولة</button>
              </div>
            </div>
          )}

          {showBelowHeroCategories && (
            leadCategorySection ? (
              renderCategorySection(leadCategorySection, true)
            ) : (
              <section
                id="home-below-hero"
                className="custom-home-block-content custom-home-block-wide content-section home-immediate-categories"
                aria-labelledby="home-fallback-cat-heading"
              >
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">استكشف السوق</span>
                    <h2 id="home-fallback-cat-heading">تصنيفات مختارة</h2>
                  </div>
                  <Link to="/products">تصفح الكل <span aria-hidden="true">←</span></Link>
                </div>
                {loading ? (
                  <div className="category-skeletons" role="status" aria-label="جارٍ تحميل التصنيفات"><span /><span /><span /><span /></div>
                ) : (
                  <CinematicCategoryCarousel
                    categories={rootCategories}
                    label="تصنيفات مختارة"
                    itemsPerView={5}
                    gap={20}
                    autoplay
                  />
                )}
              </section>
            )
          )}

          <div
            id={!showBelowHeroCategories ? 'home-below-hero' : undefined}
            className="custom-home-block-content custom-home-block-wide home-immediate-filters"
          >
            <UnifiedCatalogFilters mode="home" categories={categories} />
          </div>

          {!hasGeneralProductCarousel && products.length > 0 && <section className="custom-home-block-content custom-home-block-wide content-section" aria-labelledby="home-selected-heading"><div className="section-heading"><h2 id="home-selected-heading">منتجات مختارة</h2><Link to="/products">تصفح الكل</Link></div><div className="product-grid">{products.map(product => <ProductCard key={product.slug} item={product} />)}</div></section>}
          {remainingSections.map((section) => {
            if (section.type === 'hero') {
              return renderHeroSection(section, false);
            }

            if (section.type === 'promo-banner') {
              const promoHasMedia = Boolean(section.image);
              const promoSrc = section.image ? (section.image.startsWith('/') ? section.image : `/${section.image}`) : null;
              return (
                <section
                  className={`${sectionLayoutClass(section)} custom-home-section custom-home-promo${promoHasMedia ? ' has-media' : ' no-media'}`}
                  style={sectionLayoutStyle(section)}
                  key={section.id}
                >
                  <div className="custom-home-copy">
                    {previewMode && !isSectionActive(section, clock) && (
                      <span className="preview-campaign-status">
                        {section.startsAt && Date.parse(section.startsAt) > clock ? 'مجدولة لوقت لاحق' : 'انتهت الحملة'}
                      </span>
                    )}
                    <span className="eyebrow">حملة موسمية</span>
                    {section.title && <h2>{section.title}</h2>}
                    {section.body && <p>{section.body}</p>}
                    {section.actionLabel && section.actionPath && (
                      <Link className="button" to={section.actionPath}>
                        {section.actionLabel} <span aria-hidden="true">←</span>
                      </Link>
                    )}
                  </div>
                  {promoSrc && (
                    <div className="custom-promo-media">
                      <img src={promoSrc} alt={section.title || ''} loading="lazy" />
                    </div>
                  )}
                </section>
              );
            }

            if (section.type === 'announcement-ticker') {
              return (
                <AnnouncementTicker
                  key={section.id}
                  text={section.body ?? ''}
                  speedSeconds={section.speedSeconds}
                  pauseOnHover={section.pauseOnHover}
                  sectionClass={sectionLayoutClass(section)}
                  sectionStyle={sectionLayoutStyle(section)}
                />
              );
            }

            if (section.type === 'category-grid' || section.type === 'category-carousel') {
              return renderCategorySection(section, false);
            }

            if (section.type === 'partner-carousel') {
              const items = partnerStores.slice(0, section.limit ?? 12);
              return (
                <section className={`custom-home-block-content custom-home-block-${section.width ?? 'wide'} content-section`} style={sectionLayoutStyle(section)} key={section.id}>
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">متاجر السوق</span>
                      <h2>{section.title || 'شركاؤنا'}</h2>
                    </div>
                    <Link to="/stores">عرض كل المتاجر <span aria-hidden="true">←</span></Link>
                  </div>
                  {items.length ? (
                    <CarouselRail
                      label={section.title || 'متاجر السوق'}
                      itemsPerView={Number(section.itemsPerView ?? 4)}
                      gap={Number(section.gap ?? 16)}
                      intervalSeconds={section.intervalSeconds}
                      autoplay={section.autoplay}
                    >
                      {items.map((store) => (
                        <Link className="store-card custom-carousel-item" key={store.id} to={`/stores/${store.slug}`}>
                          <div className="store-card-head">
                            <span className="store-initial" aria-hidden="true">{(store.name ?? 'متجر معتمد').slice(0, 1)}</span>
                            <div className="store-card-titles">
                              <strong>{store.name ?? 'متجر معتمد'}</strong>
                              {store.city && <small>{store.city.name}</small>}
                            </div>
                          </div>
                          <p>{store.description}</p>
                          <span className="store-card-cta">زيارة المتجر <span aria-hidden="true">←</span></span>
                        </Link>
                      ))}
                    </CarouselRail>
                  ) : (
                    <div className="empty-state compact-empty">ستظهر المتاجر المعتمدة هنا.</div>
                  )}
                </section>
              );
            }

            if (section.type === 'banner-carousel') {
              const slides = (section.slides ?? []).filter((slide) => slide.enabled);
              const isFullWidth = section.width === 'full';
              return (
                <section
                  className={`${isFullWidth ? 'custom-home-block-full' : `custom-home-block-content custom-home-block-${section.width ?? 'wide'}`} content-section`}
                  style={sectionLayoutStyle(section)}
                  key={section.id}
                >
                  {section.title && (
                    <div className={`section-heading${isFullWidth ? ' site-container' : ''}`}>
                      <div>
                        <span className="eyebrow">عروض السوق</span>
                        <h2>{section.title}</h2>
                      </div>
                    </div>
                  )}
                  <CinematicPromoSlider
                    slides={slides}
                    label={section.title || 'عروض مختارة'}
                    itemsPerView={Number(section.itemsPerView ?? 1)}
                    gap={Number(section.gap ?? 16)}
                    intervalSeconds={section.intervalSeconds}
                    autoplay={section.autoplay ?? true}
                  />
                </section>
              );
            }

            if (section.type === 'product-carousel') {
              const items = carouselProducts[section.id];
              return (
                <section className={`custom-home-block-content custom-home-block-${section.width ?? 'wide'} content-section`} style={sectionLayoutStyle(section)} key={section.id}>
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">من الكتالوج</span>
                      <h2>{section.title || 'منتجات مختارة'}</h2>
                    </div>
                    <Link to="/products">عرض الكل <span aria-hidden="true">←</span></Link>
                  </div>
                  {carouselErrors[section.id] ? (
                    <div className="state-panel state-error" role="alert">
                      <p>تعذر تحميل منتجات هذا القسم.</p>
                      <button className="button button-outline" onClick={() => setReload((value) => value + 1)}>إعادة المحاولة</button>
                    </div>
                  ) : !items ? (
                    <div className="product-skeleton-grid" role="status" aria-label="جارٍ تحميل المنتجات"><span /><span /><span /><span /><span /></div>
                  ) : items.length ? (
                    <CarouselRail
                      label={section.title || 'منتجات مختارة'}
                      itemsPerView={Number(section.itemsPerView ?? 5)}
                      gap={Number(section.gap ?? 16)}
                      intervalSeconds={section.intervalSeconds}
                      autoplay={section.autoplay}
                    >
                      {items.map((product) => (
                        <div className="custom-carousel-item" key={product.slug}>
                          <ProductCard item={product} />
                        </div>
                      ))}
                    </CarouselRail>
                  ) : (
                    <div className="empty-state compact-empty">
                      <strong>لا توجد منتجات متاحة في هذا القسم حالياً</strong>
                      <p>ستظهر المنتجات المنشورة المطابقة هنا.</p>
                    </div>
                  )}
                </section>
              );
            }

            return (
              <section className={`${sectionLayoutClass(section)} custom-home-section custom-home-text`} style={sectionLayoutStyle(section)} key={section.id}>
                {section.title && <h2>{section.title}</h2>}
                {section.body && <p>{section.body}</p>}
              </section>
            );
          })}

          {homePage.showCategoryDirectory && categories.some(category => category.parentId !== null) && <div className="custom-home-block-content custom-home-block-wide"><CategoryHierarchyStrip categories={categories} /></div>}
          <HomeProductGallery config={homePage.gallery} city={city} initialPage={initialCatalogPage} initialReady={!loading && Boolean(initialCatalogPage || error)} />
        </div>
      ) : (
        <div className="site-container home-content home-fallback-content">
          {error && (
            <div className="state-panel state-error" role="alert">
              <div><strong>تعذر تحميل محتوى السوق</strong><p className="muted">{error}</p></div>
              <button className="button button-outline" onClick={() => setReload((value) => value + 1)}>إعادة المحاولة</button>
            </div>
          )}

          <section id="home-below-hero" className="content-section home-immediate-categories" aria-labelledby="categories-heading">
            <div className="section-heading">
              <div><span className="eyebrow">ابدأ من هنا</span><h2 id="categories-heading">تصفح حسب التصنيف</h2></div>
              <Link to="/products">كل المنتجات <span aria-hidden="true">←</span></Link>
            </div>
            {loading ? (
              <div className="category-skeletons" aria-label="جارٍ تحميل التصنيفات"><span /><span /><span /><span /></div>
            ) : rootCategories.length ? (
              <CinematicCategoryCarousel
                categories={rootCategories}
                label="تصفح حسب التصنيف"
                itemsPerView={5}
                gap={20}
                autoplay
              />
            ) : !error ? (
              <div className="empty-state compact-empty"><strong>لا توجد تصنيفات منشورة بعد</strong><p>ستظهر التصنيفات هنا عند تجهيزها للمتسوقين.</p></div>
            ) : null}
          </section>

          <UnifiedCatalogFilters mode="home" categories={categories} />

          <section className="content-section" aria-labelledby="featured-heading"><div className="section-heading"><h2 id="featured-heading">منتجات مختارة</h2><Link to="/products">عرض الكل</Link></div><div className="product-grid">{products.map(product => <ProductCard key={product.slug} item={product} />)}</div></section>

          {homePage.showPartnerStores && partnerStores.length > 0 && (
            <section className="store-discovery" aria-labelledby="stores-heading">
              <div>
                <span className="eyebrow">متاجر معتمدة في السوق</span>
                <h2 id="stores-heading">اكتشف المتاجر</h2>
                <p>تعرف على المتجر وموقعه ومنتجاته المنشورة وتواصل معه مباشرة.</p>
              </div>
              <div className="store-links">
                {partnerStores.slice(0, 4).map((store) => (
                  <Link className="store-link-card" key={store.id} to={`/stores/${store.slug}`}>
                    <span className="store-initial" aria-hidden="true">{(store.name ?? 'متجر معتمد').slice(0, 1)}</span>
                    <span><strong>{store.name ?? 'متجر معتمد'}</strong><small>{store.city ? store.city.name : 'عرض المتجر والمنتجات'}</small></span>
                    <span className="chip-arrow" aria-hidden="true">↗</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section className="seller-invite">
            <div>
              <span className="eyebrow">للمتسوقين والتجار</span>
              <h2>ابدأ باستكشاف الكتالوج أو افتح متجرك</h2>
              <p>ابحث عن المنتجات وتواصل مع المتاجر عبر القنوات التي يعلنونها.</p>
            </div>
            <Link className="button button-light" to="/products">تصفح المنتجات</Link>
          </section>
          {homePage.showCategoryDirectory && <CategoryHierarchyStrip categories={categories} />}
          <HomeProductGallery config={homePage.gallery} city={city} initialPage={initialCatalogPage} initialReady={!loading && Boolean(initialCatalogPage || error)} />
        </div>
      ); })()}
    </div>
  );
}
