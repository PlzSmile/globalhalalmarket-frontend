/** Public list facts for the login page's side panel (GET /api/v1/highlights). */

/** One official list: authority short name, its market ("Gulf" for GAC) and the recognised bodies on it today. */
export interface MarketCount { readonly name: string; readonly country: string; readonly recognised: number; }

export interface Highlights {
  readonly bodies: number;
  readonly markets: readonly MarketCount[];
}
