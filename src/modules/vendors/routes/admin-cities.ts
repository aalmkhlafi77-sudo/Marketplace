import type { FastifyInstance } from 'fastify';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { cities, products, stores } from '../../../db/schema.mysql.js';
import { badRequest, conflict, notFound } from '../../../shared/errors.js';
import { parse } from '../../../shared/validate.js';
import { requireRole } from '../../../server/auth.js';
import { auditIp, writeAudit } from '../../../server/audit.js';
import { containsLike } from '../../../server/mysql-search.js';
import { isUniqueViolation } from '../../../server/mysql-errors.js';
import { insertAndFetch } from '../../../server/mysql-queries.js';

const cityFields = z.object({
  name: z.string().transform((value) => value.replace(/\s+/gu, ' ').trim()).pipe(z.string().min(1).max(100)),
  slug: z.string().trim().min(2).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  position: z.number().int().min(0).max(10_000),
  isActive: z.boolean(),
}).strict();
const inputSchema = cityFields.extend({ position: cityFields.shape.position.default(0), isActive: cityFields.shape.isActive.default(true) });
const querySchema = z.object({
  q: z.string().trim().max(100).optional(),
  active: z.enum(['true', 'false']).optional(),
  sort: z.enum(['position', 'name', 'stores', 'products']).default('position'),
  direction: z.enum(['asc', 'desc']).default('asc'),
});
// Explicit administrator action; never replaces existing names, order or status.
const INITIAL_CITIES = [
  ['riyadh', 'الرياض'], ['jeddah', 'جدة'], ['makkah', 'مكة المكرمة'],
  ['madinah', 'المدينة المنورة'], ['dammam', 'الدمام'], ['khobar', 'الخبر'],
  ['taif', 'الطائف'], ['tabuk', 'تبوك'], ['buraidah', 'بريدة'],
  ['hail', 'حائل'], ['abha', 'أبها'], ['jazan', 'جازان'],
  ['najran', 'نجران'], ['al-bahah', 'الباحة'], ['sakaka', 'سكاكا'],
] as const;
function cityView(row: typeof cities.$inferSelect) {
  const { normalizedName: _normalizedName, ...city } = row;
  return city;
}
function duplicate(error: unknown): never {
  if (isUniqueViolation(error)) throw conflict('CITY_DUPLICATE', 'city name or slug already exists');
  throw error;
}
function isDeadlock(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as { code?: string; cause?: unknown };
  return value.code === 'ER_LOCK_DEADLOCK' || isDeadlock(value.cause);
}

export function registerAdminCityRoutes(app: FastifyInstance) {
  app.get('/admin/cities', async (req) => {
    requireRole(req, 'admin');
    const query = parse(querySchema, req.query);
    // Explicit outer qualification is required: Drizzle removes column table
    // prefixes from expressions in a single-table select.
    const storeCount = sql<number>`(select count(*) from stores s where s.city_id = \`cities\`.\`id\`)`.mapWith(Number);
    const productCount = sql<number>`(select count(*) from products p left join stores s on p.store_id = s.id where coalesce(p.city_id, s.city_id) = \`cities\`.\`id\`)`.mapWith(Number);
    const sort = { position: cities.position, name: cities.name, stores: storeCount, products: productCount }[query.sort];
    const rows = await app.db.select({ city: cities, storeCount, productCount }).from(cities)
      .where(and(query.q ? containsLike(cities.name, query.q) : undefined, query.active ? eq(cities.isActive, query.active === 'true') : undefined))
      .orderBy(query.direction === 'desc' ? desc(sort) : asc(sort), asc(cities.name), asc(cities.id));
    return { cities: rows.map(({ city, ...counts }) => ({ ...cityView(city), ...counts })) };
  });
  app.post('/admin/cities', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const input = parse(inputSchema, req.body);
    try {
      const city = await app.db.transaction(async (tx) => {
        const [row] = await insertAndFetch(tx, cities, input);
        await writeAudit(tx, { actorUserId: auth.user.id, action: 'city.created', entity: 'city', entityId: row.id, ip: auditIp(req) });
        return row;
      });
      reply.code(201);
      return { city: cityView(city) };
    } catch (error) { duplicate(error); }
  });
  app.patch('/admin/cities/:id', async (req) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    const input = parse(cityFields.partial(), req.body);
    if (!Object.keys(input).length) throw badRequest('EMPTY_PATCH', 'no city changes supplied');
    try {
      return await app.db.transaction(async (tx) => {
        const [before] = await tx.select().from(cities).where(eq(cities.id, id)).for('update');
        if (!before) throw notFound('CITY_NOT_FOUND', 'unknown city');
        await tx.update(cities).set(input).where(eq(cities.id, id));
        await writeAudit(tx, { actorUserId: auth.user.id, action: 'city.updated', entity: 'city', entityId: id, details: input, ip: auditIp(req) });
        const [city] = await tx.select().from(cities).where(eq(cities.id, id));
        return { city: cityView(city!) };
      });
    } catch (error) { duplicate(error); }
  });
  app.delete('/admin/cities/:id', async (req, reply) => {
    const auth = requireRole(req, 'admin');
    const { id } = req.params as { id: string };
    await app.db.transaction(async (tx) => {
      const [city] = await tx.select().from(cities).where(eq(cities.id, id)).for('update');
      if (!city) throw notFound('CITY_NOT_FOUND', 'unknown city');
      const [linkedStores] = await tx.select({ total: count() }).from(stores).where(eq(stores.cityId, id));
      const [linkedProducts] = await tx.select({ total: count() }).from(products).where(eq(products.cityId, id));
      if (linkedStores!.total || linkedProducts!.total) throw conflict('CITY_IN_USE', 'linked cities cannot be deleted; deactivate instead');
      await tx.delete(cities).where(eq(cities.id, id));
      await writeAudit(tx, { actorUserId: auth.user.id, action: 'city.deleted', entity: 'city', entityId: id, ip: auditIp(req) });
    });
    reply.code(204).send();
  });
  app.post('/admin/cities/initialize-saudi', async (req) => {
    const auth = requireRole(req, 'admin');
    const initialize = () => app.db.transaction(async (tx) => {
      // Duplicate-key no-op is safe for repeat/concurrent initialization; unlike
      // INSERT IGNORE it does not hide unrelated data errors.
      for (const [position, [slug, name]] of INITIAL_CITIES.entries()) {
        await tx.insert(cities).values({ name, slug, position }).onDuplicateKeyUpdate({ set: { id: sql`id` } });
      }
      await writeAudit(tx, { actorUserId: auth.user.id, action: 'city.initialized', entity: 'city', ip: auditIp(req) });
      return { initialized: true };
    });
    // Concurrent requests may deadlock on the two unique indexes. InnoDB rolls
    // back the victim; retry the entire transaction, including its audit row.
    for (let attempt = 0; ; attempt += 1) {
      try { return await initialize(); }
      catch (error) { if (attempt >= 2 || !isDeadlock(error)) throw error; }
    }
  });
}
