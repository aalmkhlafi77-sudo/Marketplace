import { FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { api } from '../api';
import ProductCard, { PriceRange, type ProductListItem } from '../components/ProductCard';
import { formatNumber } from '../lib/catalog';
import { categoryBrowseHref, productSearchHref } from '../lib/navigation';

interface Profile {
  commerceMode: string;
}

interface Category {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  icon: string | null;
  imagePath: string | null;
}

export default function Home() {
  const navigate = useNavigate();
  const [founded, setFounded] = useState<boolean | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<ProductListItem[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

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
        setCategories(categoryResult.categories.filter((category) => category.parentId === null));
        setProducts(productResult.items);
        setError(null);
      })
      .catch(() => active && setError('تعذر تحميل السوق الآن. تحقق من اتصالك ثم حاول مرة أخرى.'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [reload]);

  if (founded === false) return <Navigate to="/setup" replace />;

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(productSearchHref(query));
  }

  const stores = [...new Map(products.map((item) => [item.store.slug, item.store])).values()];

  return (
    <div className="home-page">
      <section className="hero-section">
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
              {categories[0] && <Link to={categoryBrowseHref(categories[0].slug)}>{categories[0].name}</Link>}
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
      </section>

      <div className="site-container home-content">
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
          ) : categories.length ? (
            <div className={`category-chips count-${Math.min(categories.length, 4)}`}>
              {categories.slice(0, 8).map((category, index) => (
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
      </div>
    </div>
  );
}
