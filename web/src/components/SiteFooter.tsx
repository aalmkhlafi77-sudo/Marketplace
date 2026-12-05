import { ContactLink } from './ContactDialog';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { useCustomization } from '../contexts/CustomizationContext';
import { categoryBrowseHref } from '../lib/navigation';
import SocialLinksBar from './SocialLinksBar';

interface Category {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
}
interface FooterSettings { tagline: string; links: Array<{ label: string; path: string }> }
interface BrandIdentity {
  businessName: string;
  logoPath: string | null;
  iconPath: string | null;
  headerBackground: string;
  headerScrolledBackground: string;
  headerOpacity: number;
  headerScrolledOpacity: number;
  headerForeground: 'light' | 'dark';
  headerScrolledForeground: 'light' | 'dark';
  headerPosition: 'static' | 'sticky' | 'fixed';
  headerAppearance: 'solid' | 'transparent' | 'glass';
  headerBlur: number;
  logoHeight: number;
  headerZIndex: '10' | '20' | '30' | '50' | '100';
  footerBackground: string;
  footerForeground: 'light' | 'dark';
}
const defaultFooter: FooterSettings = { tagline: 'اكتشف منتجات المتاجر وتواصل معها مباشرة.', links: [] };
const defaultIdentity: BrandIdentity = {
  businessName: 'Marketplace',
  logoPath: null,
  iconPath: null,
  headerBackground: '#ffffff',
  headerScrolledBackground: '#ffffff',
  headerOpacity: 100,
  headerScrolledOpacity: 100,
  headerForeground: 'dark',
  headerScrolledForeground: 'dark',
  headerPosition: 'static',
  headerAppearance: 'solid',
  headerBlur: 12,
  logoHeight: 48,
  headerZIndex: '30',
  footerBackground: '#183f33',
  footerForeground: 'light',
};

export default function SiteFooter() {
  const [categories, setCategories] = useState<Category[]>([]);
  const { customization } = useCustomization();
  const footer = customization?.footer ?? defaultFooter;
  const identity = customization?.brandIdentity ?? defaultIdentity;

  useEffect(() => {
    let active = true;
    api<{ categories: Category[] }>('GET', '/api/categories')
      .then((result) => active && setCategories(result.categories.filter((category) => category.parentId === null).slice(0, 6)))
      .catch(() => active && setCategories([]));
    return () => {
      active = false;
    };
  }, []);

  return (
    <footer className={`site-footer ui-studio-storefront brand-footer-${identity.footerForeground}`} style={{ backgroundColor: identity.footerBackground }}>
      <div className="site-container footer-grid">
        <section className="footer-brand" aria-labelledby="footer-brand-title">
          <Link to="/" className="brand-lockup footer-lockup" id="footer-brand-title">
            {identity.logoPath ? (
              <img className="brand-logo" src={identity.logoPath} alt="" />
            ) : (
              <span className="brand-mark" aria-hidden="true">
                <svg viewBox="0 0 24 24" focusable="false">
                  <path d="M4 18V7.5L12 13l8-5.5V18" />
                </svg>
              </span>
            )}
            <span className="brand-name">{identity.businessName}</span>
          </Link>
          <p>{footer.tagline}</p>
          <SocialLinksBar placement="footer" />
        </section>

        <nav aria-label="روابط السوق">
          <h2>السوق</h2>
          <ContactLink />
          <Link to="/products">كل المنتجات</Link>
          <Link to="/stores">المتاجر</Link>
          <Link to="/plans">باقات البائعين</Link>
          <Link to="/favorites">المفضلة</Link>
          <Link to="/about">من نحن</Link>
          <Link to="/help">مركز المساعدة والأسئلة</Link>
          <Link to="/policies">السياسات والشروط</Link>
          <Link to="/register">إنشاء حساب عميل</Link>
          <Link to="/register/vendor">التسجيل كتاجر</Link>
        </nav>

        {footer.links.length > 0 && (
          <nav aria-label="روابط إضافية">
            <h2>روابط مختارة</h2>
            {footer.links.map((link, index) => (
              <Link key={`${link.label}:${link.path}:${index}`} to={link.path}>{link.label}</Link>
            ))}
          </nav>
        )}

        {categories.length > 0 && (
          <nav aria-label="التصنيفات الرئيسية">
            <h2>التصنيفات</h2>
            {categories.map((category) => (
              <Link key={category.id} to={categoryBrowseHref(category.slug)}>
                {category.name}
              </Link>
            ))}
          </nav>
        )}
      </div>

      <div className="site-container footer-bottom">
        <span>{identity.businessName} · سوق متعدد المتاجر</span>
        <a
          className="footer-designer-credit"
          href="https://almkhlafi.carpetbazar.org/"
          target="_blank"
          rel="noopener noreferrer"
        >
          تصميم وتطوير — عبدالله المخلافي © 2026
        </a>
      </div>
    </footer>
  );
}
