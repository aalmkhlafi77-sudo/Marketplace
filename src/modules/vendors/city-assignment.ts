import { eq } from 'drizzle-orm';
import type { Db } from '../../server/db.js';
import { cities } from '../../db/schema.mysql.js';
import { badRequest } from '../../shared/errors.js';

/** Call within the writer's transaction. The city lock serializes assignment
 * against deactivation/deletion; an existing inactive link may be retained. */
export async function assertCityAssignment(db: Pick<Db, 'select'>, cityId: string | null | undefined, previousCityId?: string | null) {
  if (!cityId) return;
  const [city] = await db.select().from(cities).where(eq(cities.id, cityId)).limit(1).for('update');
  if (!city) throw badRequest('CITY_NOT_FOUND', 'unknown city');
  if (!city.isActive && cityId !== previousCityId) throw badRequest('CITY_INACTIVE', 'choose an active city');
}
