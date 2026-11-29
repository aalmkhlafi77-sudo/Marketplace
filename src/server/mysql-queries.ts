import { and, eq, getTableColumns, type SQL } from 'drizzle-orm';

/**
 * MySQL has no portable DML RETURNING clause. These helpers reproduce the
 * row-return contract with generated primary keys and same-transaction reads.
 * Mutations lock target rows; updated rows are reselected by primary key rather
 * than by a potentially-mutated filter predicate.
 */
export async function insertAndFetch(db: any, table: any, values: any | any[]): Promise<any[]> {
  return db.transaction(async (tx: any) => {
    const ids = await tx.insert(table).values(values).$returningId() as Record<string, unknown>[];
    if (ids.length === 0) return [];
    const columns = getTableColumns(table) as Record<string, any>;
    const result: any[] = [];
    for (const id of ids) {
      const predicate = and(...Object.entries(id).map(([key, value]) => {
        const column = columns[key];
        if (!column?.primary) throw new Error(`missing MySQL primary-key column: ${key}`);
        return eq(column, value as never);
      }));
      const rows = await tx.select().from(table).where(predicate).limit(1);
      if (rows[0]) result.push(rows[0]);
    }
    if (result.length !== ids.length) throw new Error('inserted MySQL row could not be read back');
    return result;
  });
}

export async function updateAndFetch(db: any, table: any, set: Record<string, unknown>, where: SQL | undefined): Promise<any[]> {
  if (!where) throw new Error('updateAndFetch requires an explicit predicate');
  return db.transaction(async (tx: any) => {
    const before = await tx.select().from(table).where(where).for('update');
    if (before.length === 0) return [];
    const columns = getTableColumns(table) as Record<string, any>;
    const primary = Object.entries(columns).filter(([, column]) => column.primary);
    if (primary.length === 0) throw new Error('MySQL updateAndFetch requires a primary key');
    await tx.update(table).set(set).where(where);
    const updated: any[] = [];
    for (const row of before) {
      const predicate = and(...primary.map(([key, column]) => eq(column, row[key] as never)));
      const rows = await tx.select().from(table).where(predicate).limit(1);
      if (rows[0]) updated.push(rows[0]);
    }
    return updated;
  });
}

export async function deleteAndFetch(db: any, table: any, where: SQL): Promise<any[]> {
  return db.transaction(async (tx: any) => {
    const before = await tx.select().from(table).where(where).for('update');
    if (before.length === 0) return [];
    await tx.delete(table).where(where);
    return before;
  });
}
