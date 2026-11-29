import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { categoryBrowseHref } from '../lib/navigation';

interface Category {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
}
interface FooterSettings { tagline: string; links: Array<{ label: string; path: string }> }
const defaultFooter: FooterSettings = { tagline: 'اكتشف منتجات المتاجر وتواصل معها مباشرة.', links: [] };

export default function SiteFooter() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [footer, setFooter] = useState<FooterSettings>(defaultFooter);
  useEffect(() => {
    let active = true;
    api<{ categories: Category[] }>('GET', '/api/categories')
      .then((result) => active && setCategories(result.categories.filter((category) => category.parentId === null).slice(0, 5)))
      .catch(() => active && setCategories([]));
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    api<{ customization: { footer: FooterSettings } }>('GET', '/api/storefront/customization')
      .then((result) => active && setFooter(result.customization.footer))
      .catch(() => active && setFooter(defaultFooter));
    return () => { active = false; };
  }, []);

  return (
    <footer className="site-footer">
      <div className="site-container footer-grid">
        <section className="footer-brand" aria-labelledby="footer-brand-title">
          <Link to="/" className="brand-lockup footer-lockup" id="footer-brand-title">
            <span className="brand-mark" aria-hidden="true">M</span>
            <span className="brand-name">Marketplace</span>
          </Link>
          <p>{footer.tagline}</p>
        </section>
        <nav aria-label="روابط السوق">
          <h2>السوق</h2>
          <Link to="/products">كل المنتجات</Link>
          <Link to="/stores">المتاجر</Link>
          <Link to="/register">إنشاء حساب عميل</Link>
          <Link to="/register/vendor">التسجيل كتاجر</Link>
        </nav>
        {footer.links.length > 0 && <nav aria-label="روابط إضافية">{footer.links.map((link, index) => <Link key={`${link.label}:${link.path}:${index}`} to={link.path}>{link.label}</Link>)}</nav>}
        {categories.length > 0 && (
          <nav aria-label="التصنيفات الرئيسية">
            <h2>تصنيفات</h2>
            {categories.map((category) => (
              <Link key={category.id} to={categoryBrowseHref(category.slug)}>
                {category.name}
              </Link>
            ))}
          </nav>
        )}
      </div>
      <div className="site-container footer-bottom">
        <span>Marketplace</span>
        <span>© {new Date().getFullYear()}</span>
      </div>
    </footer>
  );
}
