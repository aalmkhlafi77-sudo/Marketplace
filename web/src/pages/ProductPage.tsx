import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { api } from '../api';
import InquiryAction from '../components/InquiryAction';
import ProductGallery, { type ProductMediaItem } from '../components/ProductGallery';
import VariableConfigurator, {
  buildVariantDimensions,
  getVariantDimValue,
  resolveMatchedVariant,
  type ConfigAttribute,
  type ConfigVariant,
} from '../components/VariableConfigurator';
import ProductTabs from '../components/ProductTabs';
import StartConversationButton from '../components/StartConversationButton';
import RelatedProductsSection from '../components/RelatedProductsSection';
import ReviewsSection from '../components/ReviewsSection';
import { StarRatingBadge } from '../components/StarRating';
import type { User } from '../App';
import { useWishlist } from '../contexts/WishlistContext';
import { categoryBrowseHref } from '../lib/navigation';
import {
  buildInquiryUrl,
  formatMinor,
  formatNumber,
  type InquiryChannel,
  type InquiryContext,
} from '../lib/catalog';
import { useWhatsAppTemplate } from '../contexts/CustomizationContext';

interface Detail {
  product: {
    id: string;
    slug: string;
    title: string;
    description: string | null;
    shortDescription?: string;
    availabilityState: string;
    editorialStatus: string;
    productType: 'simple' | 'variable';
    showPrice: boolean;
    ratingAvg?: number | null;
    ratingCount?: number;
    brand: { name: string; slug: string; logoPath: string | null } | null;
    unit: { name: string; symbol: string } | null;
    attributes: ConfigAttribute[];
    category: { name: string; slug: string; icon: string | null; imagePath: string | null } | null;
    city: { name: string; slug: string } | null;
    currency: string | null;
    createdAt: string;
  };
  store: {
    id: string;
    slug?: string;
    name?: string;
    status: string;
    publicRegion?: string;
    publicAddress?: string;
    websiteUrl?: string;
    workingHours?: string;
    ratingAvg?: number | null;
    ratingCount?: number;
    contactChannels: InquiryChannel[];
  };
  variants: ConfigVariant[];
  images: ProductMediaItem[];
  inquiry: {
    channels: InquiryChannel[];
    context: InquiryContext;
  };
}

export default function ProductPage({ user = null }: { user?: User | null }) {
  const { state } = useLocation();
  const catalogHref = typeof state?.catalogHref === 'string' && /^\/products(?:\?|$)/.test(state.catalogHref) ? state.catalogHref : '/products';
  const { slug } = useParams<{ slug: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [retryCount, setRetryCount] = useState(0);
  const [liveRating, setLiveRating] = useState<{ avg: number | null; count: number } | null>(null);
  const [wishBusy, setWishBusy] = useState(false);
  const { has: isWishlisted, toggle: toggleWishlist } = useWishlist();
  const whatsappTemplate = useWhatsAppTemplate();

  useEffect(() => {
    let alive = true;
    setDetail(null);
    setError(null);
    setSelection({});
    api<Detail>('GET', `/api/products/${slug}`)
      .then((res) => {
        if (!alive) return;
        setDetail(res);
        if (res.product.productType === 'variable' && res.variants.length > 0) {
          const dims = buildVariantDimensions(res.variants, res.product.attributes);
          const first = res.variants.find(v => v.inStock !== false) ?? res.variants[0]!;
          const initialSel: Record<string, string> = {};
          for (const d of dims) {
            const val = getVariantDimValue(first, d.key);
            if (val) initialSel[d.key] = val;
          }
          setSelection(initialSel);
        } else {
          const simpleColor = res.product.attributes.find((a) => a.slug === 'color' && a.useInVariants)?.values[0] ?? '';
          const simpleSize = res.product.attributes.find((a) => a.slug === 'size' && a.useInVariants)?.values[0] ?? '';
          setSelection({ ...(simpleColor ? { color: simpleColor } : {}), ...(simpleSize ? { size: simpleSize } : {}) });
        }
      })
      .catch(() => alive && setError('تعذر تحميل تفاصيل المنتج الآن. تحقق من الاتصال ثم حاول مرة أخرى.'));
    return () => {
      alive = false;
    };
  }, [slug, retryCount]);

  const dimensions = useMemo(
    () => (detail && detail.product.productType === 'variable'
      ? buildVariantDimensions(detail.variants, detail.product.attributes)
      : []),
    [detail],
  );

  if (error) {
    return (
      <section className="state-page">
        <nav className="breadcrumbs" aria-label="مسار التنقل">
          <Link to="/">الرئيسية</Link><span aria-hidden="true">/</span>
          <Link to="/products">المنتجات</Link>
        </nav>
        <div className="state-panel state-error" role="alert">
          <div>
            <span className="empty-mark" aria-hidden="true">!</span>
            <h1>تعذر فتح صفحة المنتج</h1>
            <p>{error}</p>
          </div>
          <div className="btn-row">
            <button className="button button-outline" type="button" onClick={() => setRetryCount((c) => c + 1)}>إعادة المحاولة</button>
            <Link className="button" to="/products">متابعة التصفح</Link>
          </div>
        </div>
      </section>
    );
  }

  if (!detail) {
    return (
      <section className="product-page-skeleton" role="status" aria-label="جارٍ تحميل تفاصيل المنتج">
        <span className="skeleton skeleton-breadcrumb" />
        <div className="product-skeleton-layout">
          <span className="skeleton skeleton-product-image" />
          <div className="skeleton-product-copy">
            <span className="skeleton skeleton-line" />
            <span className="skeleton skeleton-heading" />
            <span className="skeleton skeleton-line" />
            <span className="skeleton skeleton-line short" />
            <span className="skeleton skeleton-action" />
          </div>
        </div>
      </section>
    );
  }

  const { product, store, variants, images, inquiry } = detail;
  const matchedVariant = product.productType === 'variable'
    ? resolveMatchedVariant(variants, dimensions, selection)
    : (variants[0] ?? null);

  const activeColor = selection.color ?? (matchedVariant ? getVariantDimValue(matchedVariant, 'color') : '');
  const activeSize = selection.size ?? (matchedVariant ? getVariantDimValue(matchedVariant, 'size') : '');

  const prices = variants
    .map((v) => v.priceMinor)
    .filter((p): p is number => p !== null);
  const minPrice = prices.length ? Math.min(...prices) : null;
  const maxPrice = prices.length ? Math.max(...prices) : null;

  const extraSelectedParts = matchedVariant
    ? matchedVariant.attributeValues
        .filter((a) => a.slug !== 'color' && a.slug !== 'size')
        .map((a) => `${a.name}: ${a.value}`)
    : [];

  const storeDisplayName = store.name ?? 'متجر معتمد';
  const variantDescription = [activeColor, activeSize, ...extraSelectedParts].filter(Boolean).join(' · ');
  const variantContext: InquiryContext = {
    productId: product.id,
    variantId: matchedVariant?.id,
    productTitle: product.title,
    productSlug: product.slug,
    storeName: storeDisplayName,
    variantLabel: `${matchedVariant?.sku ?? ''}${variantDescription ? `${matchedVariant?.sku ? ' — ' : ''}${variantDescription}` : ''}` || undefined,
  };
  const inquiryUrl = buildInquiryUrl(inquiry.channels, variantContext, '', undefined, whatsappTemplate);
  const needsSelection = product.productType === 'variable' && dimensions.length > 0 && !matchedVariant;

  const availabilityBadge = store.status === 'on_hold'
    ? { label: 'المتجر موقوف مؤقتاً', tone: 'warn' }
    : product.availabilityState === 'coming_soon'
      ? { label: 'قادم قريباً', tone: 'warn' }
      : matchedVariant?.inStock === false
        ? { label: 'نفدت الكمية', tone: 'muted' }
        : product.availabilityState === 'available'
          ? { label: 'متاح في الكتالوج', tone: 'ok' }
          : { label: 'عند الاستفسار', tone: 'muted' };

  const shortExcerpt = product.description
    ? product.description.length > 155
      ? `${product.description.slice(0, 155).trim()}…`
      : product.description
    : null;

  return (
    <section className="product-detail pdp-container ui-studio-storefront">
      <nav className="breadcrumbs" aria-label="مسار التنقل">
        <Link to="/">الرئيسية</Link><span aria-hidden="true">/</span>
        <Link to={catalogHref} state={state?.catalogKey ? { restoreCatalogKey: state.catalogKey } : undefined}>المنتجات</Link>
        {product.category && (
          <>
            <span aria-hidden="true">/</span>
            <Link to={categoryBrowseHref(product.category.slug)}>{product.category.name}</Link>
          </>
        )}
        <span aria-hidden="true">/</span>
        <span className="breadcrumb-current">{product.title}</span>
      </nav>

      {/* Desktop 2-column (Right Gallery ~54% + Left Commercial Configurator ~46%) */}
      <div className="pdp-main-grid">
        <div className="pdp-gallery-col">
          <ProductGallery
            title={product.title}
            images={images}
            activeColor={activeColor}
            activeVariantId={matchedVariant?.id ?? null}
          />
        </div>

        <div className="pdp-summary-col">
          <div className="pdp-meta-strip pdp-header-meta">
            {product.brand && <span className="pdp-brand-chip pdp-meta-chip">{product.brand.name}</span>}
            {product.category && (
              <Link className="pdp-cat-link pdp-meta-chip" to={categoryBrowseHref(product.category.slug)}>
                {product.category.name}
              </Link>
            )}
            <span className={`pdp-status-tag pdp-meta-text tone-${availabilityBadge.tone}`}>{availabilityBadge.label}</span>
            <StarRatingBadge
              avg={liveRating ? liveRating.avg : product.ratingAvg}
              count={liveRating ? liveRating.count : product.ratingCount}
            />
          </div>

          <h1 className="pdp-title">{product.title}</h1>
          {product.shortDescription && <p className="pdp-short-description">{product.shortDescription}</p>}

          {/* Price & SKU Commercial Bar */}
          <div className="pdp-price-bar" aria-live="polite">
            <div className="pdp-price-primary pdp-price-main">
              {!product.showPrice ? (
                <span className="pdp-price-request">السعر عند الاستفسار</span>
              ) : matchedVariant && matchedVariant.priceMinor !== null ? (
                <strong className="pdp-price-value">
                  {matchedVariant.compareAtPriceMinor != null && <del className="pdp-original-price"><bdi dir="auto">{formatMinor(matchedVariant.compareAtPriceMinor, product.currency)}</bdi></del>}
                  <bdi dir="auto">{formatMinor(matchedVariant.priceMinor, product.currency)}</bdi>
                </strong>
              ) : minPrice !== null ? (
                <strong className="pdp-price-value">
                  <bdi dir="auto">{formatMinor(minPrice, product.currency)}</bdi>
                  {maxPrice !== null && maxPrice !== minPrice && (
                    <>
                      <span aria-hidden="true"> – </span>
                      <bdi dir="auto">{formatMinor(maxPrice, product.currency)}</bdi>
                    </>
                  )}
                </strong>
              ) : (
                <span className="pdp-price-request">السعر عند الاستفسار</span>
              )}
              {product.unit && <span className="pdp-unit-note">/ {product.unit.name}</span>}
            </div>

            {matchedVariant && (
              <div className="pdp-sku-stock pdp-price-badges">
                <span className="pdp-sku-code pdp-sku-pill" dir="ltr">SKU: {matchedVariant.sku}</span>
                {matchedVariant.inStock !== null && (
                  <span className={`pdp-stock-pill${matchedVariant.inStock ? ' is-in' : ' is-out'}`}>
                    {matchedVariant.inStock ? 'متوفر' : 'نفدت الكمية'}
                  </span>
                )}
              </div>
            )}
          </div>

          {shortExcerpt && <p className="pdp-short-desc">{shortExcerpt}</p>}

          {/* Variable & Simple Configurator */}
          <VariableConfigurator
            productType={product.productType}
            dimensions={dimensions}
            variants={variants}
            productAttributes={product.attributes}
            selection={selection}
            onChangeSelection={setSelection}
          />

          {/* Horizontal Direct Contact / WhatsApp CTA */}
          <div className="pdp-cta-cluster pdp-cta-group">
            {inquiryUrl ? (
              <InquiryAction
                className={`button product-primary-action pdp-primary-cta${inquiry.channels.some((c) => c.type === 'whatsapp') ? ' is-whatsapp' : ''}`}
                channels={inquiry.channels}
                context={variantContext}
                disabled={needsSelection}
                label={
                  needsSelection
                    ? 'اختر الخيارات المتاحة أولاً'
                    : inquiry.channels[0]?.type === 'whatsapp'
                      ? 'استفسر عبر واتساب'
                      : 'تواصل مع المتجر'
                }
              />
            ) : (
              <p className="muted small">لا توجد قناة تواصل منشورة لهذا المتجر.</p>
            )}
            <StartConversationButton storeId={store.id} productId={product.id} variantId={matchedVariant?.id} className="button button-outline product-message-action" disabled={needsSelection} label={needsSelection ? 'اختر خيارات المنتج أولاً' : 'مراسلة البائع'} />
            <button
              type="button"
              className={`button button-outline pdp-wishlist-btn${isWishlisted(product.id) || isWishlisted(product.slug) ? ' is-saved' : ''}`}
              aria-pressed={isWishlisted(product.id) || isWishlisted(product.slug)}
              disabled={wishBusy}
              onClick={async () => {
                setWishBusy(true);
                try {
                  await toggleWishlist(product.id);
                } finally {
                  setWishBusy(false);
                }
              }}
            >
              <span aria-hidden="true">{isWishlisted(product.id) || isWishlisted(product.slug) ? '♥' : '♡'}</span>
              <span>{isWishlisted(product.id) || isWishlisted(product.slug) ? 'محفوظ في المفضلة' : 'أضف للمفضلة'}</span>
            </button>
            <p className="pdp-cta-note">
              الاستفسار يفتح قناة التواصل المباشرة للمتجر — لا ينشئ طلباً ولا يخصم من المخزون. المراسلة الداخلية محفوظة داخل المنصة.
            </p>
          </div>

          {/* Compact Structured Seller Box */}
          <div className="pdp-seller-card">
            <div className="pdp-seller-card-head pdp-seller-head">
              <span className="pdp-seller-avatar" aria-hidden="true">{storeDisplayName.slice(0, 1)}</span>
              <div className="pdp-seller-card-meta pdp-seller-info">
                <strong>
                  {store.slug ? <Link to={`/stores/${store.slug}`}>{storeDisplayName}</Link> : storeDisplayName}
                </strong>
                <span>
                  {product.city ? product.city.name : 'متجر معتمد'}
                  {store.publicRegion ? ` · ${store.publicRegion}` : ''}
                  {store.status === 'on_hold' ? ' · موقوف مؤقتاً' : ''}
                  {inquiry.channels.length > 0 && ` · ${formatNumber(inquiry.channels.length)} قناة تواصل`}
                </span>
              </div>
            </div>
            {store.slug && <div className="pdp-seller-card-actions">
              <Link className="button button-outline button-compact" to={`/stores/${store.slug}`}>
                صفحة المتجر
              </Link>
              <Link className="button button-outline button-compact" to={`/products?store=${encodeURIComponent(store.slug)}`}>
                تصفح كل المنتجات
              </Link>
            </div>}
          </div>
        </div>
      </div>

      {/* Product Description, Technical Specs & Seller Info Tabs */}
      <ProductTabs
        description={product.description}
        category={product.category}
        brand={product.brand}
        unit={product.unit}
        sku={matchedVariant?.sku ?? null}
        attributes={product.attributes}
        store={store}
        city={product.city}
      />

      {/* Customer Ratings & Reviews */}
      <ReviewsSection
        targetType="product"
        targetId={product.id}
        targetName={product.title}
        currentUser={user}
        onSummaryChange={setLiveRating}
      />

      {/* Related Products (Same Category / Same Store via /api/products) */}
      <RelatedProductsSection
        currentSlug={product.slug}
        categorySlug={product.category?.slug ?? null}
        storeSlug={store.slug}
        storeName={storeDisplayName}
      />
    </section>
  );
}
