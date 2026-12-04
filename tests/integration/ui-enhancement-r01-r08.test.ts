import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, cookieHeader, type Harness } from '../support/harness.js';
import { approveSubmittedProduct, bootstrapCatalogWorld, enableVendor } from '../support/fixtures.js';

let h: Harness;

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
});

afterAll(async () => {
  await h.close();
});

describe('UI Enhancement R01–R08 MariaDB Integration', () => {
  it('enforces reviews, wishlist filtering, policies/FAQ publishing, and strict seller visibility across roles', async () => {
    const world = await bootstrapCatalogWorld(h, {
      commerceMode: 'direct_contact',
      revenueMode: 'subscription',
      shippingEnabled: false,
      paymentMethods: [],
      commissionBps: null,
    });

    const vendor = await enableVendor(h, world.adminCookie, 'r08', 'heritage-store', world.cityId);

    const oldPayload = await h.app.inject({ method: 'POST', url: '/api/vendor/products', headers: { cookie: vendor.cookie },
      payload: { title: 'بشت حساوي ملكي', slug: 'royal-bisht-r08', categoryId: world.categoryId, priceMinor: 95000 } });
    expect(oldPayload.statusCode).toBe(400);
    expect(oldPayload.json().error).toMatchObject({ code: 'VALIDATION', details: expect.arrayContaining([expect.objectContaining({ path: 'variants' })]) });

    // Create and publish one product for heritage-store
    const prodCreate = await h.app.inject({
      method: 'POST',
      url: '/api/vendor/products',
      headers: { cookie: vendor.cookie },
      payload: {
        title: 'بشت حساوي ملكي',
        slug: 'royal-bisht-r08',
        description: 'وصف تفصيلي للمنتج التراثي عالي الجودة',
        categoryId: world.categoryId,
        productType: 'simple',
        showPrice: true,
        variants: [{ sku: 'ROYAL-BISHT-R08', priceMinor: 95000, stockOnHand: 3 }],
      },
    });
    expect(prodCreate.statusCode, prodCreate.body).toBe(201);
    const productId = prodCreate.json().product.id as string;

    const prodSubmit = await h.app.inject({
      method: 'POST',
      url: `/api/vendor/products/${productId}/publish`,
      headers: { cookie: vendor.cookie },
    });
    expect(prodSubmit.statusCode).toBe(200);
    await approveSubmittedProduct(h, world.adminCookie, productId);
    const lessExpensive = await h.app.inject({ method: 'POST', url: '/api/vendor/products', headers: { cookie: vendor.cookie }, payload: {
      title: 'بشت حساوي أساسي', slug: 'basic-bisht-r08', categoryId: world.categoryId,
      variants: [{ sku: 'BASIC-BISHT-R08', priceMinor: 35000, stockOnHand: 2 }],
    } });
    expect(lessExpensive.statusCode, lessExpensive.body).toBe(201);
    const basicId = lessExpensive.json().product.id;
    const basicSubmit = await h.app.inject({ method: 'POST', url: `/api/vendor/products/${basicId}/publish`, headers: { cookie: vendor.cookie } });
    expect(basicSubmit.statusCode, basicSubmit.body).toBe(200);
    await approveSubmittedProduct(h, world.adminCookie, basicId);
    const sorted = await h.app.inject({ method: 'GET', url: '/api/products?sort=price_asc&limit=1&offset=1' });
    expect(sorted.statusCode, sorted.body).toBe(200);
    expect(sorted.json().total).toBe(2);
    expect(sorted.json().items.map((item: { id: string }) => item.id)).toEqual([productId]);

    // Register buyer account
    const buyerReg = await h.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'buyer-r08@catalog.test',
        password: 'BuyerPassword1!',
        displayName: 'مشتري الاختبار',
      },
    });
    expect(buyerReg.statusCode).toBe(201);
    const buyerCookie = cookieHeader(buyerReg);

    // 1. Reviews lifecycle + moderation + self-review guard
    const selfReview = await h.app.inject({
      method: 'POST',
      url: `/api/products/${productId}/reviews`,
      headers: { cookie: vendor.cookie },
      payload: { rating: 5, title: 'ذاتي', comment: 'ممنوع' },
    });
    expect(selfReview.statusCode).toBe(403);

    const revCreate = await h.app.inject({
      method: 'POST',
      url: `/api/products/${productId}/reviews`,
      headers: { cookie: buyerCookie },
      payload: { rating: 5, title: 'ممتاز', comment: 'جودة رائعة وتفصيل متقن' },
    });
    expect(revCreate.statusCode).toBe(201);
    const reviewId = revCreate.json().review.id as string;

    const storeRev = await h.app.inject({
      method: 'POST',
      url: `/api/stores/${vendor.storeId}/reviews`,
      headers: { cookie: buyerCookie },
      payload: { rating: 4, title: 'متجر متعاون', comment: 'رد سريع' },
    });
    expect(storeRev.statusCode).toBe(201);

    const reportRes = await h.app.inject({
      method: 'POST',
      url: `/api/reviews/${reviewId}/report`,
      headers: { cookie: vendor.cookie },
      payload: { reason: 'ملاحظة فنية' },
    });
    expect(reportRes.statusCode).toBe(201);

    const hideRes = await h.app.inject({
      method: 'PATCH',
      url: `/api/admin/reviews/${reviewId}`,
      headers: { cookie: world.adminCookie },
      payload: { moderationStatus: 'hidden' },
    });
    expect(hideRes.statusCode).toBe(200);

    const pubProdReviews = await h.app.inject({
      method: 'GET',
      url: `/api/products/${productId}/reviews`,
    });
    expect(pubProdReviews.json().summary.count).toBe(0);
    expect(pubProdReviews.json().summary.avg).toBeNull();

    // 2. Wishlist persistence & sync
    const syncRes = await h.app.inject({
      method: 'POST',
      url: '/api/wishlist/sync',
      headers: { cookie: buyerCookie },
      payload: { productIds: [productId, 'does-not-exist'] },
    });
    expect(syncRes.statusCode).toBe(200);
    expect(syncRes.json().total).toBe(1);
    expect(syncRes.json().productIds).toEqual([productId]);

    // 3. Policies & FAQs
    const policiesRes = await h.app.inject({ method: 'GET', url: '/api/policies' });
    expect(policiesRes.statusCode).toBe(200);
    expect(policiesRes.json().policies).toEqual([]);

    const faqsSellerRes = await h.app.inject({ method: 'GET', url: '/api/faqs?audience=seller' });
    expect(faqsSellerRes.statusCode).toBe(200);
    expect((faqsSellerRes.json().faqs as Array<{ audience: string }>).every((f) => f.audience === 'seller' || f.audience === 'all')).toBe(true);

    // 4. Seller Visibility Policy Matrix & API stripping
    const adminVisRes = await h.app.inject({
      method: 'PUT',
      url: '/api/admin/vendor-visibility',
      headers: { cookie: world.adminCookie },
      payload: {
        policy: {
          publicAddress: 'hidden',
          workingHours: 'vendor_choice',
          publicRegion: 'vendor_choice',
          websiteUrl: 'vendor_choice',
          contactPhone: 'hidden',
        },
      },
    });
    expect(adminVisRes.statusCode).toBe(200);
    const vendorPolicy = await h.app.inject({ method: 'PUT', url: '/api/admin/vendor-visibility', headers: { cookie: vendor.cookie }, payload: { policy: { contactPhone: 'always_public' } } });
    expect(vendorPolicy.statusCode).toBe(403);
    const contact = await h.app.inject({ method: 'PATCH', url: '/api/vendor/store', headers: { cookie: vendor.cookie },
      payload: { contactChannels: [{ type: 'phone', value: '+966500000123' }] } });
    expect(contact.statusCode, contact.body).toBe(200);

    const vendorVisRes = await h.app.inject({
      method: 'PATCH',
      url: '/api/vendor/visibility',
      headers: { cookie: vendor.cookie },
      payload: {
        publicRegion: 'الرياض - المربع',
        publicAddress: 'عنوان خاص لا يجب ظهوره',
        websiteUrl: 'https://heritage-store.example.com',
        workingHours: '10 ص - 9 م',
        visibilityFlags: {
          publicAddress: true, // locked hidden by admin
          publicRegion: true,
          workingHours: false, // vendor chose hidden
          websiteUrl: true,
        },
      },
    });
    expect(vendorVisRes.statusCode).toBe(200);

    const publicStore = await h.app.inject({
      method: 'GET',
      url: '/api/stores/heritage-store',
    });
    expect(publicStore.statusCode).toBe(200);
    const storeJson = publicStore.json().store as Record<string, unknown>;
    expect(storeJson.publicRegion).toBe('الرياض - المربع');
    expect(storeJson.websiteUrl).toBe('https://heritage-store.example.com/');
    expect('publicAddress' in storeJson).toBe(false);
    expect('workingHours' in storeJson).toBe(false);

    const publicProd = await h.app.inject({
      method: 'GET',
      url: '/api/products/royal-bisht-r08',
    });
    expect(publicProd.statusCode).toBe(200);
    const embeddedStore = publicProd.json().store as Record<string, unknown>;
    expect('publicAddress' in embeddedStore).toBe(false);
    expect('workingHours' in embeddedStore).toBe(false);
    for (const url of ['/api/products', '/api/products?q=royal-bisht-r08', '/api/stores', '/api/wishlist']) {
      const result = await h.app.inject({ method: 'GET', url, headers: { cookie: buyerCookie } });
      expect(result.statusCode, result.body).toBe(200);
      expect(result.body).not.toContain('966500000123');
      expect(result.body).not.toMatch(/ownerUserId|passwordHash|commercialRegistration|bankAccount/);
    }
    const hiddenChannel = await h.app.inject({ method: 'POST', url: '/api/inquiries/started', payload: { productId, channelType: 'phone' } });
    expect(hiddenChannel.statusCode).toBe(400);
    expect(hiddenChannel.json().error.code).toBe('CHANNEL_NOT_AVAILABLE');

    const requireSub = await h.app.inject({ method: 'PATCH', url: '/api/admin/subscriptions/registration-settings',
      headers: { cookie: world.adminCookie }, payload: { requireActiveSubscription: true } });
    expect(requireSub.statusCode, requireSub.body).toBe(200);
    for (const url of [`/api/products/${productId}/reviews`, `/api/stores/${vendor.storeId}/reviews`, '/api/stores/heritage-store']) {
      const response = await h.app.inject({ method: 'GET', url });
      expect(response.statusCode, response.body).toBe(404);
    }
    const blockedWishlist = await h.app.inject({ method: 'GET', url: '/api/wishlist', headers: { cookie: buyerCookie } });
    expect(blockedWishlist.json().productIds).toEqual([]);
    const blockedGuest = await h.app.inject({ method: 'GET', url: `/api/wishlist/guest-items?id=${productId}` });
    expect(blockedGuest.statusCode, blockedGuest.body).toBe(200);
    expect(blockedGuest.json().productIds).toEqual([]);
  });
});
