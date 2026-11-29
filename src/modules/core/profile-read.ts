import { eq } from 'drizzle-orm';
import { platformProfile } from '../../db/schema.mysql.js';
import type { Db } from '../../server/db.js';

export type ProfileRow = typeof platformProfile.$inferSelect;

/** Reads the founding profile (singleton). Null until founded. */
export async function getProfile(db: Db): Promise<ProfileRow | null> {
  const rows = await db
    .select()
    .from(platformProfile)
    .where(eq(platformProfile.id, 1))
    .limit(1);
  return rows[0] ?? null;
}
