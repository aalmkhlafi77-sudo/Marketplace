import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';

interface AdminSnapshot {
  categories: number;
  stores: number;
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
      api<{ stores: unknown[] }>('GET', '/api/admin/stores'),
      api<{ cities: unknown[] }>('GET', '/api/admin/cities'),
    ])
      .then(([categories, stores, cities]) => {
        if (active) setSnapshot({ categories: categories.categories.length, stores: stores.stores.length, cities: cities.cities.length });
      })
      .catch((cause: Error) => active && setError(cause.message || 'تعذر تحميل بيانات الإدارة.'));
    return () => { active = false; };
  }, [reload]);

  const stats = [
    { label: 'التصنيفات المسجلة', value: snapshot?.categories, detail: 'من قاعدة بيانات الكتالوج' },
    { label: 'المتاجر المسجلة', value: snapshot?.stores, detail: 'تتضمن حالات المتاجر المختلفة' },
    { label: 'المدن المسجلة', value: snapshot?.cities, detail: 'من قائمة المدن الحالية' },
  ];

  return (
    <div className="admin-dashboard">
      <div className="admin-page-intro"><div><span className="eyebrow">مساحة الإدارة</span><h1>نظرة عامة</h1><p>ملخص مباشر للبيانات المتاحة حالياً. أدوات إدارة الكتالوج ستظهر بعد تفعيلها.</p></div></div>
      {error && <div className="error" role="alert"><strong>تعذر قراءة بيانات الإدارة</strong><p>{error}</p><button className="button button-outline" onClick={() => setReload((value) => value + 1)}>إعادة المحاولة</button></div>}
      <div className="admin-stat-grid" aria-label="ملخص من قاعدة البيانات">
        {stats.map((stat) => <article className="admin-stat-card" key={stat.label}><span>{stat.label}</span><strong>{stat.value === undefined ? '—' : stat.value.toLocaleString('ar')}</strong><small>{stat.value === undefined ? 'جارٍ جلب البيانات المصرح بها…' : stat.detail}</small></article>)}
      </div>
      <section className="admin-workspace-card"><div><span className="eyebrow">الخطوة التالية</span><h2>إدارة الكتالوج قيد التجهيز</h2><p>لا توجد هنا أزرار وهمية. ستُفعّل أدوات المنتجات والتصنيفات عند اكتمال واجهات M02.</p></div><div className="admin-shortcuts"><Link className="button button-outline" to="/products">عرض الكتالوج العام</Link><Link className="button button-outline" to="/stores">عرض المتاجر العامة</Link></div></section>
    </div>
  );
}
