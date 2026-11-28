import { describe, expect, it } from 'vitest';
import {
  addMoney,
  applyBps,
  largestRemainder,
  money,
  subMoney,
} from '../../src/shared/money.js';
import { AppError } from '../../src/shared/errors.js';

describe('money primitives', () => {
  it('rejects mixed currencies and non-integer minor units', () => {
    expect(() => addMoney(money('SAR', 100), money('USD', 100))).toThrow(
      AppError,
    );
    expect(() => money('SAR', 10.5)).toThrow(AppError);
    expect(() => money('XXX', 10)).toThrow(AppError);
  });

  it('adds/subtracts within one currency', () => {
    expect(addMoney(money('SAR', 90), money('SAR', 10)).minor).toBe(100);
    expect(subMoney(money('SAR', 90), money('SAR', 40)).minor).toBe(50);
  });

  it('applies bps with integer round-half-up and no floats', () => {
    expect(applyBps(10_000, 500)).toBe(500); // 100.00 * 5% = 5.00
    expect(applyBps(1, 5_000)).toBe(1); // 0.01 * 50% rounds half up
    expect(applyBps(3, 5_000)).toBe(2); // 1.5 → 2
    expect(applyBps(-100, 1_000)).toBe(-10); // refunds scale symmetrically
  });
});

describe('largest remainder allocation (DEC-17 أ)', () => {
  it('shares sum exactly to the total in every case', () => {
    const cases: Array<[number, number[]]> = [
      [100, [1, 1, 1]],
      [7, [1, 1, 1]],
      [1, [3, 4, 5]],
      [90, [50, 30, 20]],
      [33, [1, 1, 1, 1]],
      [10_007, [12_345, 6_789, 1]],
    ];
    for (const [total, weights] of cases) {
      const shares = largestRemainder(total, weights);
      expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
      expect(shares.every((s) => s >= 0)).toBe(true);
      expect(shares).toHaveLength(weights.length);
    }
  });

  it('never produces negative shares for zero-weight members', () => {
    const shares = largestRemainder(10, [0, 5, 5]);
    expect(shares).toEqual([0, 5, 5]);
  });

  it('rejects a zero weight sum explicitly (no implicit equal split)', () => {
    try {
      largestRemainder(10, [0, 0]);
      expect.unreachable('should throw');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe('WEIGHT_SUM_ZERO');
    }
  });

  it('rejects negative totals or invalid weights', () => {
    expect(() => largestRemainder(-1, [1])).toThrow(AppError);
    expect(() => largestRemainder(10, [1, -1])).toThrow(AppError);
    expect(() => largestRemainder(10, [])).toThrow(AppError);
    expect(() => largestRemainder(1.5, [1])).toThrow(AppError);
  });

  it('is deterministic including equal-remainder tie-breaks by order', () => {
    const a = largestRemainder(10, [1, 1, 1, 1]);
    const b = largestRemainder(10, [1, 1, 1, 1]);
    expect(a).toEqual(b);
    // 10/4 → base 2 each, leftover 2 → first two in index order win.
    expect(a).toEqual([3, 3, 2, 2]);

    // Custom order flips which equal-remainder member gets the extra unit.
    const ordered = largestRemainder(10, [1, 1, 1, 1], { order: [3, 2, 1, 0] });
    expect(ordered).toEqual([2, 2, 3, 3]);
  });

  it('gives the largest fractional remainder the extra unit', () => {
    // total 10, weights [1,2,3] → exact 1.666.., 3.333.., 5.0 → base [1,3,5],
    // leftover 1 goes to weight 1 (fraction .666 > .333 > 0).
    expect(largestRemainder(10, [1, 2, 3])).toEqual([2, 3, 5]);
  });

  it('splits zero total to all-zero shares', () => {
    expect(largestRemainder(0, [1, 2, 3])).toEqual([0, 0, 0]);
  });

  it('handles very large totals without float error', () => {
    const total = 9_007_199_254_740_991; // Number.MAX_SAFE_INTEGER
    const shares = largestRemainder(total, [1, 1]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
  });
});

describe('applyBps explicit safe bound (review fix)', () => {
  it('throws AMOUNT_OVERFLOW instead of silently narrowing beyond MAX_SAFE', () => {
    const M = Number.MAX_SAFE_INTEGER;
    // M * huge bps / 10000 lands far outside the safe range.
    expect(() => applyBps(M, 20_000)).toThrowError(
      expect.objectContaining({ code: 'AMOUNT_OVERFLOW' }),
    );
    // Boundary stays exact.
    expect(applyBps(M, 0)).toBe(0);
    expect(applyBps(1, 10_000)).toBe(1);
  });
});
