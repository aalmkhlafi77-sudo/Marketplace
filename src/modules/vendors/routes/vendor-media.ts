import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { stores } from '../../../db/schema.mysql.js';
import { conflict, notFound, badRequest } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { resolveUploadPath, uploadKey } from '../../../server/uploads.js';
import { updateAndFetch } from '../../../server/mysql-queries.js';
import { assertCanMutateCatalog } from '../../subscriptions/lifecycle.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};
const mediaQuery = z.object({ kind: z.enum(['logo', 'cover']) });

function imageMatches(mime: string, bytes: Buffer): boolean {
  if (mime === 'image/png') return bytes.length > 8 && bytes.subarray(0, 4).toString('hex') === '89504e47';
  if (mime === 'image/jpeg') return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === 'image/webp') return bytes.length > 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  return false;
}

async function loadOwnStore(app: FastifyInstance, ownerUserId: string) {
  const rows = await app.db.select().from(stores).where(eq(stores.ownerUserId, ownerUserId)).limit(1);
  if (!rows[0]) throw notFound('STORE_NOT_FOUND', 'no store for this account');
  return rows[0];
}

export function registerVendorMediaRoutes(app: FastifyInstance): void {
  app.post('/vendor/store/media', async (req: FastifyRequest<{ Querystring: { kind: string } }>) => {
    const auth = requireRole(req, 'vendor');
    const store = await loadOwnStore(app, auth.user.id);
    if (store.status === 'disabled') throw conflict('STORE_DISABLED', 'disabled stores cannot change media');
    await assertCanMutateCatalog(app.db, store.id, 'store_edit');
    const { kind } = parse(mediaQuery, req.query);

    let part: Awaited<ReturnType<typeof req.file>>;
    try { part = await req.file({ limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }); }
    catch { throw badRequest('UPLOAD_FAILED', 'could not read uploaded image'); }
    if (!part) throw badRequest('NO_FILE', 'multipart field "file" is required');
    const extension = ALLOWED_TYPES[part.mimetype];
    if (!extension) throw badRequest('UNSUPPORTED_IMAGE', 'only PNG, JPEG and WebP images are accepted');
    let bytes: Buffer;
    try { bytes = await part.toBuffer(); }
    catch { throw badRequest('IMAGE_TOO_LARGE', `image exceeds ${MAX_IMAGE_BYTES} bytes`); }
    if (part.file.truncated || !imageMatches(part.mimetype, bytes)) throw badRequest('IMAGE_CONTENT_MISMATCH', 'file content does not match its declared image type');

    const relativePath = uploadKey('stores', `${randomUUID()}${extension}`);
    const absolutePath = resolveUploadPath(relativePath);
    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.writeFile(absolutePath, bytes, { flag: 'wx' });
    const field = kind === 'logo' ? 'logoPath' : 'coverPath';
    const previousPath = store[field];
    try {
      const [updated] = await updateAndFetch(app.db, stores, { [field]: relativePath, updatedAt: new Date() }, eq(stores.id, store.id));
      if (!updated) throw notFound('STORE_NOT_FOUND', 'store no longer exists');
      await writeAudit(app.db, {
        actorUserId: auth.user.id,
        action: `store.${kind}_updated`,
        entity: 'store',
        entityId: store.id,
        details: { path: relativePath, sha256: createHash('sha256').update(bytes).digest('hex'), byteSize: bytes.length },
        ip: auditIp(req),
      });
      if (previousPath) {
        try { await fs.rm(resolveUploadPath(previousPath), { force: true }); }
        catch (error) { req.log.warn({ error, previousPath }, 'old store image cleanup failed'); }
      }
    } catch (error) {
      await fs.rm(absolutePath, { force: true }).catch(() => undefined);
      throw error;
    }
    return { media: { kind, path: relativePath }, store: { id: store.id, slug: store.slug } };
  });
}
