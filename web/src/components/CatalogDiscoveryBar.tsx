import { useState } from 'react';
import { Link } from 'react-router';
import { categoryBrowseHref } from '../lib/navigation';
import UnifiedCatalogFilters, { type UnifiedFilterCategory } from './UnifiedCatalogFilters';

export type DiscoveryCategory = UnifiedFilterCategory;

export function CategoryHierarchyStrip({
  categories,
  title = 'استكشف الأقسام والفروع',
  eyebrow = 'دليل التصنيفات',
  limit = 4,
}: {
  categories: DiscoveryCategory[];
  title?: string;
  eyebrow?: string;
  limit?: number;
}) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const roots = categories.filter((c) => c.parentId === null).slice(0, limit);
  if (!roots.length) return null;

  return (
    <section className="content-section discovery-hierarchy-section" aria-labelledby="category-hierarchy-heading">
      <div className="section-heading">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2 id="category-hierarchy-heading">{title}</h2>
        </div>
        <Link to="/products">تصفح كل التصنيفات <span aria-hidden="true">←</span></Link>
      </div>
      <div className="category-hierarchy-grid">
        {roots.map((root) => {
          const children = categories.filter((item) => item.parentId === root.id);
          const src = root.imagePath
            ? (root.imagePath.startsWith('/') || root.imagePath.startsWith('http') ? root.imagePath : `/${root.imagePath}`)
            : null;
          return (
            <article className="category-hierarchy-card" key={root.id}>
              <Link className="category-hierarchy-cover" to={categoryBrowseHref(root.slug)} aria-label={root.name}>
                {src && !failedImages[root.id] ? (
                  <img
                    src={src}
                    alt=""
                    loading="lazy"
                    onError={() => setFailedImages((prev) => (prev[root.id] ? prev : { ...prev, [root.id]: true }))}
                  />
                ) : (
                  <span className="category-hierarchy-fallback" aria-hidden="true">{root.icon || '◇'}</span>
                )}
              </Link>
              <div className="category-hierarchy-body">
                <h3>
                  <Link to={categoryBrowseHref(root.slug)}>{root.name}</Link>
                </h3>
                {children.length > 0 ? (
                  <ul className="category-sublinks" aria-label={`التصنيفات الفرعية لـ ${root.name}`}>
                    {children.slice(0, 4).map((child) => (
                      <li key={child.id}>
                        <Link to={categoryBrowseHref(child.slug)}>{child.name}</Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="category-sublink-note">عرض جميع المنتجات المتاحة</p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default function CatalogDiscoveryBar({
  categories = [],
  showCategoryTree = true,
}: {
  categories?: DiscoveryCategory[];
  showCategoryTree?: boolean;
}) {
  const hasSubcategories = categories.some((c) => c.parentId !== null);

  return (
    <div className="catalog-discovery-wrap">
      {showCategoryTree && hasSubcategories && <CategoryHierarchyStrip categories={categories} />}
      <UnifiedCatalogFilters mode="home" categories={categories} />
    </div>
  );
}
