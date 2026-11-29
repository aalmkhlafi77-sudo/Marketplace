import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';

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
      .catch((cause: Error) => active && setError(cause.message || 'تعذر تحميل بيانات الإدارة.'));
    return () => { active = false; };
  }, [reload]);

  const stats = [
    { label: 'التصنيفات المسجلة', value: snapshot?.categories, detail: 'من قاعدة بيانات الكتالوج' },
    { label: 'المنتجات المسجلة', value: snapshot?.products, detail: 'مسودات ومنشورات وأرشيف' },
    { label: 'المتاجر المسجلة', value: snapshot?.stores, detail: 'تتضمن حالات المتاجر المختلفة' },
    { label: 'البائعون المسجلون', value: snapshot?.vendors, detail: 'حسابات مرتبطة بمتاجر موجودة' },
    { label: 'المدن المسجلة', value: snapshot?.cities, detail: 'من قائمة المدن الحالية' },
  ];

  return (
    <div className="admin-dashboard">
      <div className="admin-page-intro"><div><span className="eyebrow">مساحة الإدارة</span><h1>نظرة عامة</h1><p>ملخص مباشر لبيانات الكتالوج والمتاجر والمدن من قاعدة البيانات.</p></div></div>
      {error && <div className="error" role="alert"><strong>تعذر قراءة بيانات الإدارة</strong><p>{error}</p><button className="button button-outline" onClick={() => setReload((value) => value + 1)}>إعادة المحاولة</button></div>}
      <div className="admin-stat-grid" aria-label="ملخص من قاعدة البيانات">
        {stats.map((stat) => <article className="admin-stat-card" key={stat.label}><span>{stat.label}</span><strong>{stat.value === undefined ? '—' : stat.value.toLocaleString('ar')}</strong><small>{stat.value === undefined ? 'جارٍ جلب البيانات المصرح بها…' : stat.detail}</small></article>)}
      </div>
      <section className="admin-workspace-card"><div><span className="eyebrow">مساحة العمل</span><h2>إدارة كتالوج السوق</h2><p>تحكم في المنتجات والتصنيفات والعلامات والسمات والوحدات؛ التغييرات محفوظة في PostgreSQL.</p></div><div className="admin-shortcuts"><Link className="button" to="/admin/products">إدارة المنتجات</Link><Link className="button button-outline" to="/admin/vendors">البائعون والمتاجر</Link><Link className="button button-outline" to="/admin/categories">التصنيفات</Link><Link className="button button-outline" to="/products">عرض الكتالوج العام</Link></div></section>
    </div>
  );
}
