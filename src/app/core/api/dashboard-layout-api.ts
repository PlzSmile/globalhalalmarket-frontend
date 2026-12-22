import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ApiItem } from '../models/auth';
import { SectionPlace } from '../../features/dashboard/layout';

/** 22 Dec 2026: the logged-in person's own dashboard arrangement (null = the standard layout). */
@Injectable({ providedIn: 'root' })
export class DashboardLayoutApi {
  private readonly http = inject(HttpClient);

  get(): Observable<SectionPlace[] | null> {
    return this.http.get<ApiItem<SectionPlace[] | null>>('/api/v1/me/dashboard-layout').pipe(map((r) => r.data));
  }

  save(layout: readonly SectionPlace[]): Observable<SectionPlace[]> {
    return this.http.put<ApiItem<SectionPlace[]>>('/api/v1/me/dashboard-layout', { layout }).pipe(map((r) => r.data));
  }

  reset(): Observable<void> {
    return this.http.delete<unknown>('/api/v1/me/dashboard-layout').pipe(map(() => undefined));
  }
}
