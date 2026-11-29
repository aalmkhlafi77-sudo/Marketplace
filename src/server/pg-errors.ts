/** Recursively inspects an error chain for a PostgreSQL SQLSTATE code.
 * drizzle-orm may wrap driver errors (DrizzleQueryError.cause), so a shallow
 * `err.code` check is not enough. */
export function hasPgCode(err: unknown, sqlState: string): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; cause?: unknown };
  if (e.code === sqlState) return true;
  if (e.cause !== undefined && e.cause !== null) {
    return hasPgCode(e.cause, sqlState);
  }
  return false;
}

export function isUniqueViolation(err: unknown): boolean {
  return hasPgCode(err, '23505');
}

/** Best-effort constraint name lookup anywhere in the error chain. */
export function constraintName(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as { constraint?: unknown; cause?: unknown };
  if (typeof e.constraint === 'string') return e.constraint;
  if (e.cause !== undefined && e.cause !== null) {
    return constraintName(e.cause);
  }
  return null;
}

/** Concatenates messages across the error chain (unique *indexes* appear only
 * in the message text, not in `constraint`). */
export function errorChainText(err: unknown): string {
  if (!err) return '';
  if (typeof err !== 'object') return String(err);
  const e = err as { message?: unknown; cause?: unknown };
  const own = typeof e.message === 'string' ? e.message : String(err);
  if (e.cause !== undefined && e.cause !== null) {
    return `${own}\n${errorChainText(e.cause)}`;
  }
  return own;
}
