import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ApiItem } from '../models/auth';
import { Paginated } from '../models/catalogue';
import { ComplianceFilters, HistoryEntry, MarketBreakdown, ProductComplianceRow, ShipmentCheckResult, StatusOnDate, WhatIfResult } from '../models/compliance';
import { AuthorityCode } from '../models/markets';

@Injectable({ providedIn: 'root' })
export class ComplianceApi {
  private readonly http = inject(HttpClient);

  products(filters: ComplianceFilters): Observable<Paginated<ProductComplianceRow>> {
    let params = new HttpParams().set('page', String(filters.page));
    if (filters.market) { params = params.set('market', filters.market); }
    if (filters.status) { params = params.set('status', filters.status); }
    if (filters.supplier !== null) { params = params.set('supplier', String(filters.supplier)); }
    if (filters.search) { params = params.set('search', filters.search); }
    return this.http.get<Paginated<ProductComplianceRow>>('/api/v1/compliance/products', { params });
  }

  product(id: number): Observable<readonly MarketBreakdown[]> {
    return this.http.get<ApiItem<readonly MarketBreakdown[]>>(`/api/v1/compliance/products/${id}`).pipe(map((r) => r.data));
  }

  history(id: number, page: number): Observable<Paginated<HistoryEntry>> {
    return this.http.get<Paginated<HistoryEntry>>(`/api/v1/compliance/products/${id}/history`, { params: new HttpParams().set('page', String(page)) });
  }

  /** Phase 7b: the audit pack of one product for one market (ZIP: summary PDF + CSV + certificate files). */
  auditPack(id: number, market: AuthorityCode, format: 'zip' | 'pdf' | 'csv' = 'zip'): Observable<HttpResponse<Blob>> {
    const params = new HttpParams().set('market', market).set('format', format);
    return this.http.get(`/api/v1/products/${id}/audit-pack`, { params, responseType: 'blob', observe: 'response' });
  }

  /** 21 Dec 2026: which products would turn red if this certifier lost its recognition (read-only). */
  whatIf(bodyId: number): Observable<WhatIfResult> {
    return this.http.get<ApiItem<WhatIfResult>>(`/api/v1/what-if/bodies/${bodyId}`).pipe(map((r) => r.data));
  }

  /** 15 Dec 2026: is the product still OK in one market on the arrival date (ISO dates)? */
  shipmentCheck(id: number, market: AuthorityCode, arriveOn: string, shipOn: string | null): Observable<ShipmentCheckResult> {
    return this.http.get<ApiItem<ShipmentCheckResult>>(`/api/v1/products/${id}/shipment-check`, { params: shipmentParams(market, arriveOn, shipOn) }).pipe(map((r) => r.data));
  }

  /** The same answer as a one-page PDF (Pro and Consultant plans). */
  shipmentCheckPdf(id: number, market: AuthorityCode, arriveOn: string, shipOn: string | null): Observable<HttpResponse<Blob>> {
    const params = shipmentParams(market, arriveOn, shipOn).set('format', 'pdf');
    return this.http.get(`/api/v1/products/${id}/shipment-check`, { params, responseType: 'blob', observe: 'response' });
  }

  statusOn(id: number, isoDate: string): Observable<StatusOnDate> {
    return this.http.get<ApiItem<StatusOnDate>>(`/api/v1/compliance/products/${id}/history`, { params: new HttpParams().set('on', isoDate) }).pipe(map((r) => r.data));
  }
}

function shipmentParams(market: AuthorityCode, arriveOn: string, shipOn: string | null): HttpParams {
  const params = new HttpParams().set('market', market).set('arrive_on', arriveOn);
  return shipOn ? params.set('ship_on', shipOn) : params;
}
