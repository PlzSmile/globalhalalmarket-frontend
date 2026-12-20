import { PlanKey } from './auth';

/** Phase 7a: what the company can do right now (decided by the server). */
export type AccessState = 'subscribed' | 'free' | 'trial' | 'read_only';
export type BillingInterval = 'monthly' | 'yearly';

export interface PlanLimits { readonly suppliers: number | null; readonly markets: number | null; readonly users: number; }
export interface PlanUsage { readonly suppliers: number; readonly markets: number; readonly users: number; }

/** A promo code's lower price (pence) and how long it lasts ("for the first 3 months"; null = every payment). */
export interface PlanOffer { readonly price: number; readonly lasts_for: string | null; }

export interface OfferedPlan {
  readonly plan: PlanKey;
  readonly name: string;
  readonly description: string | null;
  readonly limits: PlanLimits;
  /** What the plan adds on top of its limits (same list as the public Pricing page). */
  readonly extras: readonly string[];
  /** Pence (GBP, excluding VAT); null when not offered. */
  readonly monthly: number | null;
  readonly yearly: number | null;
  /** 20 Dec 2026: the offer price for this plan and period (same as /pricing), or null for the normal price. */
  readonly offer_monthly: PlanOffer | null;
  readonly offer_yearly: PlanOffer | null;
  /** Published to Stripe, so the checkout can open. */
  readonly can_buy_monthly: boolean;
  readonly can_buy_yearly: boolean;
}

export interface NextPayment { readonly date: string; /** Pence. */ readonly amount: number; readonly currency: string; }

export interface Billing {
  readonly state: AccessState;
  readonly plan: PlanKey;
  readonly plan_label: string;
  readonly interval: BillingInterval | null;
  readonly ends_on: string | null;
  readonly next_payment: NextPayment | null;
  readonly cancelled: boolean;
  readonly past_due: boolean;
  readonly can_manage: boolean;
  readonly usage: PlanUsage;
  readonly limits: PlanLimits;
  readonly plans: readonly OfferedPlan[];
  /** 20 Dec 2026: what every plan includes (same list as /pricing), shown under the plan cards. */
  readonly every_plan: readonly EveryPlanFeature[];
}

export interface EveryPlanFeature { readonly name: string; readonly text: string; }

export interface Invoice { readonly id: string; readonly date: string; readonly total: number; readonly currency: string; readonly status: string; }

/** Body of a 422 when adding something would pass the plan limit. */
export interface PlanLimitError { readonly code: 'plan_limit'; readonly limit: keyof PlanLimits; readonly allowed: number; readonly message: string; }
