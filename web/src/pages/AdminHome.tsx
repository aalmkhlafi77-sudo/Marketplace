import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { formatNumber } from '../lib/catalog';

interface AdminSnapshot {
  categories: number;
  products: number;
  stores: number;
  vendors: number;
  cities: number;
}

export default function AdminHome() {
  const [snapshot, setSnapshot] = useState<AdminSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([
      api<{ categories: unknown[] }>('GET', '/api/admin/categories'),
      api<{ products: unknown[]; total: number }>('GET', '/api/admin/products?limit=1'),
      api<{ stores: unknown[] }>('GET', '/api/admin/stores'),
      api<{ vendors: unknown[] }>('GET', '/api/admin/vendors'),
      api<{ cities: unknown[] }>('GET', '/api/admin/cities'),
    ])
      .then(([categories, products, stores, vendors, cities]) => {
        if (active) setSnapshot({ categories: categories.categories.length, products: products.total, stores: stores.stores.length, vendors: vendors.vendors.length, cities: cities.cities.length });
      })
      .catch(() => active && setError('تعذر تحميل ملخص الإدارة. تحقق من الاتصال ثم حاول مرة أخرى.'));
    return () => { active = false; };
  }, [reload]);

  const stats = [
    { label: 'التصنيفات', value: snapshot?.categories, detail: 'تنظّم رحلة التصفح', icon: '⌘' },
    { label: 'المنتجات', value: snapshot?.products, detail: 'مسودات ومنشورات وأرشيف', icon: '◇' },
    { label: 'المتاجر', value: snapshot?.stores, detail: 'حضور التجار في السوق', icon: '▤' },
    { label: 'البائعون', value: snapshot?.vendors, detail: 'حسابات مرتبطة بمتاجر', icon: '♙' },
    { label: 'المدن', value: snapshot?.cities, detail: 'مواقع المتاجر المسجلة', icon: '⌖' },
  ];

  return (
    <div className="admin-dashboard">
      <div className="admin-page-intro"><div><span className="eyebrow">مركز التحكم</span><h1>نظرة عامة على السوق</h1><p>متابعة سريعة لأهم سجلات المتاجر والكتالوج.</p></div><Link className="button" to="/admin/products">إضافة منتج جديد <span aria-hidden="true">＋</span></Link></div>
      {error && <div className="error" role="alert"><strong>تعذر قراءة بيانات الإدارة</strong><p>{error}</p><button className="button button-outline" onClick={() => setReload((value) => value + 1)}>إعادة المحاولة</button></div>}
      <div className="admin-stat-grid" aria-label="ملخص السوق" aria-live="polite">
        {stats.map((stat) => <article className="admin-stat-card" key={stat.label}><span className="admin-stat-icon" aria-hidden="true">{stat.icon}</span><div className="admin-stat-copy"><span>{stat.label}</span><strong>{stat.value === undefined ? '—' : formatNumber(stat.value)}</strong><small>{stat.value === undefined ? 'جارٍ تحميل الملخص…' : stat.detail}</small></div></article>)}
      </div>
      <section className="admin-workspace-card"><div className="admin-workspace-copy"><span className="eyebrow">مساحة العمل</span><h2>كل أدوات السوق في مكان واحد</h2><p>إدارة المنتجات والمتاجر والتصنيفات من مساحة موحّدة وواضحة.</p></div><div className="admin-shortcuts"><Link className="button" to="/admin/products">إدارة المنتجات <span aria-hidden="true">←</span></Link><Link className="button button-outline" to="/admin/vendors">البائعون والمتاجر</Link><Link className="button button-outline" to="/admin/categories">التصنيفات</Link><Link className="button button-outline" to="/admin/customization">تخصيص الواجهة</Link><Link className="button button-outline" to="/products">معاينة السوق</Link></div></section>
    </div>
  );
}
