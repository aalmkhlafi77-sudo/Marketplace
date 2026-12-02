import { describe, expect, it, vi } from 'vitest';
import { isSnapshotConflict, withSnapshotRetry } from '../../src/server/mysql-errors.js';

describe('bounded MariaDB snapshot-conflict recovery', () => {
  it('recognizes wrapped 1020 only and retries the whole operation', async () => {
    expect(isSnapshotConflict({ cause: { cause: { errno: 1020 } } })).toBe(true);
    const operation = vi.fn().mockRejectedValueOnce({ cause: { code: 'ER_CHECKREAD' } }).mockResolvedValue({ committed: true });
    await expect(withSnapshotRetry(operation)).resolves.toEqual({ committed: true });
    expect(operation).toHaveBeenCalledTimes(2);
  });
  it('stops after three complete attempts', async () => {
    const conflict = { code: 'ER_CHECKREAD' };
    const operation = vi.fn().mockRejectedValue(conflict);
    await expect(withSnapshotRetry(operation)).rejects.toBe(conflict);
    expect(operation).toHaveBeenCalledTimes(3);
  });
  it('never retries validation, permissions, duplicate keys, timeouts or unknown errors', async () => {
    for (const error of [{ code: 'ER_DUP_ENTRY' }, { code: 'FORBIDDEN' }, { code: 'INVALID_PRICE' }, { code: 'ER_LOCK_WAIT_TIMEOUT' }, new Error('failure')]) {
      const operation = vi.fn().mockRejectedValue(error);
      await expect(withSnapshotRetry(operation)).rejects.toBe(error);
      expect(operation).toHaveBeenCalledTimes(1);
    }
  });
});
