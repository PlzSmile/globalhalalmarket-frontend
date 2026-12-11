/** Mirrors GET/PUT /api/v1/markets (App\Http\Resources\MarketOptionResource). */
export type AuthorityCode = 'BPJPH' | 'JAKIM' | 'MOIAT' | 'GAC' | 'CICOT' | 'MOPH' | 'SFDA' | 'MUIS' | 'HAK' | 'PHA';

export interface MarketOption {
  readonly code: AuthorityCode;
  readonly market: string;
  readonly market_slug: string;
  readonly authority: string;
  readonly country_code: string;
  readonly data_note: string | null;
  readonly selected: boolean;
}

/** 5 Dec 2026: the list plus how many markets the plan allows (null = every market), for the locked rows. */
export interface MarketChoices {
  readonly markets: readonly MarketOption[];
  readonly allowed: number | null;
  readonly plan: string;
}

/** 5 Nov 2026 (Bilal): every market is shown with its country, e.g. "Indonesia · BPJPH". */
export const MARKET_LABELS: Record<AuthorityCode, string> = {
  BPJPH: 'Indonesia · BPJPH', JAKIM: 'Malaysia · JAKIM', MOIAT: 'UAE · MoIAT',
  GAC: 'Gulf · GAC', CICOT: 'Thailand · CICOT', MOPH: 'Qatar · MoPH', SFDA: 'Saudi Arabia · SFDA', // 22 Nov 2026: were shown as bare codes
  MUIS: 'Singapore · MUIS', // 1 Dec 2026
  HAK: 'Türkiye · HAK', // 9 Dec 2026
  PHA: 'Pakistan · PHA', // 11 Dec 2026
};

export function marketLabel(code: AuthorityCode | string | null | undefined): string {
  return code ? (MARKET_LABELS[code as AuthorityCode] ?? code) : '';
}
