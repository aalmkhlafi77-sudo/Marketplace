import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api';
import CityPicker from '../components/CityPicker';
import { formatMinor, formatNumber } from '../lib/catalog';
import { SUBSCRIPTION_STATUS_LABELS } from '../lib/subscriptions';
import {
  AVAILABILITY_LABELS,
  PRODUCT_STATUS_LABELS,
  type EditorOptions,
  type VendorProduct,
} from '../lib/vendor-product-model';

export default function SellerProducts({ onSaved }: { onSaved: () => void }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [rows, setRows] = useState<VendorProduct[]>([]),
    [total, setTotal] = useState(0);
  const [options, setOptions] = useState<EditorOptions | null>(null);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0);
  const inFlight = useRef(false);
  const query = params.toString();
  const limit = Math.max(1, Number(params.get('limit') ?? 25)),
    offset = Math.max(0, Number(params.get('offset') ?? 0));
  const returnTo = `/seller/products${query ? `?${query}` : ''}`;
  const editorLink = (id?: string) =>
    `/seller/products/${id ? `${id}/edit` : 'new'}?returnTo=${encodeURIComponent(returnTo)}`;

  function filter(key: string, value: string) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete('offset');
        return next;
      },
      { replace: true },
    );
  }

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    Promise.all([
      api<{ products: VendorProduct[]; total: number }>('GET', `/api/vendor/products?${query}`),
      api<EditorOptions>('GET', '/api/vendor/product-editor-options'),
    ])
      .then(([result, metadata]) => {
        if (alive) {
          setRows(result.products);
          setTotal(result.total);
          setOptions(metadata);
        }
      })
      .catch((cause) => {
        if (alive) setError(cause instanceof Error ? cause.message : 'تعذر تحميل المنتجات.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [query, reload]);

  async function action(
    product: VendorProduct,
    kind: 'archive' | 'reactivate' | 'publish' | 'duplicate' | 'delete',
  ) {
    if (inFlight.current) return;
    if (
      kind === 'delete' &&
      !window.confirm(`حذف «${product.title}» وصوره نهائياً إذا لم يرتبط بسجل طلبات؟`)
    ) {
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api<{ product?: VendorProduct; mediaCleanupPending?: boolean }>(
        kind === 'delete' ? 'DELETE' : 'POST',
        `/api/vendor/products/${product.id}${kind === 'delete' ? '' : `/${kind}`}`,
      );
      if (kind === 'duplicate' && result.product) {
        navigate(editorLink(result.product.id));
        return;
      }
      setNotice(
        kind === 'delete'
          ? result.mediaCleanupPending
            ? 'حُذف المنتج، لكن بعض ملفاته تحتاج معالجة تنظيف. راجع الإدارة.'
            : `حُذف «${product.title}» بأمان.`
          : kind === 'publish'
            ? `أُرسل «${product.title}» للمراجعة الإدارية.`
            : kind === 'archive'
              ? `أُرشف «${product.title}».`
              : `أُعيد «${product.title}» إلى المسودات.`,
      );
      setReload((value) => value + 1);
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تنفيذ إجراء المنتج.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const currency = options?.currency ?? 'SAR';
  const sub = options?.subscription;
  const canCreate = sub ? sub.canCreateProducts : true;
  const canMutate = sub ? sub.canMutateCatalog : true;
  const isOverLimit = Boolean(sub?.isOverLimitBlocked);

  const name = (items: Array<{ id: string; name: string }> | undefined, id: string | null) =>
    items?.find((item) => item.id === id)?.name ?? '—';
  const range = (values: number[]) => {
    if (!values.length) return '—';
    const min = Math.min(...values),
      max = Math.max(...values);
    return min === max
      ? formatMinor(min, currency)
      : `${formatMinor(min, currency)} – ${formatMinor(max, currency)}`;
  };

  return (
    <section className="vendor-page seller-products-area">
      <header className="vendor-page-heading">
        <div>
          <span className="eyebrow">كتالوج متجرك</span>
          <h1>إدارة المنتجات</h1>
          <p>ابحث ونظّم المنتجات، ثم افتح محررها المستقل لحفظ تفاصيلها.</p>
        </div>
        <div className="vendor-button-row">
          {canCreate && options?.storeStatus !== 'disabled' ? (
            <Link className="button" to={editorLink()}>
              إضافة منتج جديد
            </Link>
          ) : (
            <>
              <button type="button" className="button" disabled aria-disabled="true">
                إضافة منتج جديد
              </button>
              <Link className="button button-outline" to="/seller/subscription">
                إدارة الاشتراك والباقة
              </Link>
            </>
          )}
        </div>
      </header>

      {sub && sub.subscriptionModuleActive && (
        <section className="vendor-panel m08-quota-box" aria-label="حصة المنتجات والاشتراك">
          <div className="m08-panel-head">
            <div>
              <strong>
                حالة الاشتراك:{' '}
                {SUBSCRIPTION_STATUS_LABELS[sub.effectiveStatus] ?? sub.effectiveStatus}
              </strong>
              {sub.maxProducts !== null && (
                <div className="m08-meta-line m08-num">
                  <span>
                    الاستهلاك الحالي: {formatNumber(sub.quota.countedProducts)} /{' '}
                    {formatNumber(sub.maxProducts)} منتج
                  </span>
                  <span>·</span>
                  <span>مؤرشف (خارج الحصة): {formatNumber(sub.quota.archivedProducts)}</span>
                </div>
              )}
            </div>
            <Link className="button button-outline" to="/seller/subscription">
              الاشتراك والتوثيق
            </Link>
          </div>
          {sub.maxProducts !== null && (
            <progress
              className={`m08-quota-progress${isOverLimit ? ' is-over' : ''}`}
              max={Math.max(1, sub.maxProducts)}
              value={Math.min(sub.quota.countedProducts, Math.max(1, sub.maxProducts))}
            />
          )}
          <small className="vendor-help">
            القاعدة المعتمدة: كل منتج بسيط = 1، وكل منتج متغير = 1 مهما بلغ عدد متغيراته؛ المنتجات
            المؤرشفة لا تستهلك الحصة.
          </small>
          {sub.blockReason && (
            <div
              className={`m08-alert ${isOverLimit || sub.isExpired || sub.isSuspended ? 'is-danger' : 'is-warning'}`}
              role="alert"
            >
              <strong>{sub.blockReason}</strong>
              {isOverLimit && (
                <span>
                  يمكنك استخدام زر «حذف آمن» للمنتجات غير المنشورة أو أرشفة/حذف المنتجات الزائدة (
                  {formatNumber(sub.excessProductsCount)} منتج زائد) لتعود للحد المسموح ويظهر متجرك
                  للعملاء تلقائياً.
                </span>
              )}
              {(sub.isExpired || sub.isSuspended || sub.effectiveStatus === 'none') && (
                <span>
                  بياناتك محفوظة بالكامل. يمكنك حذف المسودات أو تقديم طلب تجديد/اشتراك من صفحة
                  الاشتراك.
                </span>
              )}
            </div>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="vendor-notice">
          {notice}
        </p>
      )}

      <section className="vendor-panel vendor-product-filters" aria-label="فلاتر منتجات المتجر">
        <div className="vendor-filter-grid">
          <label>
            البحث بالاسم أو SKU
            <input
              type="search"
              value={params.get('q') ?? ''}
              onChange={(event) => filter('q', event.target.value)}
            />
          </label>
          <label>
            التصنيف
            <select
              aria-label="التصنيف"
              value={params.get('category') ?? ''}
              onChange={(event) => filter('category', event.target.value)}
            >
              <option value="">كل التصنيفات</option>
              {options?.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            العلامة التجارية
            <select
              aria-label="العلامة التجارية"
              value={params.get('brand') ?? ''}
              onChange={(event) => filter('brand', event.target.value)}
            >
              <option value="">كل العلامات</option>
              {options?.brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            نوع المنتج
            <select
              aria-label="نوع المنتج"
              value={params.get('productType') ?? ''}
              onChange={(event) => filter('productType', event.target.value)}
            >
              <option value="">كل الأنواع</option>
              <option value="simple">بسيط</option>
              <option value="variable">متغير</option>
            </select>
          </label>
          <label>
            حالة النشر
            <select
              aria-label="حالة النشر"
              value={params.get('editorialStatus') ?? ''}
              onChange={(event) => filter('editorialStatus', event.target.value)}
            >
              <option value="">كل الحالات</option>
              {Object.entries(PRODUCT_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            حالة التوفر
            <select
              aria-label="حالة التوفر"
              value={params.get('availabilityState') ?? ''}
              onChange={(event) => filter('availabilityState', event.target.value)}
            >
              <option value="">كل حالات التوفر</option>
              {Object.entries(AVAILABILITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <CityPicker
            label="مدينة المنتجات"
            emptyLabel="كل المدن"
            value={params.get('city') ?? ''}
            onChange={(value) => filter('city', value)}
          />
          <label>
            الترتيب حسب
            <select
              aria-label="الترتيب حسب"
              value={params.get('sort') ?? 'date'}
              onChange={(event) => filter('sort', event.target.value)}
            >
              <option value="date">تاريخ التحديث</option>
              <option value="title">الاسم</option>
              <option value="price">السعر الفعلي</option>
            </select>
          </label>
          <label>
            اتجاه الترتيب
            <select
              aria-label="اتجاه الترتيب"
              value={params.get('direction') ?? 'desc'}
              onChange={(event) => filter('direction', event.target.value)}
            >
              <option value="desc">تنازلي</option>
              <option value="asc">تصاعدي</option>
            </select>
          </label>
          <label>
            عدد المنتجات في الصفحة
            <select
              aria-label="عدد المنتجات في الصفحة"
              value={String(limit)}
              onChange={(event) => filter('limit', event.target.value)}
            >
              {[10, 25, 50].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="vendor-button-row">
          <button type="button" onClick={() => setParams({}, { replace: true })}>
            إعادة ضبط الفلاتر
          </button>
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            تحديث النتائج
          </button>
        </div>
      </section>

      <section className="vendor-panel">
        <div className="vendor-section-heading">
          <h2>قائمة المنتجات</h2>
          <span role="status">
            {loading ? 'جارٍ تحميل النتائج…' : `${formatNumber(total)} منتج`}
          </span>
        </div>
        <p className="vendor-help">
          مرّر الجدول أفقياً على الشاشات الصغيرة للوصول إلى جميع الأعمدة والإجراءات. الأسعار
          للمتغيرات؛ ويظل إظهارها للعامة خاضعاً لإعداد المنتج.
        </p>
        <div
          className="vendor-products-table-scroll"
          role="region"
          aria-label="جدول المنتجات القابل للتمرير"
          tabIndex={0}
          aria-busy={loading}
        >
          <table className="vendor-products-table">
            <thead>
              <tr>
                <th>الصورة</th>
                <th>اسم المنتج</th>
                <th>SKU</th>
                <th>النوع</th>
                <th>التصنيف</th>
                <th>العلامة</th>
                <th>الوحدة</th>
                <th>السعر الأساسي</th>
                <th>سعر التخفيض</th>
                <th>التوفر</th>
                <th>النشر</th>
                <th>آخر تحديث</th>
                <th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((product) => (
                <tr key={product.id} data-product-id={product.id}>
                  <td>
                    {product.images[0] ? (
                      <img
                        className="vendor-product-thumb"
                        src={`/${product.images[0].path.replace(/^\/+/, '')}`}
                        alt={`صورة ${product.title}`}
                      />
                    ) : (
                      <span className="vendor-image-placeholder">دون صورة</span>
                    )}
                  </td>
                  <td>
                    <Link to={editorLink(product.id)}>{product.title}</Link>
                    {!product.showPrice && <small>السعر مخفي للعامة</small>}
                  </td>
                  <td dir="ltr">
                    <span>{product.variants[0]?.sku ?? '—'}</span>
                    {product.variants.length > 1 && (
                      <details>
                        <summary>{product.variants.length} رموز</summary>
                        {product.variants.slice(1).map((variant) => (
                          <small key={variant.id}>{variant.sku}</small>
                        ))}
                      </details>
                    )}
                  </td>
                  <td>{product.productType === 'variable' ? 'متغير' : 'بسيط'}</td>
                  <td>{name(options?.categories, product.categoryId)}</td>
                  <td>{name(options?.brands, product.brandId)}</td>
                  <td>{name(options?.units, product.unitId)}</td>
                  <td>
                    <bdi>
                      {range(
                        product.variants.map(
                          (variant) => variant.compareAtPriceMinor ?? variant.priceMinor,
                        ),
                      )}
                    </bdi>
                  </td>
                  <td>
                    <bdi>
                      {range(
                        product.variants
                          .filter((variant) => variant.compareAtPriceMinor !== null)
                          .map((variant) => variant.priceMinor),
                      )}
                    </bdi>
                  </td>
                  <td>{AVAILABILITY_LABELS[product.availabilityState]}</td>
                  <td>
                    <span className={`seller-status-badge status-${product.editorialStatus}`}>
                      {PRODUCT_STATUS_LABELS[product.editorialStatus]}
                    </span>
                  </td>
                  <td>
                    <time dateTime={product.updatedAt}>
                      {new Date(product.updatedAt).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                    </time>
                  </td>
                  <td>
                    <div className="vendor-row-actions">
                      <Link
                        to={`/seller/products/${product.id}/preview?returnTo=${encodeURIComponent(returnTo)}`}
                      >
                        معاينة
                      </Link>
                      <Link to={editorLink(product.id)}>تعديل</Link>
                      <button
                        type="button"
                        disabled={busy || options?.storeStatus === 'disabled' || !canCreate}
                        onClick={() => void action(product, 'duplicate')}
                      >
                        نسخ كمسودة
                      </button>
                      {product.editorialStatus === 'archived' ? (
                        <button
                          type="button"
                          disabled={busy || options?.storeStatus === 'disabled' || !canCreate}
                          onClick={() => void action(product, 'reactivate')}
                        >
                          إعادة إلى المسودات
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy || options?.storeStatus === 'disabled' || !canMutate}
                          onClick={() => void action(product, 'archive')}
                        >
                          أرشفة
                        </button>
                      )}
                      {['draft', 'rejected'].includes(product.editorialStatus) && (
                        <button
                          type="button"
                          disabled={
                            busy ||
                            !['approved', 'selling_enabled'].includes(
                              options?.storeStatus ?? '',
                            ) ||
                            !canMutate ||
                            isOverLimit
                          }
                          onClick={() => void action(product, 'publish')}
                        >
                          إرسال للمراجعة
                        </button>
                      )}
                      {['draft', 'rejected', 'archived'].includes(product.editorialStatus) && (
                        <button
                          type="button"
                          disabled={busy || options?.storeStatus === 'disabled'}
                          onClick={() => void action(product, 'delete')}
                        >
                          حذف آمن
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && !rows.length && <p>لا توجد منتجات مطابقة للفلاتر.</p>}
        <nav className="vendor-pagination" aria-label="صفحات المنتجات">
          <button
            type="button"
            disabled={loading || offset === 0}
            onClick={() =>
              setParams((previous) => {
                const next = new URLSearchParams(previous);
                next.set('offset', String(Math.max(0, offset - limit)));
                return next;
              })
            }
          >
            السابق
          </button>
          <span>
            الصفحة {formatNumber(Math.floor(offset / limit) + 1)} من{' '}
            {formatNumber(Math.max(1, Math.ceil(total / limit)))}
          </span>
          <button
            type="button"
            disabled={loading || offset + limit >= total}
            onClick={() =>
              setParams((previous) => {
                const next = new URLSearchParams(previous);
                next.set('offset', String(offset + limit));
                return next;
              })
            }
          >
            التالي
          </button>
        </nav>
      </section>
    </section>
  );
}
