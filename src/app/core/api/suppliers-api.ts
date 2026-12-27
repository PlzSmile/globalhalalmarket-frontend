import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ApiItem } from '../models/auth';
import { FollowUpRow, FollowUpState } from '../models/questionnaires';
import { LinkTarget, NamedRef, Paginated, SupplierDetail, SupplierInput, SupplierOption, SupplierPage } from '../models/catalogue';
import { SupplierScorecard, SupplierStanding } from '../models/scorecard';
import { linkBody, listParams } from './products-api';

@Injectable({ providedIn: 'root' })
export class SuppliersApi {
  private readonly http = inject(HttpClient);

  list(search: string, page: number, standing: SupplierStanding | null = null): Observable<SupplierPage> {
    return this.http.get<SupplierPage>('/api/v1/suppliers', { params: standing ? listParams(search, page).set('standing', standing) : listParams(search, page) });
  }

  scorecard(id: number): Observable<SupplierScorecard> {
    return this.http.get<ApiItem<SupplierScorecard>>(`/api/v1/suppliers/${id}/scorecard`).pipe(map((r) => r.data));
  }

  /** What was on screen, so answers that arrive or change meanwhile are not marked unseen. */
  followUp(id: number, requestIds: readonly number[], answeredUntil: string, note: string | null): Observable<SupplierScorecard> {
    return this.http.post<ApiItem<SupplierScorecard>>(`/api/v1/suppliers/${id}/followed-up`, { request_ids: requestIds, answered_until: answeredUntil, note }).pipe(map((r) => r.data));
  }

  /** The comment of answers already followed up; null removes it. */
  saveFollowUpNote(id: number, requestId: number, note: string | null): Observable<void> {
    return this.http.put<void>(`/api/v1/suppliers/${id}/upload-requests/${requestId}/follow-up-note`, { note });
  }

  followUps(state: FollowUpState, page: number): Observable<Paginated<FollowUpRow>> {
    return this.http.get<Paginated<FollowUpRow>>('/api/v1/follow-ups', { params: page > 1 ? { state, page } : { state } });
  }

  /** For the LinkPicker: first page of matches as id/name pairs. */
  search(text: string): Observable<readonly NamedRef[]> {
    return this.list(text, 1).pipe(map((page) => page.data.map(({ id, name }) => ({ id, name }))));
  }

  /** 22 Dec 2026: suppliers with their details, for the product page's dropdown. */
  options(text: string): Observable<readonly SupplierOption[]> {
    return this.http.get<ApiItem<readonly SupplierOption[]>>('/api/v1/suppliers/options', { params: text ? { search: text } : {} }).pipe(map((r) => r.data));
  }

  get(id: number): Observable<SupplierDetail> {
    return this.http.get<ApiItem<SupplierDetail>>(`/api/v1/suppliers/${id}`).pipe(map((r) => r.data));
  }

  create(input: SupplierInput): Observable<SupplierDetail> {
    return this.http.post<ApiItem<SupplierDetail>>('/api/v1/suppliers', input).pipe(map((r) => r.data));
  }

  update(id: number, input: SupplierInput): Observable<SupplierDetail> {
    return this.http.patch<ApiItem<SupplierDetail>>(`/api/v1/suppliers/${id}`, input).pipe(map((r) => r.data));
  }

  remove(id: number): Observable<void> {
    return this.http.delete<void>(`/api/v1/suppliers/${id}`);
  }

  linkIngredient(supplierId: number, target: LinkTarget): Observable<SupplierDetail> {
    return this.http.post<ApiItem<SupplierDetail>>(`/api/v1/suppliers/${supplierId}/ingredients`, linkBody(target, 'ingredient_id')).pipe(map((r) => r.data));
  }

  unlinkIngredient(supplierId: number, ingredientId: number): Observable<void> {
    return this.http.delete<void>(`/api/v1/suppliers/${supplierId}/ingredients/${ingredientId}`);
  }
}
