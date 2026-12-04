import { Link } from 'react-router';
import type { User } from '../App';
import ProductCard from '../components/ProductCard';
import { useWishlist } from '../contexts/WishlistContext';
import { formatNumber } from '../lib/catalog';

export default function FavoritesPage({ user }: { user: User | null }) {
  const { items, count, loading, isGuest, guestPendingIds, syncGuestItems } = useWishlist();

  return (
    <section className="site-container page-content favorites-page">
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <Link to="/">الرئيسية</Link>
        <span aria-hidden="true">/</span>
        <span>المفضلة</span>
      </nav>

      <div className="page-heading">
        <div>
          <span className="eyebrow">قائمتك المحفوظة</span>
          <h1>المنتجات المفضلة</h1>
          <p className="muted small">
            {count > 0
              ? `لديك ${formatNumber(count)} منتج في قائمة المفضلة.`
              : 'احفظ المنتجات التي تهمك للعودة إليها والتواصل مع متاجرها في أي وقت.'}
          </p>
        </div>
        <Link className="button button-outline" to="/products">
          تصفح كل المنتجات
        </Link>
      </div>

      {isGuest && count > 0 && (
        <div className="wishlist-notice" role="note">
          <div>
            <strong>وضع الزائر المحلي</strong>
            <p className="small muted">
              تم حفظ هذه القائمة على متصفحك الحالي فقط. سجّل الدخول لمزامنة مفضلتك والوصول إليها من أي جهاز.
            </p>
          </div>
          <Link className="button button-compact" to="/login?next=%2Ffavorites">
            تسجيل الدخول للمزامنة
          </Link>
        </div>
      )}

      {user && guestPendingIds.length > 0 && (
        <div className="wishlist-notice is-sync" role="note">
          <div>
            <strong>توجد منتجات محفوظة قبل تسجيل الدخول</strong>
            <p className="small muted">
              لديك {formatNumber(guestPendingIds.length)} عنصر محفوظ محلياً في المتصفح. يمكنك دمجه مع حسابك الآن.
            </p>
          </div>
          <button
            type="button"
            className="button button-compact"
            onClick={() => void syncGuestItems()}
          >
            مزامنة مع حسابي
          </button>
        </div>
      )}

      {loading ? (
        <div className="product-skeleton-grid" role="status" aria-label="جارٍ تحميل المفضلة">
          <span /><span /><span /><span />
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <span className="empty-mark" aria-hidden="true">♡</span>
          <strong>قائمة المفضلة فارغة حالياً</strong>
          <p>اضغط على أيقونة القلب في أي بطاقة منتج لإضافته إلى مفضلتك.</p>
          <Link className="button" to="/products">استكشاف المنتجات</Link>
        </div>
      ) : (
        <div className="grid">
          {items.map((item) => (
            <ProductCard key={item.id ?? item.slug} item={item} />
          ))}
        </div>
      )}
    </section>
  );
}
