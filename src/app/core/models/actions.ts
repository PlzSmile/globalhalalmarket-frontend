/** 21 Dec 2026: Actions list (GET /api/v1/actions). Opened and closed automatically from the compliance results. */
import { AuthorityCode } from './markets';

export type ActionState = 'open' | 'closed';
export type ActionCloseReason = 'fixed' | 'market_removed';
export type ActionStatus = 'red' | 'amber';

export interface ActionOwner { readonly id: number; readonly name: string; }

export interface ActionItem {
  readonly id: number;
  readonly product: { readonly id: number; readonly name: string };
  readonly market: { readonly code: AuthorityCode; readonly short_name: string };
  readonly status_at_open: ActionStatus;
  readonly worst_status: ActionStatus;
  readonly current_status: 'red' | 'amber' | 'green' | null;
  readonly reason: string | null;
  readonly owner: ActionOwner | null;
  readonly due_on: string | null;
  readonly overdue: boolean;
  readonly note: string | null;
  readonly opened_at: string;
  readonly closed_at: string | null;
  readonly closed_reason: ActionCloseReason | null;
  readonly closed_label: string | null;
}

export interface ActionSummary { readonly open: number; readonly overdue: number; readonly mine: number; /** Suppliers with answers to follow up (27 Dec 2026). */ readonly follow_ups?: number; }

export interface ActionQuery {
  readonly state: ActionState;
  readonly owner?: 'me' | 'none' | null;
  readonly overdue?: boolean;
  readonly market?: AuthorityCode | null;
  readonly page?: number;
}

export interface ActionChanges {
  readonly owner_user_id?: number | null;
  readonly due_on?: string | null;
  readonly note?: string | null;
}
