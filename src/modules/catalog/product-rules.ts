import { badRequest, conflict } from '../../shared/errors.js';
import type { ProfileRow } from '../core/profile-read.js';

export const AVAILABILITY_STATES = [
  'available',
  'unavailable_hidden',
  'coming_soon',
] as const;
export type AvailabilityState = (typeof AVAILABILITY_STATES)[number];

/**
 * Profile-dependent product rules (v4 §4/§5):
 *  - QuantityTracked: variants carry integer stock pairs; no fake numbers in
 *    catalog mode; the three availability states exist only in catalog mode.
 *  - DEC-16 (أ): on_hold stores keep full editorial rights (publish allowed);
 *    disabled stores cannot publish.
 */
export function assertVariantStock(
  profile: ProfileRow,
  stockOnHand: number | null | undefined,
): number | null {
  if (profile.availabilityMode === 'quantity') {
    if (stockOnHand === null || stockOnHand === undefined) {
      throw badRequest(
        'STOCK_REQUIRED',
        'QuantityTracked mode requires stockOnHand (integer >= 0) for every variant',
      );
    }
    if (!Number.isInteger(stockOnHand) || stockOnHand < 0) {
      throw badRequest('STOCK_INVALID', 'stockOnHand must be an integer >= 0');
    }
    return stockOnHand;
  }
  // CatalogAvailability: no quantities at all (no fake stock).
  if (stockOnHand !== null && stockOnHand !== undefined) {
    throw badRequest(
      'STOCK_NOT_ALLOWED',
      'CatalogAvailability mode must not carry stock numbers',
    );
  }
  return null;
}

export function assertAvailabilityState(
  profile: ProfileRow,
  state: AvailabilityState,
): void {
  if (profile.availabilityMode === 'quantity' && state !== 'available') {
    throw badRequest(
      'PROFILE_RULE',
      'availability states (hidden/coming_soon) exist only in CatalogAvailability mode',
    );
  }
}

/** Publishing requires an eligible store; on_hold keeps editorial rights (DEC-16). */
export function assertStoreCanPublish(storeStatus: string): void {
  if (
    storeStatus !== 'approved' &&
    storeStatus !== 'selling_enabled' &&
    storeStatus !== 'on_hold'
  ) {
    throw conflict(
      'STORE_NOT_PUBLISHABLE',
      `store status "${storeStatus}" cannot publish products (needs approved, selling_enabled or on_hold)`,
    );
  }
}
