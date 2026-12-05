import { Link, useLocation } from 'react-router';
import type { User } from '../App';
import { useVendorAccess } from '../lib/use-vendor-access';

export default function QuickProductButton({ user }: { user: User | null }) {
  const { pathname } = useLocation();
  const { canCreate } = useVendorAccess(user);
  const suitable = pathname === '/' || pathname === '/products' || pathname.startsWith('/stores') || pathname === '/seller' || pathname === '/seller/products';
  return canCreate && suitable ? <Link className="quick-product-floating" to="/seller/quick-product"><span aria-hidden="true">＋</span> منتج سريع</Link> : null;
}
