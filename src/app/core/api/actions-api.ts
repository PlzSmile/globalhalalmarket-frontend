import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ApiItem } from '../models/auth';
import { Paginated } from '../models/catalogue';
import { ActionChanges, ActionItem, ActionOwner, ActionQuery, ActionSummary } from '../models/actions';

/** 21 Dec 2026: Actions list. */
@Injectable({ providedIn: 'root' })
export class ActionsApi {
  private readonly http = inject(HttpClient);

  list(query: ActionQuery): Observable<Paginated<ActionItem>> {
    let params = new HttpParams().set('state', query.state);
    if (query.owner) { params = params.set('owner', query.owner); }
    if (query.overdue) { params = params.set('overdue', '1'); }
    if (query.market) { params = params.set('market', query.market); }
    if (query.page && query.page > 1) { params = params.set('page', String(query.page)); }
    return this.http.get<Paginated<ActionItem>>('/api/v1/actions', { params });
  }

  get(id: number): Observable<ActionItem> {
    return this.http.get<ApiItem<ActionItem>>(`/api/v1/actions/${id}`).pipe(map((r) => r.data));
  }

  summary(): Observable<ActionSummary> {
    return this.http.get<ApiItem<ActionSummary>>('/api/v1/actions/summary').pipe(map((r) => r.data));
  }

  owners(): Observable<readonly ActionOwner[]> {
    return this.http.get<ApiItem<readonly ActionOwner[]>>('/api/v1/actions/owners').pipe(map((r) => r.data));
  }

  update(id: number, changes: ActionChanges): Observable<ActionItem> {
    return this.http.patch<ApiItem<ActionItem>>(`/api/v1/actions/${id}`, changes).pipe(map((r) => r.data));
  }

  forProduct(productId: number): Observable<readonly ActionItem[]> {
    return this.http.get<ApiItem<readonly ActionItem[]>>(`/api/v1/products/${productId}/actions`).pipe(map((r) => r.data));
  }
}
