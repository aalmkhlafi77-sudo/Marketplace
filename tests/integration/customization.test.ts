import fs from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditLog } from '../../src/db/schema.mysql.js';
import { eq } from 'drizzle-orm';
import { createHarness, type Harness } from '../support/harness.js';
import { foundProfile } from '../support/fixtures.js';
import { customizationDocumentSchema, DEFAULT_CUSTOMIZATION } from '../../src/modules/customization/document.js';
import { resolveUploadPath } from '../../src/server/uploads.js';
import { multipartFile, PNG_BYTES } from '../support/fixtures.js';

let h: Harness;
let adminCookie: string;
const headers = () => ({ cookie: adminCookie });
const heroId = '2c63701d-1e29-49b4-bd4e-485b3d31a0d7';
const retainedMediaPaths: string[] = [];

beforeAll(async () => {
  h = await createHarness();
  await h.reset();
  adminCookie = await foundProfile(h, { commerceMode: 'direct_contact', revenueMode: 'subscription', shippingEnabled: false, paymentMethods: [], commissionBps: null });
});

afterAll(async () => {
  for (const mediaPath of retainedMediaPaths) await fs.rm(resolveUploadPath(mediaPath.slice(1)), { force: true });
  await h.close();
});

describe('persistent storefront customization revisions', () => {
  it('stores authorized image uploads under UPLOAD_ROOT and returns only a managed media path', async () => {
    const upload = multipartFile('file', 'hero.png', 'image/png', PNG_BYTES);
    const unauthorized = await h.app.inject({ method: 'POST', url: '/api/admin/storefront-customization/media', headers: upload.headers, payload: upload.payload });
    expect(unauthorized.statusCode).toBe(401);
    const response = await h.app.inject({ method: 'POST', url: '/api/admin/storefront-customization/media', headers: { ...upload.headers, cookie: adminCookie }, payload: upload.payload });
    expect(response.statusCode).toBe(200);
    const imagePath = response.json().imagePath as string;
    expect(imagePath).toMatch(/^\/uploads\/storefront\/[a-f0-9-]+\.png$/);
    const storedPath = resolveUploadPath(imagePath.slice(1));
    expect(await fs.readFile(storedPath)).toEqual(PNG_BYTES);
    await fs.rm(storedPath, { force: true });
  });

  it('stores validated MP4 hero media persistently under UPLOAD_ROOT and rejects mismatched signatures', async () => {
    const mp4Bytes = Buffer.alloc(24);
    mp4Bytes.writeUInt32BE(mp4Bytes.length, 0); mp4Bytes.write('ftyp', 4, 'ascii'); mp4Bytes.write('isom', 8, 'ascii');
    const upload = multipartFile('file', 'hero.mp4', 'video/mp4', mp4Bytes);
    const unauthorized = await h.app.inject({ method: 'POST', url: '/api/admin/storefront-customization/media/video', headers: upload.headers, payload: upload.payload });
    expect(unauthorized.statusCode).toBe(401);
    const response = await h.app.inject({ method: 'POST', url: '/api/admin/storefront-customization/media/video', headers: { ...upload.headers, cookie: adminCookie }, payload: upload.payload });
    expect(response.statusCode).toBe(200);
    const videoPath = response.json().videoPath as string;
    expect(videoPath).toMatch(/^\/uploads\/storefront\/[a-f0-9-]+\.mp4$/);
    const storedPath = resolveUploadPath(videoPath.slice(1));
    expect(await fs.readFile(storedPath)).toEqual(mp4Bytes);
    const forged = multipartFile('file', 'fake.mp4', 'video/mp4', Buffer.from('not an mp4 container'));
    expect((await h.app.inject({ method: 'POST', url: '/api/admin/storefront-customization/media/video', headers: { ...forged.headers, cookie: adminCookie }, payload: forged.payload })).statusCode).toBe(400);
    await fs.rm(storedPath, { force: true });
  });

  it('requires administrator authorization and returns a safe default without unpublished data', async () => {
    expect((await h.app.inject({ method: 'GET', url: '/api/admin/storefront-customization' })).statusCode).toBe(401);
    expect((await h.app.inject({ method: 'PUT', url: '/api/admin/storefront-customization/draft', payload: DEFAULT_CUSTOMIZATION })).statusCode).toBe(401);
    const publicResult = await h.app.inject({ method: 'GET', url: '/api/storefront/customization' });
    expect(publicResult.statusCode).toBe(200);
    expect(publicResult.headers['cache-control']).toContain('no-store');
    expect(publicResult.json().customization).toEqual(DEFAULT_CUSTOMIZATION);
    expect(publicResult.json().publishedRevision).toBeNull();
  });

  it('validates a typed draft, keeps it private until publish, and restores history as a new draft', async () => {
    const initial = await h.app.inject({ method: 'GET', url: '/api/admin/storefront-customization', headers: headers() });
    expect(initial.statusCode).toBe(200);
    expect(initial.json().draft).toEqual(DEFAULT_CUSTOMIZATION);

    const invalid = await h.app.inject({
      method: 'PUT', url: '/api/admin/storefront-customization/draft', headers: headers(),
      payload: { ...DEFAULT_CUSTOMIZATION, tokens: { ...DEFAULT_CUSTOMIZATION.tokens, brand: 'url(javascript:alert(1))' } },
    });
    expect(invalid.statusCode).toBe(400);
    const missingCategory = await h.app.inject({
      method: 'PUT', url: '/api/admin/storefront-customization/draft', headers: headers(),
      payload: { ...DEFAULT_CUSTOMIZATION, sections: [{ id: heroId, type: 'category-grid', title: 'تصنيفات', enabled: true, categoryIds: ['9b76f287-49dd-4a7a-aec2-9055411c93dc'] }] },
    });
    expect(missingCategory.statusCode).toBe(400);

    const videoBytes = Buffer.alloc(24);
    videoBytes.writeUInt32BE(videoBytes.length, 0); videoBytes.write('ftyp', 4, 'ascii'); videoBytes.write('isom', 8, 'ascii');
    const videoUpload = multipartFile('file', 'campaign.mp4', 'video/mp4', videoBytes);
    const uploadedVideo = await h.app.inject({ method: 'POST', url: '/api/admin/storefront-customization/media/video', headers: { ...videoUpload.headers, cookie: adminCookie }, payload: videoUpload.payload });
    expect(uploadedVideo.statusCode).toBe(200);
    const heroVideoPath = uploadedVideo.json().videoPath as string;
    retainedMediaPaths.push(heroVideoPath);

    const firstDocument = {
      ...DEFAULT_CUSTOMIZATION,
      brandIdentity: { ...DEFAULT_CUSTOMIZATION.brandIdentity, headerBackground: '#ffffff', headerScrolledBackground: '#183f33', headerOpacity: 84, headerScrolledOpacity: 100, headerForeground: 'dark', headerScrolledForeground: 'light', headerPosition: 'sticky', headerZIndex: '50' },
      tokens: { ...DEFAULT_CUSTOMIZATION.tokens, brand: '#35694f' },
      contact: { whatsappTemplate: 'استفسار عن {{productTitle}} — {{variant}} — {{productUrl}}' },
      sections: [
        { id: heroId, enabled: true, title: 'اكتشف الجديد', type: 'hero', body: 'تسوق من المتاجر المحلية', image: null, mediaItems: [{ type: 'video', path: heroVideoPath, alt: 'عرض المتجر' }], heroMode: 'carousel', intervalSeconds: 5, actionLabel: 'تصفح المنتجات', actionPath: '/products' },
        { id: 'd8896fc8-d335-4e87-8fd4-c8a4c39a462c', enabled: true, title: 'حملة مجدولة', type: 'promo-banner', body: 'نافذة زمنية لحملة فعلية', image: null, actionLabel: 'اكتشف', actionPath: '/products', startsAt: '2027-01-10T12:00:00.000Z', endsAt: '2027-01-20T12:00:00.000Z' },
      ],
    };
    const normalizedFirstDocument = customizationDocumentSchema.parse(firstDocument);
    const saved = await h.app.inject({ method: 'PUT', url: '/api/admin/storefront-customization/draft', headers: headers(), payload: firstDocument });
    expect(saved.statusCode).toBe(200);
    const revision = saved.json().draftRevision as number;
    expect((await h.app.inject({ method: 'GET', url: '/api/storefront/customization' })).json().customization).toEqual(DEFAULT_CUSTOMIZATION);

    const published = await h.app.inject({ method: 'POST', url: '/api/admin/storefront-customization/publish', headers: headers() });
    expect(published.statusCode).toBe(200);
    expect(published.json().published).toEqual(normalizedFirstDocument);
    const publicPublished = await h.app.inject({ method: 'GET', url: '/api/storefront/customization' });
    expect(publicPublished.headers['cache-control']).toContain('no-store');
    expect(publicPublished.json().customization).toEqual(normalizedFirstDocument);
    expect(publicPublished.json().publishedRevision).toBe(revision);
    expect(publicPublished.json().customization.contact.whatsappTemplate).toBe(firstDocument.contact.whatsappTemplate);

    const secondDocument = { ...firstDocument, tokens: { ...firstDocument.tokens, brand: '#72513c' } };
    expect((await h.app.inject({ method: 'PUT', url: '/api/admin/storefront-customization/draft', headers: headers(), payload: secondDocument })).statusCode).toBe(200);
    const adminState = await h.app.inject({ method: 'GET', url: '/api/admin/storefront-customization', headers: headers() });
    expect(adminState.json().draft.tokens.brand).toBe('#72513c');
    expect(adminState.json().published.tokens.brand).toBe('#35694f');
    const publishedHistory = adminState.json().history.find((item: { revision: number }) => item.revision === revision);
    expect(publishedHistory).toBeTruthy();

    const restored = await h.app.inject({
      method: 'POST', url: `/api/admin/storefront-customization/restore/${publishedHistory.id}`, headers: headers(),
    });
    expect(restored.statusCode).toBe(200);
    expect(restored.json().draft.tokens.brand).toBe('#35694f');
    expect(restored.json().draftRevision).toBeGreaterThan(adminState.json().draftRevision);
    expect((await h.app.inject({ method: 'GET', url: '/api/storefront/customization' })).json().customization.tokens.brand).toBe('#35694f');

    const actions = await h.app.db.select({ action: auditLog.action }).from(auditLog).where(eq(auditLog.entity, 'storefront_customization_revision'));
    expect(actions.map((row) => row.action)).toEqual(expect.arrayContaining([
      'storefront_customization.draft_saved', 'storefront_customization.published', 'storefront_customization.restored_to_draft',
    ]));
  });
});
