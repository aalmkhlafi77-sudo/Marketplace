import { FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { api } from '../api';
import ProductCard, { type ProductListItem } from '../components/ProductCard';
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
      .catch((cause: Error) => active && setError(cause.message || 'تعذر تحميل بيانات السوق.'))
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
            <span className="eyebrow"><span className="eyebrow-dot" /> سوق متعدد المتاجر</span>
            <h1>اكتشف منتجات<br /><span>تستحق الاقتناء.</span></h1>
            <p>تصفح كتالوج المتاجر، قارن التفاصيل، واختر ما يناسبك.</p>
            {profile?.commerceMode === 'direct_contact' && (
              <p className="hero-note">التواصل بشأن المنتج يكون مباشرة مع المتجر، دون إنشاء طلب شراء داخل المنصة.</p>
            )}
            <form className="hero-search" role="search" onSubmit={search}>
              <label className="sr-only" htmlFor="home-search">ما الذي تبحث عنه؟</label>
              <input
                id="home-search"
                type="search"
                placeholder="ما الذي تبحث عنه؟"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button className="button" type="submit">ابحث في المنتجات</button>
            </form>
            <Link className="hero-text-link" to="/products">استكشف كل المنتجات <span aria-hidden="true">←</span></Link>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="hero-art-orbit orbit-one" />
            <div className="hero-art-orbit orbit-two" />
            <div className="hero-art-card art-card-back"><span className="art-line" /><span className="art-line short" /><span className="art-tag" /></div>
            <div className="hero-art-card art-card-front"><span className="art-sun" /><span className="art-ridge ridge-one" /><span className="art-ridge ridge-two" /><span className="art-caption" /></div>
          </div>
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
                  <span className="chip-index">{String(index + 1).padStart(2, '0')}</span>
                  {category.imagePath ? <img className="category-chip-image" src={`/${category.imagePath}`} alt="" loading="lazy" /> : <span className="category-chip-icon" aria-hidden="true">{category.icon || '◇'}</span>}
                  <span className="category-chip-name">{category.name}</span>
                  <span className="chip-arrow" aria-hidden="true">↗</span>
                </Link>
              ))}
            </div>
          ) : !error ? (
            <div className="empty-state compact-empty"><strong>لا توجد تصنيفات منشورة بعد</strong><p>ستظهر التصنيفات هنا عند إضافتها إلى الكتالوج.</p></div>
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
              <p>ستظهر المنتجات المنشورة هنا بعد إضافتها إلى قاعدة بيانات السوق.</p>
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
