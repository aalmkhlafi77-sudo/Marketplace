/**
 * Centralized M08 Business Policies (R13 & Deliverable 07 — Pending Owner Sign-Off)
 *
 * IMPORTANT: The policy values below represent the isolated **initial operating defaults**
 * shipped with M08-R2. Several product/commercial decisions (indicated per policy) remain
 * pending formal owner sign-off and may be adjusted cleanly in this single module without
 * hunting across lifecycle, requests, or UI handlers, and without retroactive mutation of
 * existing `vendor_subscriptions` or `subscription_requests` snapshots.
 */
export const SUBSCRIPTION_POLICIES = {
  /**
   * Policy 1: Upgrade / Downgrade timing & proration.
   * [PENDING OWNER SIGN-OFF]: Confirmed initial default is immediate switch with full target
   * period and zero automated monetary proration (financial settlement handled manually in
   * `subscription_payments`). Changing to proration or end-of-cycle scheduling only affects
   * future approvals/transitions.
   */
  planSwitchTiming: 'immediate_full_period_no_proration' as const,

  /**
   * Policy 2: Re-eligibility for free plans after previous paid/free usage.
   * [PENDING OWNER SIGN-OFF]: Initial default permits vendors to request a free plan again
   * subject to admin approval; `maxFreePlanActivationsPerStore = null` imposes no hard cap yet,
   * while `vendor_subscriptions.free_plan_activated_count` already tracks activations so a cap
   * (e.g. `1`) can be enabled here later with zero schema changes.
   */
  freePlanReEligibility: 'allow_subject_to_admin_approval' as const,
  maxFreePlanActivationsPerStore: null as number | null,

  /**
   * Policy 3: Trial eligibility & strict configuration.
   * - Self-service trials are once per store (checked via trialConsumedAt).
   * - Never silently invent a fallback trial duration (e.g. 7 days) when plan.trialDays === 0.
   *   Admin/vendor trial activation requires plan.trialDays > 0 or explicit durationDaysOverride.
   */
  trialEligibility: 'once_per_store_strict_trial_days' as const,
  allowRepeatSelfServiceTrial: false,
  requireExplicitTrialDays: true,

  /**
   * Policy 4: Unpaid subscription activation & revenue recognition.
   * - Admin approval/assignment is strictly decoupled from payment confirmation.
   * - Paid plans default to 'unpaid' unless an explicit confirmed payment ('paid' + amountMinor > 0)
   *   is recorded. Only confirmed 'paid' entries in subscription_payments count toward revenue.
   */
  unpaidActivationAllowed: true,
  defaultPaidAssignmentPaymentStatus: 'unpaid' as const,
  requireExplicitPaidAmountForConfirmedPayment: true,

  /**
   * Policy 5: Catalog mutation scope under suspended / expired / over-limit states.
   * [PENDING OWNER SIGN-OFF]:
   * - 'suspended' & 'expired': block create, edit, publish, archive, and store profile updates;
   *   read-only viewing and safe product deletion remain permitted so merchants never lose
   *   remediation paths.
   * - 'over_limit': block create, edit, and publish; permit safe deletion and archiving so
   *   merchants can reduce counted products back within quota (`draft`, `pending_review`,
   *   `published`, `rejected` count toward quota while `archived` does not).
   */
  suspendedOrExpiredCatalogPolicy: 'read_and_safe_delete_only' as const,
  overLimitCatalogPolicy: 'allow_archive_and_safe_delete_only' as const,

  /**
   * Policy 6: Expired / over-limit public storefront visibility.
   * - Hide store and products strictly from public storefront endpoints, browse, checkout, and
   *   customer-vendor messaging while preserving all vendor data intact for remediation/renewal.
   */
  expiredPublicVisibility: 'strict_hide_preserve_data' as const,
} as const;

export type SubscriptionPolicies = typeof SUBSCRIPTION_POLICIES;

export function resolveTrialDurationDays(
  planTrialDays: number,
  durationDaysOverride?: number,
): number | null {
  if (durationDaysOverride !== undefined && durationDaysOverride > 0) {
    return durationDaysOverride;
  }
  if (planTrialDays > 0) {
    return planTrialDays;
  }
  return null;
}

export function canRequestFreePlanAgain(freePlanActivatedCount: number): boolean {
  const limit = SUBSCRIPTION_POLICIES.maxFreePlanActivationsPerStore;
  if (limit === null) return true;
  return freePlanActivatedCount < limit;
}
