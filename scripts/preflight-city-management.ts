import type { RowDataPacket } from 'mysql2';
import { createMySqlPool } from '../src/server/mysql-db.js';

// Read-only preflight. Run only against an explicitly approved target; neither
// repairs legacy names nor runs migration 0006.
const databaseUrl = process.env.MYSQL_DATABASE_URL;
if (!databaseUrl) throw new Error('MYSQL_DATABASE_URL must be explicitly set');
const pool = createMySqlPool(databaseUrl, 1);
try {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT
    (SELECT COUNT(*) FROM cities) AS cities,
    (SELECT COUNT(*) FROM (SELECT lower(trim(regexp_replace(name, '[[:space:]]+', ' '))) normalized
      FROM cities GROUP BY normalized HAVING COUNT(*) > 1) duplicates) AS duplicateGroups,
    (SELECT COUNT(*) FROM cities WHERE char_length(trim(regexp_replace(name, '[[:space:]]+', ' '))) NOT BETWEEN 1 AND 191) AS invalidNames`);
  const result = rows[0]!;
  console.log(JSON.stringify({ cities: Number(result.cities), duplicateGroups: Number(result.duplicateGroups), invalidNames: Number(result.invalidNames), readOnly: true }));
  if (Number(result.duplicateGroups) || Number(result.invalidNames)) {
    throw new Error('City migration blocked: review legacy city names separately; no rows were changed');
  }
} finally { await pool.end(); }
