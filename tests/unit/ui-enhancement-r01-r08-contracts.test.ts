import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createHarness, type Harness } from '../support/harness.js';
import { approveSubmittedProduct, bootstrapCatalogWorld, enableVendor } from '../support/fixtures.js';
import { sanitizeExternalUrl } from '../../src/modules/vendors/visibility-policy.js';
import { isSafeSocialUrl } from '../../src/modules/customization/document.js';
import { sanitizeSafeHttpUrl } from '../../web/src/lib/catalog.js';

function cookieHeader(res: { cookies: Array<{ name: string; value: string }> }): string {
  return res.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

describe('UI Enhancement R01–R08 API and privacy contracts (MariaDB)', () => {
  let harness: Harness;
  let app: FastifyInstance;
  let adminCookie = '';
  let vendorCookie = '';
  let customerCookie = '';

  beforeAll(async () => {
    harness = await createHarness();
    await harness.reset();
    app = harness.app;
    const world = await bootstrapCatalogWorld(harness);
    adminCookie = world.adminCookie;
    const vendor = await enableVendor(harness, adminCookie, 'contracts', 'dar-alnaseej', world.cityId);
    vendorCookie = vendor.cookie;
    const created = await app.inject({
      method: 'POST', url: '/api/vendor/products', headers: { cookie: vendorCookie },
      payload: { title: 'بشت حساوي', slug: 'bisht-hasawi-hand-embroidered', categoryId: world.categoryId,
        variants: [{ sku: 'R-CONTRACT', priceMinor: 95000, stockOnHand: 4 }] },
    });
    expect(created.statusCode, created.body).toBe(201);
    const productId = created.json().product.id;
    const submitted = await app.inject({ method: 'POST', url: `/api/vendor/products/${productId}/publish`, headers: { cookie: vendorCookie } });
    expect(submitted.statusCode, submitted.body).toBe(200);
    await approveSubmittedProduct(harness, adminCookie, productId);

    const custReg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'customer-r01@marketplace.local',
        password: 'CustomerPass123!',
        displayName: 'عميل المراجعات',
      },
    });
    expect(custReg.statusCode).toBe(201);
    customerCookie = cookieHeader(custReg);
  });

  afterAll(async () => {
    await harness?.close();
  });

  it('rejects unsafe javascript:, data:, vbscript: protocols across backend and frontend sanitizers', () => {
    const dangerous = [
      'javascript:alert(1)',
      'JAVASCRIPT:void(0)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'ftp://example.com/file',
      '/relative/path',
    ];
    for (const url of dangerous) {
      expect(sanitizeExternalUrl(url)).toBeNull();
      expect(isSafeSocialUrl(url)).toBe(false);
      expect(sanitizeSafeHttpUrl(url, true)).toBeNull();
    }
    expect(sanitizeExternalUrl('https://dar-alnaseej.example.sa/shop')).toBe('https://dar-alnaseej.example.sa/shop');
    expect(isSafeSocialUrl('mailto:info@example.sa')).toBe(true);
    expect(sanitizeExternalUrl('mailto:info@example.sa')).toBeNull();
  });

  it('R01 Reviews: honest empty summary, create/edit, self-review block, duplicate block, spam report, and admin hide recalculation', async () => {
    const productSlug = 'bisht-hasawi-hand-embroidered';
    const initialRes = await app.inject({
      method: 'GET',
      url: `/api/products/${productSlug}/reviews`,
    });
    expect(initialRes.statusCode).toBe(200);
    const initialBody = initialRes.json();
    expect(initialBody.summary.count).toBe(0);
    expect(initialBody.summary.avg).toBeNull();

    // Vendor cannot review own store/product
    const selfRes = await app.inject({
      method: 'POST',
      url: `/api/products/${productSlug}/reviews`,
      headers: { cookie: vendorCookie },
      payload: { rating: 5, title: 'تقييم ذاتي', comment: 'ممتاز' },
    });
    expect(selfRes.statusCode).toBe(403);
    expect(selfRes.json().error.code).toBe('SELF_REVIEW_FORBIDDEN');

    // Customer creates review
    const createRes = await app.inject({
      method: 'POST',
      url: `/api/products/${productSlug}/reviews`,
      headers: { cookie: customerCookie },
      payload: { rating: 5, title: 'جودة ممتازة', comment: 'خياطة متقنة وتغليف جميل' },
    });
    expect(createRes.statusCode).toBe(201);
    const reviewId = createRes.json().review.id as string;

    // Duplicate blocked
    const dupRes = await app.inject({
      method: 'POST',
      url: `/api/products/${productSlug}/reviews`,
      headers: { cookie: customerCookie },
      payload: { rating: 4, title: 'مكرر', comment: 'تقييم ثانٍ' },
    });
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.json().error.code).toBe('REVIEW_ALREADY_EXISTS');

    // Edit own review
    const editRes = await app.inject({
      method: 'PATCH',
      url: `/api/reviews/${reviewId}`,
      headers: { cookie: customerCookie },
      payload: { rating: 4, comment: 'تم التحديث بعد التجربة' },
    });
    expect(editRes.statusCode).toBe(200);
    expect(editRes.json().review.rating).toBe(4);

    // Public list shows updated average
    const afterCreate = await app.inject({
      method: 'GET',
      url: `/api/products/${productSlug}/reviews`,
    });
    expect(afterCreate.json().summary.count).toBe(1);
    expect(afterCreate.json().summary.avg).toBe(4);

    // Another user (vendor) reports review, duplicate report blocked
    const reportRes = await app.inject({
      method: 'POST',
      url: `/api/reviews/${reviewId}/report`,
      headers: { cookie: vendorCookie },
      payload: { reason: 'محتوى مخالف', details: 'اختبار البلاغ' },
    });
    expect(reportRes.statusCode).toBe(201);

    const dupReportRes = await app.inject({
      method: 'POST',
      url: `/api/reviews/${reviewId}/report`,
      headers: { cookie: vendorCookie },
      payload: { reason: 'تكرار', details: 'تكرار البلاغ' },
    });
    expect(dupReportRes.statusCode).toBe(409);

    // Admin moderation hides review -> public summary drops back to 0 / null
    const modRes = await app.inject({
      method: 'PATCH',
      url: `/api/admin/reviews/${reviewId}`,
      headers: { cookie: adminCookie },
      payload: { moderationStatus: 'hidden', moderationNote: 'مخفي للمراجعة' },
    });
    expect(modRes.statusCode).toBe(200);

    const afterHide = await app.inject({
      method: 'GET',
      url: `/api/products/${productSlug}/reviews`,
    });
    expect(afterHide.json().summary.count).toBe(0);
    expect(afterHide.json().reviews).toHaveLength(0);

    // Store review creation + self-store block
    const storeSelf = await app.inject({
      method: 'POST',
      url: '/api/stores/dar-alnaseej/reviews',
      headers: { cookie: vendorCookie },
      payload: { rating: 5, comment: 'متجري' },
    });
    expect(storeSelf.statusCode).toBe(403);

    const storeRev = await app.inject({
      method: 'POST',
      url: '/api/stores/dar-alnaseej/reviews',
      headers: { cookie: customerCookie },
      payload: { rating: 5, title: 'تعامل راقٍ', comment: 'سرعة استجابة' },
    });
    expect(storeRev.statusCode).toBe(201);
    const storeReviewsRes = await app.inject({
      method: 'GET',
      url: '/api/stores/dar-alnaseej/reviews',
    });
    expect(storeReviewsRes.json().summary.avg).toBe(5);
    expect(storeReviewsRes.json().summary.count).toBe(1);
  });

  it('R02 Wishlist: add, sync guest list, remove item, and exclude missing/invalid products', async () => {
    const syncRes = await app.inject({
      method: 'POST',
      url: '/api/wishlist/sync',
      headers: { cookie: customerCookie },
      payload: { productIds: ['bisht-hasawi-hand-embroidered', 'non-existent-slug-xyz'] },
    });
    expect(syncRes.statusCode).toBe(200);
    expect(syncRes.json().total).toBe(1);
    const addedId = syncRes.json().productIds[0] as string;

    const listRes = await app.inject({
      method: 'GET',
      url: '/api/wishlist',
      headers: { cookie: customerCookie },
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().items).toHaveLength(1);

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/wishlist/${addedId}`,
      headers: { cookie: customerCookie },
    });
    expect(delRes.statusCode).toBe(200);

    const listAfter = await app.inject({
      method: 'GET',
      url: '/api/wishlist',
      headers: { cookie: customerCookie },
    });
    expect(listAfter.json().total).toBe(0);
  });

  it('R03/R04/R07 CMS Policies, FAQs, and Social Links validation', async () => {
    const policiesRes = await app.inject({ method: 'GET', url: '/api/policies' });
    expect(policiesRes.statusCode).toBe(200);
    const policies = policiesRes.json().policies as Array<{ slug: string; title: string; isDraft: boolean }>;
    expect(policies).toEqual([]);
    const adminPolicies = await app.inject({ method: 'GET', url: '/api/admin/policies', headers: { cookie: adminCookie } });
    expect(adminPolicies.json().policies).toHaveLength(4);
    expect(adminPolicies.json().policies.every((p: { isDraft: boolean; isPublished: boolean }) => p.isDraft && !p.isPublished)).toBe(true);

    // Admin creates unpublished policy -> must stay hidden from public endpoints
    const draftPolicyRes = await app.inject({
      method: 'POST',
      url: '/api/admin/policies',
      headers: { cookie: adminCookie },
      payload: {
        slug: 'internal-shipping-note',
        title: 'ملاحظات الشحن الداخلي',
        summary: 'ملخص داخلي',
        content: 'محتوى السياسة غير المنشورة لا يظهر للزوار حتى يتم نشره رسمياً.',
        policyType: 'policy',
        isPublished: false,
        isDraft: true,
        sortOrder: 9,
      },
    });
    expect(draftPolicyRes.statusCode).toBe(201);

    const publicPrivatePolicy = await app.inject({
      method: 'GET',
      url: '/api/policies/internal-shipping-note',
    });
    expect(publicPrivatePolicy.statusCode).toBe(404);

    // FAQs buyer vs seller filtering
    const buyerFaqs = await app.inject({ method: 'GET', url: '/api/faqs?audience=buyer' });
    expect(buyerFaqs.statusCode).toBe(200);
    const buyerItems = buyerFaqs.json().faqs as Array<{ audience: string }>;
    expect(buyerItems.length).toBeGreaterThan(0);
    expect(buyerItems.every((f) => f.audience === 'buyer' || f.audience === 'all')).toBe(true);

    const sellerFaqs = await app.inject({ method: 'GET', url: '/api/faqs?audience=seller' });
    expect(sellerFaqs.statusCode).toBe(200);
    expect((sellerFaqs.json().faqs as Array<{ audience: string }>).every((f) => f.audience === 'seller' || f.audience === 'all')).toBe(true);

    // Storefront customization rejects XSS javascript: social URL
    const currentCustom = await app.inject({
      method: 'GET',
      url: '/api/admin/storefront-customization',
      headers: { cookie: adminCookie },
    });
    const doc = currentCustom.json().draft ?? currentCustom.json().published;
    const badSocialRes = await app.inject({
      method: 'PUT',
      url: '/api/admin/storefront-customization/draft',
      headers: { cookie: adminCookie },
      payload: {
        ...doc,
        socialLinks: [
          {
            id: 'xss-1',
            platform: 'instagram',
            label: 'XSS',
            url: 'javascript:alert(1)',
            enabled: true,
            sortOrder: 0,
            placements: ['footer'],
          },
        ],
      },
    });
    expect(badSocialRes.statusCode).toBe(400);
  });

  it('R08 Seller Visibility & Privacy: strips hidden and vendor-disabled fields completely and blocks unsafe websiteUrl', async () => {
    // Reject javascript: URL
    const badWebsite = await app.inject({
      method: 'PATCH',
      url: '/api/vendor/visibility',
      headers: { cookie: vendorCookie },
      payload: { websiteUrl: 'javascript:alert(1)' },
    });
    expect(badWebsite.statusCode).toBe(400);
    expect(badWebsite.json().error.code).toBe('INVALID_WEBSITE_URL');

    // Vendor saves extended public fields with publicAddress disabled and contactEmail disabled (both vendor_choice)
    const vendorSave = await app.inject({
      method: 'PATCH',
      url: '/api/vendor/visibility',
      headers: { cookie: vendorCookie },
      payload: {
        publicRegion: 'منطقة الرياض - العليا',
        publicAddress: 'شارع التحلية مبنى 12',
        websiteUrl: 'https://dar-alnaseej.sa',
        workingHours: 'يومياً 9 ص - 10 م',
        storeSocialLinks: [{ platform: 'instagram', url: 'https://instagram.com/daralnaseej', label: 'إنستغرام' }],
        visibilityFlags: {
          publicRegion: true,
          publicAddress: false,
          websiteUrl: true,
          workingHours: true,
          storeSocialLinks: true,
          contactWhatsapp: true,
          contactEmail: false,
        },
      },
    });
    expect(vendorSave.statusCode).toBe(200);
    expect(vendorSave.json().previewStore.publicRegion).toBe('منطقة الرياض - العليا');
    expect('publicAddress' in vendorSave.json().previewStore).toBe(false);

    // Admin hides workingHours & ratingSummary globally, locks city always_public
    const adminPolicyRes = await app.inject({
      method: 'PUT',
      url: '/api/admin/vendor-visibility',
      headers: { cookie: adminCookie },
      payload: {
        policy: {
          workingHours: 'hidden',
          ratingSummary: 'hidden',
          city: 'always_public',
        },
      },
    });
    expect(adminPolicyRes.statusCode).toBe(200);

    // Vendor attempts to force workingHours=true or city=false — must NOT override Admin policy
    await app.inject({
      method: 'PATCH',
      url: '/api/vendor/visibility',
      headers: { cookie: vendorCookie },
      payload: {
        visibilityFlags: {
          workingHours: true,
          city: false,
        },
      },
    });

    // Public GET /stores/:slug completely strips hidden & disabled fields + exposes zero commercial profile fields
    const publicStoreRes = await app.inject({ method: 'GET', url: '/api/stores/dar-alnaseej' });
    expect(publicStoreRes.statusCode).toBe(200);
    const pubStore = publicStoreRes.json().store as Record<string, unknown>;
    expect(pubStore.publicRegion).toBe('منطقة الرياض - العليا');
    expect(pubStore.websiteUrl).toBe('https://dar-alnaseej.sa/');
    expect('publicAddress' in pubStore).toBe(false);
    expect('workingHours' in pubStore).toBe(false);
    expect('ratingAvg' in pubStore).toBe(false);
    expect('ratingCount' in pubStore).toBe(false);
    expect(pubStore.city).toBeTruthy();
    expect('commercialRegistrationNumber' in pubStore).toBe(false);
    expect('taxNumber' in pubStore).toBe(false);
    expect('ownerNationalId' in pubStore).toBe(false);

    // Public GET /products/:slug also honors visibility stripping on embedded store & inquiry channels
    const publicProdRes = await app.inject({ method: 'GET', url: '/api/products/bisht-hasawi-hand-embroidered' });
    expect(publicProdRes.statusCode).toBe(200);
    const prodBody = publicProdRes.json();
    const prodStore = prodBody.store as Record<string, unknown>;
    expect('publicAddress' in prodStore).toBe(false);
    expect('workingHours' in prodStore).toBe(false);
    const channels = (prodBody.inquiry?.channels ?? []) as Array<{ type: string }>;
    expect(channels.some((c) => c.type === 'email')).toBe(false);
  });
});
