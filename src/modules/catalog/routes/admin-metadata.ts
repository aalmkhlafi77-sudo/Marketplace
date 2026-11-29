import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { asc, count, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  brands,
  catalogAttributes,
  categories,
  measurementUnits,
  productAttributeValues,
} from '../../../db/schema.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { requireRole } from '../../../server/auth.js';
import { isUniqueViolation } from '../../../server/pg-errors.js';

const slug = z.string().trim().min(2).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const brandInput = z.object({ name: z.string().trim().min(1).max(100), slug, logoPath: z.string().max(300).nullish() });
const unitInput = z.object({
  name: z.string().trim().min(1).max(80),
  slug,
  symbol: z.string().trim().min(1).max(24),
});
const attributeFields = z.object({
  name: z.string().trim().min(1).max(100),
  slug,
  valueType: z.enum(['text', 'number', 'boolean', 'select']),
  options: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
});
const attributeInput = attributeFields.superRefine((value, ctx) => {
  if (value.valueType === 'select' && value.options.length === 0) {
    ctx.addIssue({ code: 'custom', path: ['options'], message: 'Select attributes need at least one option.' });
  }
  if (value.valueType !== 'select' && value.options.length > 0) {
    ctx.addIssue({ code: 'custom', path: ['options'], message: 'Only select attributes accept options.' });
  }
  if (new Set(value.options).size !== value.options.length) {
    ctx.addIssue({ code: 'custom', path: ['options'], message: 'Options must be unique.' });
  }
});

const attributePatchInput = attributeFields.partial();

const imageTypes: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

async function saveImage(req: FastifyRequest, folder: 'categories' | 'brands') {
  let part: Awaited<ReturnType<typeof req.file>>;
  try {
    part = await req.file({ limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
  } catch {
    throw badRequest('UPLOAD_FAILED', 'could not read image upload');
  }
  if (!part) throw badRequest('NO_FILE', 'multipart field "file" is required');
  const ext = imageTypes[part.mimetype];
  if (!ext) throw badRequest('UNSUPPORTED_IMAGE', 'only PNG, JPEG and WebP images are accepted');
  let buffer: Buffer;
  try {
    buffer = await part.toBuffer();
  } catch {
    throw badRequest('IMAGE_TOO_LARGE', 'image exceeds 5 MB');
  }
  const png = part.mimetype === 'image/png' && buffer.length > 8 && buffer.subarray(0, 4).toString('hex') === '89504e47';
  const jpeg = part.mimetype === 'image/jpeg' && buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const webp = part.mimetype === 'image/webp' && buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (part.file.truncated || buffer.length === 0 || !(png || jpeg || webp)) {
    throw badRequest('IMAGE_CONTENT_MISMATCH', 'file content does not match its declared image type');
  }
  await fs.mkdir(path.resolve('uploads', folder), { recursive: true });
  const filename = `${randomUUID()}${ext}`;
  const relativePath = path.posix.join('uploads', folder, filename);
  await fs.writeFile(path.resolve(relativePath), buffer, { flag: 'wx' });
  return { path: relativePath, mimeType: part.mimetype, byteSize: buffer.length, sha256: createHash('sha256').update(buffer).digest('hex') };
}

async function removeManagedImage(relativePath: string | null | undefined) {
  if (!relativePath) return;
  const root = path.resolve('uploads') + path.sep;
  const target = path.resolve(relativePath);
  if (target.startsWith(root)) await fs.rm(target, { force: true });
}

async function removeManagedImageAfterCommit(app: FastifyInstance, relativePath: string | null | undefined) {
  try { await removeManagedImage(relativePath); }
  catch (err) { app.log.error({ err, relativePath }, 'managed image cleanup failed after database commit'); }
}

function handleUnique(err: unknown, entity: string): never {
  if (isUniqueViolation(err)) throw conflict('SLUG_TAKEN', `${entity} slug already exists`);
  throw err;
}

export function registerAdminMetadataRoutes(app: FastifyInstance): void {
  app.get('/admin/brands', async (req) => {
    requireRole(req, 'admin');
    return { brands: await app.db.select().from(brands).orderBy(asc(brands.name)) };
  });

  app.post('/admin/brands', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const input = parse(brandInput, req.body);
    try {
      const [row] = await app.db.insert(brands).values(input).returning();
      await writeAudit(app.db, { actorUserId: auth.user.id, action: 'brand.created', entity: 'brand', entityId: row!.id, details: { slug: row!.slug }, ip: auditIp(req) });
      reply.code(201);
      return { brand: row };
    } catch (err) { handleUnique(err, 'brand'); }
  });

  app.patch('/admin/brands/:id', async (req) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const input = parse(brandInput.partial(), req.body);
    try {
      const [row] = await app.db.update(brands).set({ ...input, updatedAt: new Date() }).where(eq(brands.id, id)).returning();
      if (!row) throw notFound('BRAND_NOT_FOUND', 'brand not found');
      await writeAudit(app.db, { actorUserId: auth.user.id, action: 'brand.updated', entity: 'brand', entityId: id, details: { fields: Object.keys(input) }, ip: auditIp(req) });
      return { brand: row };
    } catch (err) {
      if (err instanceof Error && err.message === 'brand not found') throw err;
      handleUnique(err, 'brand');
    }
  });

  app.delete('/admin/brands/:id', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const removed = await app.db.transaction(async (tx) => {
      const [row] = await tx.delete(brands).where(eq(brands.id, id)).returning({ id: brands.id, logoPath: brands.logoPath });
      if (!row) throw notFound('BRAND_NOT_FOUND', 'brand not found');
      await writeAudit(tx, { actorUserId: auth.user.id, action: 'brand.deleted', entity: 'brand', entityId: id, ip: auditIp(req) });
      return row;
    });
    await removeManagedImageAfterCommit(app, removed.logoPath);
    reply.code(204);
    return null;
  });

  app.get('/admin/attributes', async (req) => {
    requireRole(req, 'admin');
    return { attributes: await app.db.select().from(catalogAttributes).orderBy(asc(catalogAttributes.name)) };
  });

  app.post('/admin/attributes', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const input = parse(attributeInput, req.body);
    try {
      const [row] = await app.db.insert(catalogAttributes).values(input).returning();
      await writeAudit(app.db, { actorUserId: auth.user.id, action: 'attribute.created', entity: 'catalog_attribute', entityId: row!.id, details: { slug: row!.slug, valueType: row!.valueType }, ip: auditIp(req) });
      reply.code(201);
      return { attribute: row };
    } catch (err) { handleUnique(err, 'attribute'); }
  });

  app.patch('/admin/attributes/:id', async (req) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const input = parse(attributePatchInput, req.body);
    const current = await app.db.select().from(catalogAttributes).where(eq(catalogAttributes.id, id)).limit(1);
    if (!current[0]) throw notFound('ATTRIBUTE_NOT_FOUND', 'attribute not found');
    const merged = parse(attributeInput, { ...current[0], ...input });
    try {
      const [row] = await app.db.update(catalogAttributes).set({ ...merged, updatedAt: new Date() }).where(eq(catalogAttributes.id, id)).returning();
      await writeAudit(app.db, { actorUserId: auth.user.id, action: 'attribute.updated', entity: 'catalog_attribute', entityId: id, details: { fields: Object.keys(input) }, ip: auditIp(req) });
      return { attribute: row };
    } catch (err) { handleUnique(err, 'attribute'); }
  });

  app.delete('/admin/attributes/:id', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const used = await app.db.select({ valueCount: count() }).from(productAttributeValues).where(eq(productAttributeValues.attributeId, id));
    if ((used[0]?.valueCount ?? 0) > 0) throw conflict('ATTRIBUTE_IN_USE', 'remove this attribute from products before deleting it');
    const [row] = await app.db.delete(catalogAttributes).where(eq(catalogAttributes.id, id)).returning({ id: catalogAttributes.id });
    if (!row) throw notFound('ATTRIBUTE_NOT_FOUND', 'attribute not found');
    await writeAudit(app.db, { actorUserId: auth.user.id, action: 'attribute.deleted', entity: 'catalog_attribute', entityId: id, ip: auditIp(req) });
    reply.code(204);
    return null;
  });

  app.get('/admin/units', async (req) => {
    requireRole(req, 'admin');
    return { units: await app.db.select().from(measurementUnits).orderBy(asc(measurementUnits.name)) };
  });

  app.post('/admin/units', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const input = parse(unitInput, req.body);
    try {
      const [row] = await app.db.insert(measurementUnits).values(input).returning();
      await writeAudit(app.db, { actorUserId: auth.user.id, action: 'unit.created', entity: 'measurement_unit', entityId: row!.id, details: { slug: row!.slug }, ip: auditIp(req) });
      reply.code(201);
      return { unit: row };
    } catch (err) { handleUnique(err, 'unit'); }
  });

  app.patch('/admin/units/:id', async (req) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const input = parse(unitInput.partial(), req.body);
    try {
      const [row] = await app.db.update(measurementUnits).set({ ...input, updatedAt: new Date() }).where(eq(measurementUnits.id, id)).returning();
      if (!row) throw notFound('UNIT_NOT_FOUND', 'unit not found');
      await writeAudit(app.db, { actorUserId: auth.user.id, action: 'unit.updated', entity: 'measurement_unit', entityId: id, details: { fields: Object.keys(input) }, ip: auditIp(req) });
      return { unit: row };
    } catch (err) {
      if (err instanceof Error && err.message === 'unit not found') throw err;
      handleUnique(err, 'unit');
    }
  });

  app.delete('/admin/units/:id', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const [row] = await app.db.delete(measurementUnits).where(eq(measurementUnits.id, id)).returning({ id: measurementUnits.id });
    if (!row) throw notFound('UNIT_NOT_FOUND', 'unit not found');
    await writeAudit(app.db, { actorUserId: auth.user.id, action: 'unit.deleted', entity: 'measurement_unit', entityId: id, ip: auditIp(req) });
    reply.code(204);
    return null;
  });

  app.post('/admin/categories/:id/image', async (req) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const current = await app.db.select({ imagePath: categories.imagePath }).from(categories).where(eq(categories.id, id)).limit(1);
    if (!current[0]) throw notFound('CATEGORY_NOT_FOUND', 'category not found');
    const image = await saveImage(req, 'categories');
    try {
      const row = await app.db.transaction(async (tx) => {
        const [updated] = await tx.update(categories).set({ imagePath: image.path }).where(eq(categories.id, id)).returning({ imagePath: categories.imagePath });
        if (!updated) throw notFound('CATEGORY_NOT_FOUND', 'category not found');
        await writeAudit(tx, { actorUserId: auth.user.id, action: 'category.image_uploaded', entity: 'category', entityId: id, details: { path: image.path, bytes: image.byteSize, sha256: image.sha256 }, ip: auditIp(req) });
        return updated;
      });
      await removeManagedImageAfterCommit(app, current[0].imagePath);
      return { imagePath: row.imagePath };
    } catch (err) {
      await removeManagedImage(image.path);
      throw err;
    }
  });

  app.delete('/admin/categories/:id/image', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const current = await app.db.select({ imagePath: categories.imagePath }).from(categories).where(eq(categories.id, id)).limit(1);
    if (!current[0]) throw notFound('CATEGORY_NOT_FOUND', 'category not found');
    await app.db.transaction(async (tx) => {
      await tx.update(categories).set({ imagePath: null }).where(eq(categories.id, id));
      await writeAudit(tx, { actorUserId: auth.user.id, action: 'category.image_deleted', entity: 'category', entityId: id, ip: auditIp(req) });
    });
    await removeManagedImageAfterCommit(app, current[0].imagePath);
    reply.code(204);
    return null;
  });

  app.post('/admin/brands/:id/logo', async (req) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const current = await app.db.select({ logoPath: brands.logoPath }).from(brands).where(eq(brands.id, id)).limit(1);
    if (!current[0]) throw notFound('BRAND_NOT_FOUND', 'brand not found');
    const image = await saveImage(req, 'brands');
    try {
      const row = await app.db.transaction(async (tx) => {
        const [updated] = await tx.update(brands).set({ logoPath: image.path, updatedAt: new Date() }).where(eq(brands.id, id)).returning({ logoPath: brands.logoPath });
        if (!updated) throw notFound('BRAND_NOT_FOUND', 'brand not found');
        await writeAudit(tx, { actorUserId: auth.user.id, action: 'brand.logo_uploaded', entity: 'brand', entityId: id, details: { path: image.path, bytes: image.byteSize, sha256: image.sha256 }, ip: auditIp(req) });
        return updated;
      });
      await removeManagedImageAfterCommit(app, current[0].logoPath);
      return { logoPath: row.logoPath };
    } catch (err) {
      await removeManagedImage(image.path);
      throw err;
    }
  });

  app.delete('/admin/brands/:id/logo', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const current = await app.db.select({ logoPath: brands.logoPath }).from(brands).where(eq(brands.id, id)).limit(1);
    if (!current[0]) throw notFound('BRAND_NOT_FOUND', 'brand not found');
    await app.db.transaction(async (tx) => {
      await tx.update(brands).set({ logoPath: null, updatedAt: new Date() }).where(eq(brands.id, id));
      await writeAudit(tx, { actorUserId: auth.user.id, action: 'brand.logo_deleted', entity: 'brand', entityId: id, ip: auditIp(req) });
    });
    await removeManagedImageAfterCommit(app, current[0].logoPath);
    reply.code(204);
    return null;
  });
}
