/** Normalize Drizzle MySQL raw `execute(sql)` output to object rows. */
export function mysqlRows<T extends Record<string, unknown> = Record<string, unknown>>(result: unknown): T[] {
  if (!Array.isArray(result)) {
    if (result && typeof result === 'object' && Array.isArray((result as { rows?: unknown }).rows)) {
      return (result as { rows: T[] }).rows;
    }
    throw new Error('Expected MySQL raw query result rows');
  }
  const rows = result[0];
  if (!Array.isArray(rows)) throw new Error('Expected MySQL raw query row array');
  const fields = result[1];
  if (!Array.isArray(fields) || fields.length === 0 || !Array.isArray(rows[0])) return rows as T[];
  return rows.map((row: unknown[]) => Object.fromEntries(
    fields.map((field: { name?: string }, index: number) => [field.name ?? String(index), row[index]]),
  ) as T);
}
