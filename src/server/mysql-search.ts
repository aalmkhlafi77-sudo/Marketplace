import { sql, type SQLWrapper } from 'drizzle-orm';

/** Build a literal substring match under the column's explicit utf8mb4 collation. */
export function containsLike(column: SQLWrapper, value: string) {
  const escaped = value.replace(/[!%_]/g, '!$&');
  return sql`${column} LIKE ${`%${escaped}%`} ESCAPE '!'`;
}
