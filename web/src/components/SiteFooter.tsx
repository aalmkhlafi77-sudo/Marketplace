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
interface BrandIdentity { businessName: string; logoPath: string | null; iconPath: string | null; headerBackground: string; headerScrolledBackground: string; headerOpacity: number; headerScrolledOpacity: number; headerForeground: 'light' | 'dark'; headerScrolledForeground: 'light' | 'dark'; headerPosition: 'static' | 'sticky' | 'fixed'; headerZIndex: '10' | '20' | '30' | '50' | '100'; footerBackground: string; footerForeground: 'light' | 'dark' }
const defaultFooter: FooterSettings = { tagline: 'اكتشف منتجات المتاجر وتواصل معها مباشرة.', links: [] };
const defaultIdentity: BrandIdentity = { businessName: 'Marketplace', logoPath: null, iconPath: null, headerBackground: '#ffffff', headerScrolledBackground: '#ffffff', headerOpacity: 100, headerScrolledOpacity: 100, headerForeground: 'dark', headerScrolledForeground: 'dark', headerPosition: 'static', headerZIndex: '30', footerBackground: '#183f33', footerForeground: 'light' };

export default function SiteFooter() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [footer, setFooter] = useState<FooterSettings>(defaultFooter);
  const [identity, setIdentity] = useState<BrandIdentity>(defaultIdentity);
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
    api<{ customization: { footer: FooterSettings; brandIdentity?: BrandIdentity } }>('GET', '/api/storefront/customization')
      .then((result) => { if (active) { setFooter(result.customization.footer); if (result.customization.brandIdentity) setIdentity({ ...defaultIdentity, ...result.customization.brandIdentity }); } })
      .catch(() => { if (active) { setFooter(defaultFooter); setIdentity(defaultIdentity); } });
    return () => { active = false; };
  }, []);

  return (
    <footer className={`site-footer brand-footer-${identity.footerForeground}`} style={{ backgroundColor: identity.footerBackground }}>
      <div className="site-container footer-grid">
        <section className="footer-brand" aria-labelledby="footer-brand-title">
          <Link to="/" className="brand-lockup footer-lockup" id="footer-brand-title">
            {identity.logoPath ? <img className="brand-logo" src={identity.logoPath} alt="" /> : <span className="brand-mark" aria-hidden="true">{identity.businessName.slice(0, 1).toUpperCase()}</span>}
            <span className="brand-name">{identity.businessName}</span>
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
        <span>{identity.businessName}</span>
        <span>© {new Date().getFullYear()}</span>
      </div>
    </footer>
  );
}
