/**
 * Store lifecycle — explicit transitions only (v2 §10.4, workorder §5.2).
 * DEC-16 (approved أ): `on_hold` blocks NEW sales while preserving product
 * editorial state; it never cancels orders, creates refunds, or mutates
 * entitlements. Re-enabling is an audited admin action.
 */

export const STORE_STATUSES = [
  'registered',
  'pending_review',
  'approved',
  'selling_enabled',
  'on_hold',
  'disabled',
] as const;

export type StoreStatus = (typeof STORE_STATUSES)[number];

export type StoreAction =
  | 'submit'
  | 'review_approve'
  | 'review_reject'
  | 'enable'
  | 'hold'
  | 'resume'
  | 'disable';

export interface TransitionRule {
  from: StoreStatus[];
  to: StoreStatus;
  actor: 'vendor' | 'admin';
  reasonRequired?: boolean;
  noteRequired?: boolean;
}

export const TRANSITIONS: Record<StoreAction, TransitionRule> = {
  submit: { from: ['registered'], to: 'pending_review', actor: 'vendor' },
  review_approve: {
    from: ['pending_review'],
    to: 'approved',
    actor: 'admin',
  },
  review_reject: {
    from: ['pending_review'],
    to: 'registered',
    actor: 'admin',
    noteRequired: true,
  },
  enable: { from: ['approved'], to: 'selling_enabled', actor: 'admin' },
  hold: {
    from: ['approved', 'selling_enabled'],
    to: 'on_hold',
    actor: 'admin',
    reasonRequired: true,
  },
  resume: { from: ['on_hold'], to: 'selling_enabled', actor: 'admin' },
  disable: {
    from: [
      'registered',
      'pending_review',
      'approved',
      'selling_enabled',
      'on_hold',
    ],
    to: 'disabled',
    actor: 'admin',
    reasonRequired: true,
  },
};

export function canTransition(
  action: StoreAction,
  current: string,
): TransitionRule | null {
  const rule = TRANSITIONS[action];
  if (!rule) return null;
  return rule.from.includes(current as StoreStatus) ? rule : null;
}

/** New sales are allowed only while selling_enabled (DEC-16 blocks on_hold). */
export function storeBlocksNewSales(status: string): boolean {
  return status !== 'selling_enabled';
}

/** Public store pages: pre-founding states stay hidden; on_hold remains visible. */
export function storeVisiblePublicly(status: string): boolean {
  return (
    status === 'approved' ||
    status === 'selling_enabled' ||
    status === 'on_hold'
  );
}
