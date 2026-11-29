import { AppError } from './errors.js';

/**
 * Money primitives — integer minor units only, never floating point
 * (workorder §7.1). All split/distribution rules follow approved DEC-17:
 * largest remainder, non-negative weights with a positive sum, fixed
 * tie-break, exact sum equality, no balancing entries.
 */

export interface Money {
  currency: string;
  minor: number; // integer count of minor units
}

/** Fixture currencies for v1 — production choice is a founding decision. */
export const CURRENCIES: Record<string, { decimals: number; symbol: string }> = {
  SAR: { decimals: 2, symbol: 'ر.س' },
  AED: { decimals: 2, symbol: 'د.إ' },
  USD: { decimals: 2, symbol: '$' },
  EUR: { decimals: 2, symbol: '€' },
  KWD: { decimals: 3, symbol: 'د.ك' },
  QAR: { decimals: 2, symbol: 'ر.ق' },
  BHD: { decimals: 3, symbol: 'د.ب' },
  OMR: { decimals: 3, symbol: 'ر.ع' },
  JOD: { decimals: 2, symbol: 'د.أ' },
  EGP: { decimals: 2, symbol: 'ج.م' },
};

export function isSupportedCurrency(code: string): boolean {
  return Object.prototype.hasOwnProperty.call(CURRENCIES, code);
}

export function assertMinorInt(value: number, what = 'amount'): number {
  if (!Number.isInteger(value)) {
    throw new AppError(400, 'NOT_MINOR_INT', `${what} must be an integer of minor units`);
  }
  if (!Number.isSafeInteger(value)) {
    throw new AppError(400, 'AMOUNT_OVERFLOW', `${what} exceeds safe integer range`);
  }
  return value;
}

export function money(currency: string, minor: number): Money {
  if (!isSupportedCurrency(currency)) {
    throw new AppError(400, 'CURRENCY_UNSUPPORTED', `unsupported currency ${currency}`);
  }
  assertMinorInt(minor, 'money');
  return { currency, minor };
}

export function addMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new AppError(400, 'CURRENCY_MIXED', 'cannot add two currencies');
  }
  return { currency: a.currency, minor: assertMinorInt(a.minor + b.minor, 'sum') };
}

export function subMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new AppError(400, 'CURRENCY_MIXED', 'cannot subtract two currencies');
  }
  return { currency: a.currency, minor: assertMinorInt(a.minor - b.minor, 'difference') };
}

/**
 * Computes `minor * bps / 10000` with commercial round-half-up using BigInt
 * integer math (no float). This is the *base amount* rounding policy; it is
 * independent of remainder distribution (ADR-003 / DEC-17).
 */
export function applyBps(minor: number, bps: number): number {
  assertMinorInt(minor, 'amount');
  if (!Number.isInteger(bps) || bps < 0) {
    throw new AppError(400, 'INVALID_BPS', 'bps must be a non-negative integer');
  }
  const m = BigInt(minor);
  const b = BigInt(bps);
  const scaled = m * b; // may be negative for negative minor (refunds)
  const positive = scaled >= 0n;
  const abs = positive ? scaled : -scaled;
  const rounded = (abs * 2n + 10_000n) / 20_000n; // round half up on |x|
  const result = positive ? rounded : -rounded;
  // Explicit safe bound — never silently narrow outside MAX_SAFE_INTEGER.
  if (result > BigInt(Number.MAX_SAFE_INTEGER) || result < -BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new AppError(400, 'AMOUNT_OVERFLOW', 'applyBps result exceeds safe integer range');
  }
  return Number(result);
}

export interface AllocationOptions {
  /**
   * Deterministic tie-break: when remainders are equal, the lower index in
   * this order wins. Callers pass original share order (e.g. line_ref asc).
   */
  order?: number[];
}

/**
 * Splits `totalMinor` across `weights` in integer minor units using the
 * largest-remainder method (approved DEC-17):
 *  - inputs: total >= 0 integer; weights: non-negative integers, sum > 0
 *    (sum = 0 is rejected explicitly — no implicit equal split);
 *  - every share >= 0; shares sum EXACTLY to total (no balancing entry);
 *  - deterministic: equal fractional remainders break by `order` (default:
 *    original index), so identical inputs always produce identical output.
 */
export function largestRemainder(
  totalMinor: number,
  weights: number[],
  options: AllocationOptions = {},
): number[] {
  assertMinorInt(totalMinor, 'total');
  if (totalMinor < 0) {
    throw new AppError(400, 'INVALID_ALLOCATION', 'total must be >= 0');
  }
  if (weights.length === 0) {
    throw new AppError(400, 'INVALID_ALLOCATION', 'weights must not be empty');
  }
  let sum = 0n;
  for (const w of weights) {
    if (!Number.isInteger(w) || w < 0) {
      throw new AppError(
        400,
        'INVALID_ALLOCATION',
        'weights must be non-negative integers',
      );
    }
    sum += BigInt(w);
  }
  if (sum === 0n) {
    throw new AppError(
      400,
      'WEIGHT_SUM_ZERO',
      'weight sum must be positive — no implicit equal split',
    );
  }

  const total = BigInt(totalMinor);
  const bases: number[] = [];
  const remainders: { idx: number; rem: bigint }[] = [];
  let allocated = 0n;
  for (let i = 0; i < weights.length; i++) {
    const w = BigInt(weights[i]!);
    const exact = total * w;
    const base = exact / sum;
    bases.push(Number(base));
    allocated += base;
    remainders.push({ idx: i, rem: exact % sum });
  }

  let leftover = Number(total - allocated);
  const order = options.order;
  remainders.sort((a, b) => {
    if (a.rem !== b.rem) return a.rem > b.rem ? -1 : 1;
    const aOrder = order ? order.indexOf(a.idx) : a.idx;
    const bOrder = order ? order.indexOf(b.idx) : b.idx;
    return aOrder - bOrder;
  });
  for (const entry of remainders) {
    if (leftover <= 0) break;
    bases[entry.idx]! += 1;
    leftover -= 1;
  }

  return bases;
}
