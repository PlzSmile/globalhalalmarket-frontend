import { ComplianceStatus } from './compliance';

/** 26 Dec 2026: the supplier scorecard. Mirrors App\Enums\SupplierStanding and SupplierScorecardResource. */
export type SupplierStanding = 'at_risk' | 'missing' | 'some_markets' | 'attention' | 'good' | 'unknown';

export interface SupplierScorecard {
  readonly standing: SupplierStanding;
  /** Worst first. */
  readonly reasons: readonly string[];
  readonly certificates: { readonly valid: number; readonly expiring: number; readonly expired: number; readonly missing: number; readonly waiting: number };
  /** Median days to a reply; null until there are two replies. */
  readonly reply_days: number | null;
  readonly replies: number;
  readonly answers_to_check: number;
  readonly check_request_ids: readonly number[];
  /** When the newest of those answers arrived. */
  readonly checks_until: string | null;
  /** 28 Dec 2026: products sold where a Halal Certifier is not accepted (the first few), and how many there are. */
  readonly refused_products?: readonly { readonly id: number; readonly name: string }[];
  readonly refused_products_count?: number;
}

/** null colour = no judgement yet. */
export const STANDINGS: Readonly<Record<SupplierStanding, { readonly label: string; /** For the narrow place in the list. */ readonly short?: string; readonly colour: ComplianceStatus | null }>> = {
  at_risk: { label: 'At risk', colour: 'red' },
  missing: { label: 'Certificate needed', colour: 'amber' },
  some_markets: { label: 'Not accepted in some markets', short: 'Some markets only', colour: 'amber' },
  attention: { label: 'Needs attention', colour: 'amber' },
  good: { label: 'Good', colour: 'green' },
  unknown: { label: 'Not enough information', colour: null },
};
