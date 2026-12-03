import type { Db } from '../../server/db.js';
import { sweepSubscriptionExpiryNotifications } from './notifications.js';

export interface SchedulerLogger {
  info?: (obj: unknown, msg?: string) => void;
  error?: (obj: unknown, msg?: string) => void;
}

export interface SubscriptionSweepSummary {
  checked: number;
  transitionedExpired: number;
  warningsSent: number;
  expiredAlertsSent: number;
}

export interface ProtectedSweepResult {
  executed: boolean;
  skippedReason?: 'in_flight' | 'lock_busy';
  summary?: SubscriptionSweepSummary;
}

export interface SubscriptionSchedulerHandle {
  stop: () => Promise<void>;
  runNow: () => Promise<ProtectedSweepResult>;
}

export type NamedLockRunner = <T>(
  lockName: string,
  timeoutSeconds: number,
  run: () => Promise<T>,
) => Promise<T>;

const DEFAULT_INTERVAL_MS = 15 * 60 * 1000;
const MIN_INTERVAL_MS = 5_000;
export const SWEEP_LOCK_NAME = 'm08:subscription:expiry_sweep';

/**
 * Single-flight in-process guard keyed by Db instance so overlapping periodic timer ticks,
 * manual `runNow()` calls, and admin HTTP sweep triggers never race within the same worker.
 */
const inFlightByDb = new WeakMap<object, Promise<ProtectedSweepResult>>();

export function parseSweepIntervalMs(raw: string | undefined): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_INTERVAL_MS;
  return Math.max(MIN_INTERVAL_MS, Math.trunc(parsed));
}

export function isSubscriptionSweepEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = (env.SUBSCRIPTION_SWEEP_ENABLED ?? 'true').trim().toLowerCase();
  if (flag === 'false' || flag === '0' || flag === 'off' || flag === 'no') {
    return false;
  }
  return env.NODE_ENV !== 'test';
}

/**
 * Classifies ONLY genuine advisory-lock busy contention or MariaDB lock wait timeout (1205)
 * as expected contention. Deadlocks (1213), SQL bugs, and errors merely containing the word
 * "lock" in their message are NOT treated as harmless contention.
 */
export function isSweepLockContention(err: unknown): boolean {
  let cursor: unknown = err;
  const visited = new Set<unknown>();
  while (cursor && typeof cursor === 'object' && !visited.has(cursor)) {
    visited.add(cursor);
    const obj = cursor as { message?: unknown; code?: unknown; errno?: unknown; cause?: unknown };
    if (obj.message === 'DATABASE_LOCK_BUSY') return true;
    if (obj.code === 'ER_LOCK_WAIT_TIMEOUT' || obj.errno === 1205) return true;
    cursor = obj.cause;
  }
  return false;
}

export async function runProtectedSubscriptionSweep(deps: {
  db: Db;
  acquireLock?: NamedLockRunner;
  actorUserId?: string | null;
  now?: Date;
  logger?: SchedulerLogger;
  rethrowErrors?: boolean;
}): Promise<ProtectedSweepResult> {
  const dbKey = deps.db as unknown as object;
  const existing = inFlightByDb.get(dbKey);
  if (existing) {
    return existing;
  }

  const runPromise = (async (): Promise<ProtectedSweepResult> => {
    try {
      const execute = () =>
        sweepSubscriptionExpiryNotifications(deps.db, {
          actorUserId: deps.actorUserId ?? null,
          now: deps.now,
        });

      const summary = deps.acquireLock
        ? await deps.acquireLock(SWEEP_LOCK_NAME, 0, execute)
        : await execute();

      deps.logger?.info?.(
        {
          event: 'subscriptions.sweep',
          locked: Boolean(deps.acquireLock),
          ...summary,
        },
        'subscription expiry sweep completed',
      );
      return { executed: true, summary };
    } catch (err) {
      if (isSweepLockContention(err)) {
        deps.logger?.info?.(
          { event: 'subscriptions.sweep_skipped', reason: 'lock_busy' },
          'subscription expiry sweep skipped because advisory lock is busy',
        );
        return { executed: false, skippedReason: 'lock_busy' };
      }

      deps.logger?.error?.(
        { event: 'subscriptions.sweep_failed' },
        'subscription expiry sweep failed',
      );
      if (deps.rethrowErrors) {
        throw err;
      }
      return { executed: false };
    }
  })().finally(() => {
    if (inFlightByDb.get(dbKey) === runPromise) {
      inFlightByDb.delete(dbKey);
    }
  });

  inFlightByDb.set(dbKey, runPromise);
  return runPromise;
}

export function startSubscriptionScheduler(deps: {
  db: Db;
  acquireLock?: NamedLockRunner;
  intervalMs?: number;
  enabled?: boolean;
  logger?: SchedulerLogger;
}): SubscriptionSchedulerHandle {
  const enabled = deps.enabled ?? isSubscriptionSweepEnabled();
  if (!enabled) {
    return {
      stop: async () => undefined,
      runNow: async () => ({ executed: false }),
    };
  }

  const intervalMs = deps.intervalMs ?? parseSweepIntervalMs(process.env.SUBSCRIPTION_SWEEP_INTERVAL_MS);
  let stopped = false;
  let activeRun: Promise<ProtectedSweepResult> | null = null;

  const trigger = async (): Promise<ProtectedSweepResult> => {
    if (stopped) return { executed: false };
    if (activeRun) return activeRun;
    const run = runProtectedSubscriptionSweep({
      db: deps.db,
      acquireLock: deps.acquireLock,
      logger: deps.logger,
    }).finally(() => {
      if (activeRun === run) activeRun = null;
    });
    activeRun = run;
    return run;
  };

  // Initial background pass shortly after startup + periodic interval
  const initialTimer = setTimeout(() => {
    if (!stopped) void trigger();
  }, 2_000);
  initialTimer.unref?.();

  const timer = setInterval(() => {
    if (!stopped) void trigger();
  }, intervalMs);
  timer.unref?.();

  return {
    runNow: trigger,
    stop: async () => {
      stopped = true;
      clearTimeout(initialTimer);
      clearInterval(timer);
      if (activeRun) {
        await activeRun.catch(() => undefined);
      }
    },
  };
}
