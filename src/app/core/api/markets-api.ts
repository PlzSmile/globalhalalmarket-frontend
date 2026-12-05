import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ApiItem } from '../models/auth';
import { AuthorityCode, MarketChoices, MarketOption } from '../models/markets';

interface MarketsResponse { readonly data: readonly MarketOption[]; readonly meta?: { readonly allowed_markets: number | null; readonly plan: string } }

@Injectable({ providedIn: 'root' })
export class MarketsApi {
  private readonly http = inject(HttpClient);

  list(): Observable<readonly MarketOption[]> {
    return this.http.get<ApiItem<readonly MarketOption[]>>('/api/v1/markets').pipe(map((r) => r.data));
  }

  /** The list with the plan's market allowance (dashboard menu, first-run dialog, Settings). */
  choices(): Observable<MarketChoices> {
    return this.http.get<MarketsResponse>('/api/v1/markets').pipe(
      map((r) => ({ markets: r.data, allowed: r.meta?.allowed_markets ?? null, plan: r.meta?.plan ?? '' })),
    );
  }

  update(codes: readonly AuthorityCode[]): Observable<readonly MarketOption[]> {
    return this.http.put<ApiItem<readonly MarketOption[]>>('/api/v1/markets', { authority_codes: codes }).pipe(map((r) => r.data));
  }
}
