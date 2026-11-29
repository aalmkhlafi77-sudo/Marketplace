/** MySQL2/Drizzle errors may be wrapped several levels deep in `cause`. */
function findError(err: unknown, predicate: (error: Record<string, unknown>) => boolean): boolean {
  if (!err || typeof err !== 'object') return false;
  const error = err as Record<string, unknown>;
  if (predicate(error)) return true;
  return error.cause !== undefined && error.cause !== null
    ? findError(error.cause, predicate)
    : false;
}

export function isUniqueViolation(err: unknown): boolean {
  return findError(err, (error) => error.code === 'ER_DUP_ENTRY' || error.errno === 1062);
}

export function isForeignKeyViolation(err: unknown): boolean {
  return findError(err, (error) => error.code === 'ER_NO_REFERENCED_ROW_2' || error.code === 'ER_ROW_IS_REFERENCED_2' || error.errno === 1451 || error.errno === 1452);
}

export function isCheckViolation(err: unknown): boolean {
  return findError(err, (error) => error.code === 'ER_CHECK_CONSTRAINT_VIOLATED' || error.errno === 4025 || error.errno === 3819);
}

export function isDeadlock(err: unknown): boolean {
  return findError(err, (error) => error.code === 'ER_LOCK_DEADLOCK' || error.errno === 1213 || error.code === 'ER_LOCK_WAIT_TIMEOUT' || error.errno === 1205);
}

export function errorChainText(err: unknown): string {
  if (!err) return '';
  if (typeof err !== 'object') return String(err);
  const error = err as { message?: unknown; cause?: unknown };
  const own = typeof error.message === 'string' ? error.message : String(err);
  return error.cause ? `${own}\n${errorChainText(error.cause)}` : own;
}

export function constraintName(err: unknown): string | null {
  const text = errorChainText(err);
  const match = text.match(/for key ['`"]([^'`"]+)['`"]|CONSTRAINT [`'\"]([^`'\"]+)[`'\"]/i);
  return match?.[1] ?? match?.[2] ?? null;
}
