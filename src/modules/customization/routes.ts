import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { auditIp, writeAudit } from '../../server/audit.js';
import { requireRole } from '../../server/auth.js';
import { badRequest, notFound, conflict } from '../../shared/errors.js';
import { parse } from '../../shared/validate.js';
import { categories, storefrontCustomizationRevisions, storefrontCustomizationState } from '../../db/schema.mysql.js';
import { customizationDocumentSchema, DEFAULT_CUSTOMIZATION, parseCustomizationDocument, type CustomizationDocument } from './document.js';
import { resolveUploadPath, uploadKey } from '../../server/uploads.js';

const STATE_ID = 1;

type Revision = typeof storefrontCustomizationRevisions.$inferSelect;

async function ensureState(tx: any, actorUserId: string): Promise<typeof storefrontCustomizationState.$inferSelect> {
  await tx.execute(sql`INSERT IGNORE INTO storefront_customization_state (id, updated_at) VALUES (1, CURRENT_TIMESTAMP(3))`);
  let [state] = await tx.select().from(storefrontCustomizationState).where(eq(storefrontCustomizationState.id, STATE_ID)).for('update');
  if (!state) throw new Error('storefront customization state could not be initialized');
  if (!state.draftRevisionId && !state.publishedRevisionId) {
    const id = randomUUID();
    await tx.insert(storefrontCustomizationRevisions).values({
      id, revision: 1, status: 'draft', document: DEFAULT_CUSTOMIZATION,
      createdBy: actorUserId,
    });
    await tx.update(storefrontCustomizationState).set({ draftRevisionId: id, updatedAt: new Date() }).where(eq(storefrontCustomizationState.id, STATE_ID));
    [state] = await tx.select().from(storefrontCustomizationState).where(eq(storefrontCustomizationState.id, STATE_ID)).limit(1);
  }
  return state!;
}

async function nextRevision(tx: any): Promise<number> {
  const [latest] = await tx.select({ revision: storefrontCustomizationRevisions.revision })
    .from(storefrontCustomizationRevisions).orderBy(desc(storefrontCustomizationRevisions.revision)).limit(1);
  return (latest?.revision ?? 0) + 1;
}

async function revisionById(db: any, id: string): Promise<Revision | undefined> {
  const [revision] = await db.select().from(storefrontCustomizationRevisions).where(eq(storefrontCustomizationRevisions.id, id)).limit(1);
  return revision;
}

function documentOf(revision: Revision | undefined): CustomizationDocument | null {
  return revision ? parseCustomizationDocument(revision.document) : null;
}

async function validateReferences(db: any, document: CustomizationDocument): Promise<void> {
  const categoryIds = [...new Set(document.sections.flatMap((section) => section.type === 'category-grid' || section.type === 'category-carousel'
    ? section.categoryIds
    : section.type === 'product-carousel' && section.categoryId ? [section.categoryId] : []))];
  if (categoryIds.length) {
    const found = await db.select({ id: categories.id }).from(categories).where(inArray(categories.id, categoryIds));
    if (found.length !== categoryIds.length) throw badRequest('CUSTOMIZATION_CATEGORY_NOT_FOUND', 'one or more selected categories no longer exist');
  }
  const imageRefs = [document.brandIdentity.logoPath, document.brandIdentity.iconPath, document.aboutPage.coverImage, ...document.sections.flatMap((section) => {
    if (section.type === 'hero') return [...(section.image ? [section.image] : []), ...section.mediaItems.flatMap((item) => [item.path, ...(item.type === 'video' && item.poster ? [item.poster] : [])])];
    if (section.type === 'banner-carousel') return section.slides.flatMap((slide) => slide.image ? [slide.image] : []);
    return section.type === 'promo-banner' && section.image ? [section.image] : [];
  })].filter((mediaPath): mediaPath is string => Boolean(mediaPath));
  for (const imageRef of imageRefs) {
    try { await fs.access(resolveUploadPath(imageRef.slice(1))); }
    catch { throw badRequest('CUSTOMIZATION_IMAGE_NOT_FOUND', 'one or more selected images are unavailable'); }
  }
}

async function saveCustomizationImage(req: FastifyRequest): Promise<string> {
  let part: Awaited<ReturnType<typeof req.file>>;
  try { part = await req.file({ limits: { fileSize: 5 * 1024 * 1024, files: 1 } }); }
  catch { throw badRequest('UPLOAD_FAILED', 'could not read image upload'); }
  if (!part) throw badRequest('NO_FILE', 'multipart field "file" is required');
  const extensions: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };
  const ext = extensions[part.mimetype];
  if (!ext) throw badRequest('UNSUPPORTED_IMAGE', 'only PNG, JPEG and WebP images are accepted');
  let buffer: Buffer;
  try { buffer = await part.toBuffer(); }
  catch { throw badRequest('IMAGE_TOO_LARGE', 'image exceeds 5 MB'); }
  const validPng = part.mimetype === 'image/png' && buffer.length > 8 && buffer.subarray(0, 4).toString('hex') === '89504e47';
  const validJpeg = part.mimetype === 'image/jpeg' && buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const validWebp = part.mimetype === 'image/webp' && buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (part.file.truncated || buffer.length === 0 || !(validPng || validJpeg || validWebp)) throw badRequest('IMAGE_CONTENT_MISMATCH', 'file content does not match its declared image type');
  const relativePath = uploadKey('storefront', `${randomUUID()}${ext}`);
  await fs.mkdir(path.dirname(resolveUploadPath(relativePath)), { recursive: true });
  await fs.writeFile(resolveUploadPath(relativePath), buffer, { flag: 'wx' });
  return `/${relativePath}`;
}

async function saveCustomizationVideo(req: FastifyRequest): Promise<string> {
  let part: Awaited<ReturnType<typeof req.file>>;
  try { part = await req.file({ limits: { fileSize: 40 * 1024 * 1024, files: 1 } }); }
  catch { throw badRequest('UPLOAD_FAILED', 'could not read video upload'); }
  if (!part) throw badRequest('NO_FILE', 'multipart field "file" is required');
  const extensions: Record<string, string> = { 'video/mp4': '.mp4', 'video/webm': '.webm' };
  const ext = extensions[part.mimetype];
  if (!ext) throw badRequest('UNSUPPORTED_VIDEO', 'only MP4 and WebM videos are accepted');
  let buffer: Buffer;
  try { buffer = await part.toBuffer(); }
  catch { throw badRequest('VIDEO_TOO_LARGE', 'video exceeds 40 MB'); }
  const isMp4 = part.mimetype === 'video/mp4' && buffer.length > 12 && buffer.toString('ascii', 4, 8) === 'ftyp' && buffer.readUInt32BE(0) <= buffer.length;
  const isWebm = part.mimetype === 'video/webm' && buffer.length > 4 && buffer.subarray(0, 4).toString('hex') === '1a45dfa3';
  if (part.file.truncated || buffer.length === 0 || !(isMp4 || isWebm)) throw badRequest('VIDEO_CONTENT_MISMATCH', 'file content does not match its declared video type');
  const relativePath = uploadKey('storefront', `${randomUUID()}${ext}`);
  await fs.mkdir(path.dirname(resolveUploadPath(relativePath)), { recursive: true });
  await fs.writeFile(resolveUploadPath(relativePath), buffer, { flag: 'wx' });
  return `/${relativePath}`;
}

export function registerCustomizationRoutes(app: FastifyInstance): void {
  app.post('/admin/storefront-customization/media', async (req) => {
    const auth = requireRole(req, 'admin');
    const imagePath = await saveCustomizationImage(req);
    try {
      await writeAudit(app.db, { actorUserId: auth.user.id, action: 'storefront_customization.media_uploaded', entity: 'storefront_customization_media', entityId: imagePath, ip: auditIp(req) });
    } catch (error) {
      await fs.rm(resolveUploadPath(imagePath.slice(1)), { force: true });
      throw error;
    }
    return { imagePath };
  });

  app.post('/admin/storefront-customization/media/video', async (req) => {
    const auth = requireRole(req, 'admin');
    const videoPath = await saveCustomizationVideo(req);
    try {
      await writeAudit(app.db, { actorUserId: auth.user.id, action: 'storefront_customization.video_uploaded', entity: 'storefront_customization_media', entityId: videoPath, ip: auditIp(req) });
    } catch (error) {
      await fs.rm(resolveUploadPath(videoPath.slice(1)), { force: true });
      throw error;
    }
    return { videoPath };
  });

  app.get('/admin/storefront-customization', async (req) => {
    const auth = requireRole(req, 'admin');
    return app.db.transaction(async (tx) => {
      const state = await ensureState(tx, auth.user.id);
      const ids = [state.draftRevisionId, state.publishedRevisionId].filter((id): id is string => Boolean(id));
      const revisions = ids.length ? await tx.select().from(storefrontCustomizationRevisions).where(inArray(storefrontCustomizationRevisions.id, ids)) : [];
      const byId = new Map(revisions.map((revision: Revision) => [revision.id, revision]));
      const history = await tx.select().from(storefrontCustomizationRevisions)
        .where(and(inArray(storefrontCustomizationRevisions.status, ['published', 'previous']), isNotNull(storefrontCustomizationRevisions.publishedAt)))
        .orderBy(desc(storefrontCustomizationRevisions.revision)).limit(20);
      return {
        draft: documentOf(byId.get(state.draftRevisionId ?? '')),
        draftRevision: byId.get(state.draftRevisionId ?? '')?.revision ?? null,
        published: documentOf(byId.get(state.publishedRevisionId ?? '')),
        publishedRevision: byId.get(state.publishedRevisionId ?? '')?.revision ?? null,
        history: history.map((revision: Revision) => ({ id: revision.id, revision: revision.revision, status: revision.status, createdAt: revision.createdAt.toISOString(), publishedAt: revision.publishedAt?.toISOString() ?? null })),
      };
    });
  });

  app.put('/admin/storefront-customization/draft', async (req) => {
    const auth = requireRole(req, 'admin');
    const document = parse(customizationDocumentSchema, req.body);
    return app.db.transaction(async (tx) => {
      await validateReferences(tx, document);
      const state = await ensureState(tx, auth.user.id);
      if (state.draftRevisionId) { 
        await tx.update(storefrontCustomizationRevisions).set({ status: 'previous' }).where(and(eq(storefrontCustomizationRevisions.id, state.draftRevisionId), eq(storefrontCustomizationRevisions.status, 'draft')));
      }
      const revisionId = randomUUID();
      const revision = await nextRevision(tx);
      await tx.insert(storefrontCustomizationRevisions).values({ id: revisionId, revision, status: 'draft', document, createdBy: auth.user.id });
      await tx.update(storefrontCustomizationState).set({ draftRevisionId: revisionId, updatedAt: new Date() }).where(eq(storefrontCustomizationState.id, STATE_ID));
      await writeAudit(tx, { actorUserId: auth.user.id, action: 'storefront_customization.draft_saved', entity: 'storefront_customization_revision', entityId: revisionId, details: { revision }, ip: auditIp(req) });
      return { draft: document, draftRevision: revision };
    });
  });

  app.post('/admin/storefront-customization/publish', async (req) => {
    const auth = requireRole(req, 'admin');
    return app.db.transaction(async (tx) => {
      const state = await ensureState(tx, auth.user.id);
      if (!state.draftRevisionId) throw conflict('NO_CUSTOMIZATION_DRAFT', 'save a draft before publishing');
      const draft = await revisionById(tx, state.draftRevisionId);
      if (!draft || draft.status !== 'draft') throw conflict('CUSTOMIZATION_DRAFT_STALE', 'draft is no longer available');
      await validateReferences(tx, parseCustomizationDocument(draft.document));
      if (state.publishedRevisionId) {
        await tx.update(storefrontCustomizationRevisions).set({ status: 'previous' }).where(and(eq(storefrontCustomizationRevisions.id, state.publishedRevisionId), eq(storefrontCustomizationRevisions.status, 'published')));
      }
      await tx.update(storefrontCustomizationRevisions).set({ status: 'published', publishedAt: new Date() }).where(eq(storefrontCustomizationRevisions.id, draft.id));
      await tx.update(storefrontCustomizationState).set({ publishedRevisionId: draft.id, draftRevisionId: null, updatedAt: new Date() }).where(eq(storefrontCustomizationState.id, STATE_ID));
      await writeAudit(tx, { actorUserId: auth.user.id, action: 'storefront_customization.published', entity: 'storefront_customization_revision', entityId: draft.id, details: { revision: draft.revision }, ip: auditIp(req) });
      return { publishedRevision: draft.revision, published: parseCustomizationDocument(draft.document) };
    });
  });

  app.post('/admin/storefront-customization/restore/:revisionId', async (req) => {
    const auth = requireRole(req, 'admin');
    const { revisionId } = req.params as { revisionId: string };
    return app.db.transaction(async (tx) => {
      const state = await ensureState(tx, auth.user.id);
      const [source] = await tx.select().from(storefrontCustomizationRevisions).where(eq(storefrontCustomizationRevisions.id, revisionId)).limit(1);
      if (!source || !source.publishedAt || !['published', 'previous'].includes(source.status)) throw notFound('CUSTOMIZATION_REVISION_NOT_FOUND', 'published revision not found');
      if (state.draftRevisionId) {
        await tx.update(storefrontCustomizationRevisions).set({ status: 'previous' }).where(and(eq(storefrontCustomizationRevisions.id, state.draftRevisionId), eq(storefrontCustomizationRevisions.status, 'draft')));
      }
      const id = randomUUID();
      const revision = await nextRevision(tx);
      const document = parseCustomizationDocument(source.document);
      await validateReferences(tx, document);
      await tx.insert(storefrontCustomizationRevisions).values({ id, revision, status: 'draft', document, createdBy: auth.user.id });
      await tx.update(storefrontCustomizationState).set({ draftRevisionId: id, updatedAt: new Date() }).where(eq(storefrontCustomizationState.id, STATE_ID));
      await writeAudit(tx, { actorUserId: auth.user.id, action: 'storefront_customization.restored_to_draft', entity: 'storefront_customization_revision', entityId: id, details: { sourceRevision: source.revision, revision }, ip: auditIp(req) });
      return { draft: document, draftRevision: revision, restoredFromRevision: source.revision };
    });
  });

  app.get('/storefront/customization', async (_req, reply) => {
    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    reply.header('Pragma', 'no-cache');
    reply.header('Expires', '0');
    const [state] = await app.db.select().from(storefrontCustomizationState).where(eq(storefrontCustomizationState.id, STATE_ID)).limit(1);
    const published = state?.publishedRevisionId ? await revisionById(app.db, state.publishedRevisionId) : undefined;
    return {
      customization: documentOf(published) ?? DEFAULT_CUSTOMIZATION,
      publishedRevision: published?.revision ?? null,
    };
  });
}
