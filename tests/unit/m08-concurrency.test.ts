import { describe, expect, it, vi } from 'vitest';
import {
  products,
  subscriptionHistory,
  subscriptionNotificationLogs,
  subscriptionNotificationSettings,
  subscriptionPayments,
  subscriptionRequests,
  stores,
  vendorSubscriptions,
} from '../../src/db/schema.mysql.js';
import { dispatchSubscriptionNotification } from '../../src/modules/subscriptions/notifications.js';
import { approveSubscriptionRequest } from '../../src/modules/subscriptions/requests.js';
import type { Db } from '../../src/server/db.js';
import { AppError } from '../../src/shared/errors.js';

interface QueryPlan {
  select: (table: unknown, locked: boolean) => Promise<unknown[]> | unknown[];
  insert?: (table: unknown, values: unknown) => Promise<void> | void;
  update?: (table: unknown, values: unknown) => Promise<void> | void;
}

function makeQueryMock(plan: QueryPlan) {
  function selectBuilder() {
    let targetTable: unknown;
    let locked = false;
    const chain = {
      from(table: unknown) {
        targetTable = table;
        return chain;
      },
      where() {
        return chain;
      },
      orderBy() {
        return chain;
      },
      for() {
        locked = true;
        return chain;
      },
      limit() {
        return chain;
      },
      then<TResult1 = unknown[], TResult2 = never>(
        onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
      ) {
        return Promise.resolve(plan.select(targetTable, locked)).then(onfulfilled, onrejected);
      },
    };
    return chain;
  }

  return {
    select() {
      return selectBuilder();
    },
    insert(table: unknown) {
      return {
        async values(values: unknown) {
          if (plan.insert) await plan.insert(table, values);
        },
      };
    },
    update(table: unknown) {
      return {
        set(values: unknown) {
          return {
            async where() {
              if (plan.update) await plan.update(table, values);
            },
          };
        },
      };
    },
    delete() {
      return {
        async where() {
          return undefined;
        },
      };
    },
  };
}

describe('M08 concurrent subscription approval snapshot-isolation & post-commit resilience', () => {
  it('resolves storeId before transaction, retries MariaDB 11.8 ER_CHECKREAD (1020), and rejects loser with 409 REQUEST_ALREADY_DECIDED', async () => {
    const storeId = '11111111-1111-4111-8111-111111111111';
    const requestId = '22222222-2222-4222-8222-222222222222';
    const subId = '33333333-3333-4333-8333-333333333333';
    const planId = '44444444-4444-4444-8444-444444444444';
    const adminId = '55555555-5555-4555-8555-555555555555';

    const trace: string[] = [];
    let txAttempt = 0;

    const fakeDb = {
      ...makeQueryMock({
        select(table) {
          if (table === subscriptionRequests) {
            trace.push('outer:peek_request');
            return [{ storeId }];
          }
          return [];
        },
      }),
      async transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
        txAttempt += 1;
        const currentAttempt = txAttempt;
        const tx = makeQueryMock({
          select(table, locked) {
            if (table === stores) {
              trace.push(`tx#${currentAttempt}:lock_store:${locked}`);
              return [{ id: storeId }];
            }
            if (table === vendorSubscriptions) {
              trace.push(`tx#${currentAttempt}:lock_sub:${locked}`);
              if (currentAttempt === 1) {
                throw { cause: { code: 'ER_CHECKREAD', errno: 1020, message: 'Record has changed since last read in table vendor_subscriptions' } };
              }
              return [{
                id: subId,
                storeId,
                planId,
                status: 'active',
                planNameSnapshot: 'خطة',
                planKindSnapshot: 'paid',
                priceMinorSnapshot: 4900,
                currencySnapshot: 'SAR',
                durationValueSnapshot: 1,
                durationUnitSnapshot: 'months',
                maxProductsSnapshot: 1,
                featuresSnapshotJson: [],
                termsSnapshot: '',
                startsAt: new Date(),
                expiresAt: new Date(Date.now() + 86_400_000),
                isFreePlan: false,
                isTrial: false,
                trialConsumedAt: null,
                freePlanActivatedCount: 0,
                isOverLimitBlocked: false,
                excessProductsCount: 0,
                manualPaymentStatus: 'unpaid',
                manualPaymentRef: null,
                paidAmountMinor: null,
                adminNote: null,
                suspensionReason: null,
                suspendedAt: null,
                lastRequestId: requestId,
                createdAt: new Date(),
                updatedAt: new Date(),
              }];
            }
            if (table === subscriptionRequests) {
              trace.push(`tx#${currentAttempt}:lock_req:${locked}`);
              return [{
                id: requestId,
                refNumber: 'SUB-20261203-AAAAAA',
                storeId,
                requestedByUserId: adminId,
                currentSubscriptionId: subId,
                currentPlanId: planId,
                targetPlanId: planId,
                requestType: 'downgrade',
                requestStatus: 'completed',
                paymentStatus: 'unpaid',
                amountMinor: 4900,
                currency: 'SAR',
                paymentReference: null,
                durationValueSnapshot: 1,
                durationUnitSnapshot: 'months',
                maxProductsSnapshot: 1,
                planNameSnapshot: 'خطة',
                planKindSnapshot: 'paid',
                featuresSnapshotJson: [],
                termsSnapshot: '',
                trialDaysSnapshot: 0,
                vendorNotes: null,
                rejectionReason: null,
                decisionNote: null,
                decidedByUserId: adminId,
                decidedAt: new Date(),
                effectiveStartsAt: new Date(),
                effectiveExpiresAt: new Date(),
                createdAt: new Date(),
                updatedAt: new Date(),
              }];
            }
            return [];
          },
        });
        return fn(tx);
      },
    } as unknown as Db;

    let caught: unknown;
    try {
      await approveSubscriptionRequest(fakeDb, requestId, adminId, {});
    } catch (err) {
      caught = err;
    }

    expect(txAttempt).toBe(2);
    expect(trace[0]).toBe('outer:peek_request');
    expect(trace[1]).toBe('tx#1:lock_store:true');
    expect(trace[3]).toBe('tx#2:lock_store:true');
    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).status).toBe(409);
    expect((caught as AppError).code).toBe('REQUEST_ALREADY_DECIDED');
  });

  it('never fails an already-committed approval if post-commit notification dispatch throws', async () => {
    const storeId = '11111111-1111-4111-8111-111111111112';
    const requestId = '22222222-2222-4222-8222-222222222223';
    const subId = '33333333-3333-4333-8333-333333333334';
    const planId = '44444444-4444-4444-8444-444444444445';
    const adminId = '55555555-5555-4555-8555-555555555556';
    const now = new Date();

    const committedReq = {
      id: requestId,
      refNumber: 'SUB-20261203-BBBBBB',
      storeId,
      requestedByUserId: adminId,
      currentSubscriptionId: subId,
      currentPlanId: planId,
      targetPlanId: planId,
      requestType: 'downgrade',
      requestStatus: 'pending_review',
      paymentStatus: 'unpaid',
      amountMinor: 4900,
      currency: 'SAR',
      paymentReference: null,
      durationValueSnapshot: 1,
      durationUnitSnapshot: 'months',
      maxProductsSnapshot: 1,
      planNameSnapshot: 'خطة محدودة',
      planKindSnapshot: 'paid',
      featuresSnapshotJson: [],
      termsSnapshot: '',
      trialDaysSnapshot: 0,
      vendorNotes: null,
      rejectionReason: null,
      decisionNote: null,
      decidedByUserId: null,
      decidedAt: null,
      effectiveStartsAt: null,
      effectiveExpiresAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const committedSub = {
      id: subId,
      storeId,
      planId,
      status: 'active',
      planNameSnapshot: 'خطة محدودة',
      planKindSnapshot: 'paid',
      priceMinorSnapshot: 4900,
      currencySnapshot: 'SAR',
      durationValueSnapshot: 1,
      durationUnitSnapshot: 'months',
      maxProductsSnapshot: 1,
      featuresSnapshotJson: [],
      termsSnapshot: '',
      startsAt: now,
      expiresAt: new Date(now.getTime() + 86_400_000),
      isFreePlan: false,
      isTrial: false,
      trialConsumedAt: null,
      freePlanActivatedCount: 0,
      isOverLimitBlocked: true,
      excessProductsCount: 2,
      manualPaymentStatus: 'unpaid',
      manualPaymentRef: null,
      paidAmountMinor: null,
      adminNote: null,
      suspensionReason: null,
      suspendedAt: null,
      lastRequestId: requestId,
      createdAt: now,
      updatedAt: now,
    };

    let approvalCommitted = false;
    let txKind = 0;

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const fakeDb = {
      ...makeQueryMock({
        select(table) {
          if (table === subscriptionRequests) return [{ storeId }];
          if (table === subscriptionNotificationSettings) return [];
          return [];
        },
        insert() {
          return undefined;
        },
      }),
      async transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
        txKind += 1;
        if (txKind === 1) {
          const tx = makeQueryMock({
            select(table) {
              if (table === stores) return [{ id: storeId }];
              if (table === vendorSubscriptions) return [committedSub];
              if (table === subscriptionRequests) {
                return approvalCommitted
                  ? [{ ...committedReq, requestStatus: 'completed' }]
                  : [committedReq];
              }
              if (table === products) {
                return [
                  { editorialStatus: 'published' },
                  { editorialStatus: 'published' },
                  { editorialStatus: 'rejected' },
                ];
              }
              if (table === subscriptionPayments) return [];
              return [];
            },
            update(table) {
              if (table === subscriptionRequests) approvalCommitted = true;
            },
            insert(table) {
              if (table === subscriptionHistory) return undefined;
            },
          });
          return fn(tx);
        }
        // Post-commit notification transactions fail (e.g. THREAD_CLOSED / transient DB error)
        throw new AppError(409, 'THREAD_CLOSED', 'vendor_admin thread is closed');
      },
    } as unknown as Db;

    try {
      const outcome = await approveSubscriptionRequest(fakeDb, requestId, adminId, {});
      expect(outcome.request.requestStatus).toBe('completed');
      expect(outcome.subscription.id).toBe(subId);
      expect(outcome.excessProductsCount).toBe(2);
      expect(errSpy).toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  it('retries dispatchSubscriptionNotification on MariaDB 11.8 ER_CHECKREAD (1020) and returns DEDUPED cleanly', async () => {
    let txCalls = 0;
    const fakeDb = {
      ...makeQueryMock({
        select(table) {
          if (table === subscriptionNotificationSettings) return [];
          return [];
        },
      }),
      async transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
        txCalls += 1;
        const attempt = txCalls;
        const tx = makeQueryMock({
          select(table) {
            if (table === stores) return [{ id: 'store-1', ownerUserId: 'vendor-1', name: 'Test store' }];
            if (table === subscriptionNotificationLogs) {
              if (attempt === 1) {
                throw { cause: { code: 'ER_CHECKREAD', errno: 1020 } };
              }
              return [{ id: 'existing-log-id', status: 'sent' }];
            }
            return [];
          },
        });
        return fn(tx);
      },
    } as unknown as Db;

    const res = await dispatchSubscriptionNotification(fakeDb, {
      storeId: 'store-1',
      subscriptionId: 'sub-1',
      eventType: 'request_approved',
      dedupeKey: 'req_approved:req-1',
      actorUserId: 'admin-1',
    });
    expect(txCalls).toBe(2);
    expect(res).toEqual({ sent: false, skippedReason: 'DEDUPED' });
  });
});
