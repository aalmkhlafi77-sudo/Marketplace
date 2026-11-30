import { FormEvent, useEffect, useState, type CSSProperties } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { api } from '../api';
import ProductCard, { PriceRange, type ProductListItem } from '../components/ProductCard';
import HeroMedia from '../components/HeroMedia';
import CarouselRail from '../components/CarouselRail';
import { formatNumber } from '../lib/catalog';
import { categoryBrowseHref, productSearchHref } from '../lib/navigation';
import { isSectionActive } from '../lib/customization';
import { useCustomization, type CustomizationSection } from '../contexts/CustomizationContext';

interface Profile {
  commerceMode: string;
}

type CustomSection = CustomizationSection;
function sectionLayoutClass(section: CustomSection): string { return `custom-home-block custom-home-block-${section.width ?? 'wide'}`; }
function sectionLayoutStyle(section: CustomSection): CSSProperties { return { '--section-custom-width': `${section.customWidth ?? 1200}px` } as CSSProperties; }
function heroLayoutStyle(section: CustomSection): CSSProperties {
  return {
    ...sectionLayoutStyle(section),
    '--hero-height-desktop': `${section.heightDesktop ?? 620}px`,
    '--hero-height-tablet': `${section.heightTablet ?? 480}px`,
    '--hero-height-mobile': `${section.heightMobile ?? 380}px`,
    '--hero-focus-x': `${section.focalX ?? 50}%`,
    '--hero-focus-y': `${section.focalY ?? 50}%`,
    '--hero-overlay-opacity': (section.overlayOpacity ?? 48) / 100,
    '--hero-text-color': section.textTone === 'dark' ? '#202a25' : '#ffffff',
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
interface PartnerStore { id: string; name: string; slug: string; description: string; status: string; city: { name: string; slug: string } | null }

function AnnouncementTicker({ text, speedSeconds = '20', pauseOnHover = true, sectionClass = '', sectionStyle }: { text: string; speedSeconds?: string; pauseOnHover?: boolean; sectionClass?: string; sectionStyle?: CSSProperties }) {
  return <section className={`${sectionClass} custom-announcement-ticker${pauseOnHover ? ' pause-on-hover' : ''}`} style={sectionStyle} aria-label="إعلان متحرك">
    <span className="sr-only">{text}</span>
    <div className="custom-announcement-ticker-track" aria-hidden="true" style={{ animationDuration: `${speedSeconds}s` }}><span>{text}</span><span>{text}</span></div>
  </section>;
}

export default function Home() {
  const navigate = useNavigate();
  const [founded, setFounded] = useState<boolean | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<ProductListItem[]>([]);
  const { customization, previewMode } = useCustomization();
  const [carouselProducts, setCarouselProducts] = useState<Record<string, ProductListItem[]>>({});
  const [carouselErrors, setCarouselErrors] = useState<Record<string, boolean>>({});
  const [partnerStores, setPartnerStores] = useState<PartnerStore[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [clock, setClock] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      api<{ founded: boolean; profile?: Profile }>('GET', '/api/profile'),
      api<{ categories: Category[] }>('GET', '/api/categories'),
      api<{ items: ProductListItem[] }>('GET', '/api/products?limit=8&offset=0'),
    ])
      .then(([profileResult, categoryResult, productResult]) => {
        if (!active) return;
        setFounded(profileResult.founded);
        setProfile(profileResult.profile ?? null);
        setCategories(categoryResult.categories);
        setProducts(productResult.items);
        setError(null);
      })
      .catch(() => active && setError('تعذر تحميل السوق الآن. تحقق من اتصالك ثم حاول مرة أخرى.'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [reload]);

  useEffect(() => {
    let active = true;
    const sections = customization?.sections.filter((section) => section.enabled && section.type === 'product-carousel') ?? [];
    const partnerSections = customization?.sections.filter((section) => section.enabled && section.type === 'partner-carousel') ?? [];
    setCarouselProducts({}); setCarouselErrors({});
    if (partnerSections.length) api<{ stores: PartnerStore[] }>('GET', '/api/stores?limit=24&offset=0').then((result) => active && setPartnerStores(result.stores)).catch(() => active && setPartnerStores([]));
    else setPartnerStores([]);
    if (!sections.length || !categories.length) { return () => { active = false; }; }
    void Promise.all(sections.map(async (section) => {
      const categorySlug = section.categoryId ? categories.find((category) => category.id === section.categoryId)?.slug : undefined;
      if (section.categoryId && !categorySlug) return { id: section.id, items: [] as ProductListItem[], failed: false };
      const params = new URLSearchParams({ limit: String(section.limit ?? 8), offset: '0' });
      if (categorySlug) params.set('category', categorySlug);
      try {
        const result = await api<{ items: ProductListItem[] }>('GET', `/api/products?${params.toString()}`);
        return { id: section.id, items: result.items, failed: false };
      } catch { return { id: section.id, items: [] as ProductListItem[], failed: true }; }
    })).then((results) => {
      if (!active) return;
      setCarouselProducts(Object.fromEntries(results.map((result) => [result.id, result.items])));
      setCarouselErrors(Object.fromEntries(results.map((result) => [result.id, result.failed])));
    });
    return () => { active = false; };
  }, [customization, categories, reload]);

  if (founded === false) return <Navigate to="/setup" replace />;

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(productSearchHref(query));
  }

  const stores = [...new Map(products.map((item) => [item.store.slug, item.store])).values()];
  const rootCategories = categories.filter((category) => category.parentId === null);
  const customSections = customization?.sections.filter((section) => section.enabled && (previewMode || isSectionActive(section, clock))) ?? [];

  return (
    <div className="home-page">
      {customSections.length === 0 && <section className="hero-section">
        <div className="site-container hero-layout">
          <div className="hero-copy">
            <span className="eyebrow"><span className="eyebrow-dot" /> سوق محلي، اختيارات أوسع</span>
            <h1>اختيارات قريبة،<br /><span>وتفاصيل تصنع الفرق.</span></h1>
            <p>تصفّح منتجات المتاجر المحلية، اكتشف العلامات، وتواصل مع المتجر الذي يناسبك.</p>
            {profile?.commerceMode === 'direct_contact' && (
              <p className="hero-note">تواصل مباشر مع المتجر — دون إنشاء طلب شراء داخل المنصة.</p>
            )}
            <form className="hero-search" role="search" onSubmit={search}>
              <label className="sr-only" htmlFor="home-search">ما الذي تبحث عنه؟</label>
              <span className="hero-search-symbol" aria-hidden="true">⌕</span>
              <input
                id="home-search"
                type="search"
                placeholder="ابحث عن منتج أو علامة تجارية"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button className="button" type="submit">ابدأ البحث <span aria-hidden="true">←</span></button>
            </form>
            <div className="hero-quick-links" aria-label="روابط سريعة">
              <span>تصفّح سريع:</span>
              <Link to="/products">كل المنتجات</Link>
              <Link to="/stores">المتاجر</Link>
              {rootCategories[0] && <Link to={categoryBrowseHref(rootCategories[0].slug)}>{rootCategories[0].name}</Link>}
            </div>
          </div>
          {products[0] ? (
            <article className="hero-feature-card" aria-label="منتج من الكتالوج">
              <Link className="hero-feature-visual" to={`/products/${products[0].slug}`} aria-label={`عرض ${products[0].title}`}>
                {products[0].imagePath ? <img src={`/${products[0].imagePath}`} alt={products[0].title} /> : <span className="hero-feature-placeholder" aria-hidden="true">M</span>}
                <span className="hero-feature-chip"><span aria-hidden="true">✦</span> من الكتالوج</span>
                <span className="hero-feature-shape" aria-hidden="true" />
              </Link>
              <div className="hero-feature-details">
                <div className="hero-feature-meta"><span>{products[0].brand?.name ?? 'اختيار المتجر'}</span>{products[0].cityName && <span>{products[0].cityName}</span>}</div>
                <h2><Link to={`/products/${products[0].slug}`}>{products[0].title}</Link></h2>
                <div className="hero-feature-bottom"><span className="hero-feature-store">من <Link to={`/stores/${products[0].store.slug}`}>{products[0].store.name}</Link></span><PriceRange item={products[0]} /></div>
              </div>
            </article>
          ) : (
            <div className={`hero-showcase${loading ? ' is-loading' : ''}`} aria-hidden="true">
              <span className="showcase-halo halo-large" /><span className="showcase-halo halo-small" />
              <div className="showcase-object"><span className="showcase-object-top" /><span className="showcase-object-face" /><span className="showcase-object-label">M</span></div>
              <span className="showcase-caption">Marketplace <i>•</i> اكتشف ما يلهمك</span>
            </div>
          )}
        </div>
      </section>}

      {customSections.length > 0 ? <div className="home-content custom-home-content">
        {error && <div className="state-panel state-error" role="alert"><div><strong>تعذر تحميل محتوى السوق</strong><p className="muted">{error}</p></div><button className="button button-outline" onClick={() => setReload((value) => value + 1)}>إعادة المحاولة</button></div>}
        {customSections.map((section) => {
          if (section.type === 'hero') return <section className={`${sectionLayoutClass(section)} custom-home-section custom-home-hero hero-mode-${section.heroMode ?? 'split'}`} style={heroLayoutStyle(section)} key={section.id}>
            <HeroMedia items={section.mediaItems ?? []} legacyImage={section.image} mode={section.heroMode ?? 'split'} intervalSeconds={section.intervalSeconds} />
            <div className="custom-home-copy">{section.title && <h1>{section.title}</h1>}{section.body && <p>{section.body}</p>}{section.actionLabel && section.actionPath && <Link className="button" to={section.actionPath}>{section.actionLabel}</Link>}</div>
          </section>;
          if (section.type === 'promo-banner') return <section className={`${sectionLayoutClass(section)} custom-home-section custom-home-promo`} style={sectionLayoutStyle(section)} key={section.id}>
            {section.image && <img className="custom-home-image" src={section.image} alt="" />}
            <div className="custom-home-copy">{previewMode && !isSectionActive(section, clock) && <span className="preview-campaign-status">{section.startsAt && Date.parse(section.startsAt) > clock ? 'مجدولة لوقت لاحق' : 'انتهت الحملة'}</span>}{section.title && <h2>{section.title}</h2>}{section.body && <p>{section.body}</p>}{section.actionLabel && section.actionPath && <Link className="button button-outline" to={section.actionPath}>{section.actionLabel}</Link>}</div>
          </section>;
          if (section.type === 'announcement-ticker') return <AnnouncementTicker key={section.id} text={section.body ?? ''} speedSeconds={section.speedSeconds} pauseOnHover={section.pauseOnHover} sectionClass={sectionLayoutClass(section)} sectionStyle={sectionLayoutStyle(section)} />;
          if (section.type === 'category-grid') {
            const selected = categories.filter((category) => section.categoryIds?.includes(category.id));
            return <section className={`custom-home-block-content custom-home-block-${section.width ?? 'wide'} content-section`} style={sectionLayoutStyle(section)} key={section.id}><div className="section-heading"><div><span className="eyebrow">استكشف السوق</span><h2>{section.title || 'تصفح حسب التصنيف'}</h2></div></div>
              {loading ? <div className="category-skeletons" role="status" aria-label="جارٍ تحميل التصنيفات"><span /><span /><span /><span /></div> : selected.length ? <div className={`category-chips count-${Math.min(selected.length, 4)}`}>{selected.map((category, index) => <Link className={`category-chip chip-tone-${index % 4}`} key={category.id} to={categoryBrowseHref(category.slug)}>{category.imagePath ? <img className="category-chip-image" src={`/${category.imagePath}`} alt="" loading="lazy" /> : <span className="category-chip-icon" aria-hidden="true">{category.icon || '◇'}</span>}<span className="category-chip-name">{category.name}</span><span className="chip-arrow" aria-hidden="true">↗</span></Link>)}</div> : <div className="empty-state compact-empty"><strong>لا توجد تصنيفات متاحة في هذا القسم</strong><p>اختر تصنيفات منشورة في إعدادات القسم.</p></div>}
            </section>;
          }
          if (section.type === 'category-carousel') {
            const selected = categories.filter((category) => section.categoryIds?.includes(category.id)).slice(0, section.limit ?? 12);
            return <section className={`custom-home-block-content custom-home-block-${section.width ?? 'wide'} content-section`} style={sectionLayoutStyle(section)} key={section.id}><div className="section-heading"><div><span className="eyebrow">استكشف السوق</span><h2>{section.title || 'تصنيفات مختارة'}</h2></div></div><CarouselRail label={section.title || 'تصنيفات مختارة'} itemsPerView={Number(section.itemsPerView ?? 4)} gap={Number(section.gap ?? 16)} intervalSeconds={section.intervalSeconds} autoplay={section.autoplay}>{selected.map((category, index) => <Link className={`category-chip chip-tone-${index % 4} custom-carousel-item`} key={category.id} to={categoryBrowseHref(category.slug)}>{category.imagePath ? <img className="category-chip-image" src={`/${category.imagePath}`} alt="" loading="lazy" /> : <span className="category-chip-icon" aria-hidden="true">{category.icon || '◇'}</span>}<span className="category-chip-name">{category.name}</span></Link>)}</CarouselRail></section>;
          }
          if (section.type === 'partner-carousel') {
            const items = partnerStores.slice(0, section.limit ?? 12);
            return <section className={`custom-home-block-content custom-home-block-${section.width ?? 'wide'} content-section`} style={sectionLayoutStyle(section)} key={section.id}><div className="section-heading"><div><span className="eyebrow">متاجر السوق</span><h2>{section.title || 'شركاؤنا'}</h2></div><Link to="/stores">عرض الكل</Link></div>{items.length ? <CarouselRail label={section.title || 'متاجر السوق'} itemsPerView={Number(section.itemsPerView ?? 4)} gap={Number(section.gap ?? 16)} intervalSeconds={section.intervalSeconds} autoplay={section.autoplay}>{items.map((store) => <Link className="store-card custom-carousel-item" key={store.id} to={`/stores/${store.slug}`}><strong>{store.name}</strong><p>{store.description}</p>{store.city && <small>{store.city.name}</small>}</Link>)}</CarouselRail> : <div className="empty-state compact-empty">ستظهر المتاجر المعتمدة هنا.</div>}</section>;
          }
          if (section.type === 'banner-carousel') {
            const slides = (section.slides ?? []).filter((slide) => slide.enabled);
            return <section className={`custom-home-block-content custom-home-block-${section.width ?? 'wide'} content-section`} style={sectionLayoutStyle(section)} key={section.id}><div className="section-heading"><div><span className="eyebrow">عروض السوق</span><h2>{section.title || 'عروض مختارة'}</h2></div></div><CarouselRail label={section.title || 'عروض مختارة'} itemsPerView={Number(section.itemsPerView ?? 1)} gap={Number(section.gap ?? 16)} intervalSeconds={section.intervalSeconds} autoplay={section.autoplay}>{slides.map((slide) => <article className="custom-home-section custom-home-promo custom-carousel-item" key={slide.id}>{slide.image && <img className="custom-home-image" src={slide.image} alt="" loading="lazy" />}<div className="custom-home-copy">{slide.title && <h3>{slide.title}</h3>}{slide.body && <p>{slide.body}</p>}{slide.actionLabel && slide.actionPath && <Link className="button button-outline" to={slide.actionPath}>{slide.actionLabel}</Link>}</div></article>)}</CarouselRail></section>;
          }
          if (section.type === 'product-carousel') {
            const items = carouselProducts[section.id];
            return <section className={`custom-home-block-content custom-home-block-${section.width ?? 'wide'} content-section`} style={sectionLayoutStyle(section)} key={section.id}><div className="section-heading"><div><span className="eyebrow">من الكتالوج</span><h2>{section.title || 'منتجات مختارة'}</h2></div><Link to="/products">عرض الكل <span aria-hidden="true">←</span></Link></div>
              {carouselErrors[section.id] ? <div className="state-panel state-error" role="alert"><p>تعذر تحميل منتجات هذا القسم.</p><button className="button button-outline" onClick={() => setReload((value) => value + 1)}>إعادة المحاولة</button></div> : !items ? <div className="product-skeleton-grid" role="status" aria-label="جارٍ تحميل المنتجات"><span /><span /><span /><span /></div> : items.length ? <CarouselRail label={section.title || 'منتجات مختارة'} itemsPerView={Number(section.itemsPerView ?? 4)} gap={Number(section.gap ?? 16)} intervalSeconds={section.intervalSeconds} autoplay={section.autoplay}>{items.map((product) => <div className="custom-carousel-item" key={product.slug}><ProductCard item={product} /></div>)}</CarouselRail> : <div className="empty-state compact-empty"><strong>لا توجد منتجات متاحة في هذا القسم حالياً</strong><p>ستظهر المنتجات المنشورة المطابقة هنا.</p></div>}
            </section>;
          }
          return <section className={`${sectionLayoutClass(section)} custom-home-section custom-home-text`} style={sectionLayoutStyle(section)} key={section.id}>{section.title && <h2>{section.title}</h2>}{section.body && <p>{section.body}</p>}</section>;
        })}
      </div> : <div className="site-container home-content">
        {error && (
          <div className="state-panel state-error" role="alert">
            <div><strong>تعذر تحميل محتوى السوق</strong><p className="muted">{error}</p></div>
            <button className="button button-outline" onClick={() => setReload((value) => value + 1)}>إعادة المحاولة</button>
          </div>
        )}

        <section className="content-section" aria-labelledby="categories-heading">
          <div className="section-heading">
            <div><span className="eyebrow">ابدأ من هنا</span><h2 id="categories-heading">تصفح حسب التصنيف</h2></div>
            <Link to="/products">كل المنتجات <span aria-hidden="true">←</span></Link>
          </div>
          {loading ? (
            <div className="category-skeletons" aria-label="جارٍ تحميل التصنيفات"><span /><span /><span /><span /></div>
          ) : rootCategories.length ? (
            <div className={`category-chips count-${Math.min(rootCategories.length, 4)}`}>
              {rootCategories.slice(0, 8).map((category, index) => (
                <Link className={`category-chip chip-tone-${index % 4}`} key={category.id} to={categoryBrowseHref(category.slug)}>
                  <span className="chip-index">{formatNumber(index + 1, { minimumIntegerDigits: 2, useGrouping: false })}</span>
                  {category.imagePath ? <img className="category-chip-image" src={`/${category.imagePath}`} alt="" loading="lazy" /> : <span className="category-chip-icon" aria-hidden="true">{category.icon || '◇'}</span>}
                  <span className="category-chip-name">{category.name}</span>
                  <span className="chip-arrow" aria-hidden="true">↗</span>
                </Link>
              ))}
            </div>
          ) : !error ? (
            <div className="empty-state compact-empty"><strong>لا توجد تصنيفات منشورة بعد</strong><p>ستظهر التصنيفات هنا عند تجهيزها للمتسوقين.</p></div>
          ) : null}
        </section>

        <section className="content-section" aria-labelledby="latest-heading">
          <div className="section-heading">
            <div><span className="eyebrow">من الكتالوج</span><h2 id="latest-heading">أحدث المنتجات</h2></div>
            <Link to="/products">عرض الكل <span aria-hidden="true">←</span></Link>
          </div>
          {loading ? (
            <div className="product-skeleton-grid" aria-label="جارٍ تحميل المنتجات"><span /><span /><span /><span /></div>
          ) : products.length ? (
            <div className="product-grid">
              {products.map((product) => <ProductCard key={product.slug} item={product} />)}
            </div>
          ) : !error ? (
            <div className="empty-state">
              <span className="empty-mark" aria-hidden="true">M</span>
              <strong>الكتالوج بانتظار أول منتج</strong>
              <p>ستظهر المنتجات هنا عند نشر أول منتج في السوق.</p>
              <Link className="button button-outline" to="/products">تصفح الكتالوج</Link>
            </div>
          ) : null}
        </section>

        {stores.length > 0 && (
          <section className="store-discovery" aria-labelledby="stores-heading">
            <div>
              <span className="eyebrow">متاجر ظهرت في الكتالوج</span>
              <h2 id="stores-heading">اكتشف المتاجر</h2>
              <p>تعرف على المتجر وموقعه ومنتجاته المنشورة.</p>
            </div>
            <div className="store-links">
              {stores.slice(0, 4).map((store) => (
                <Link className="store-link-card" key={store.slug} to={`/stores/${store.slug}`}>
                  <span className="store-initial" aria-hidden="true">{store.name.slice(0, 1)}</span>
                  <span><strong>{store.name}</strong><small>عرض المتجر والمنتجات</small></span>
                  <span className="chip-arrow" aria-hidden="true">↗</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="seller-invite">
          <div><span className="eyebrow">للمتسوقين</span><h2>ابدأ باستكشاف الكتالوج</h2><p>ابحث عن المنتجات وتواصل مع المتاجر عبر القنوات التي يعلنونها.</p></div>
          <Link className="button button-light" to="/products">تصفح المنتجات</Link>
        </section>
      </div>}
    </div>
  );
}
