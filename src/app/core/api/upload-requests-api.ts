import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ApiItem } from '../models/auth';
import { HalalQuestionLists, QuestionDraft, SupplierQuestionnaire } from '../models/questionnaires';
import { SendUploadRequestInput, SentUploadRequest, UploadRequestItem } from '../models/upload-requests';

@Injectable({ providedIn: 'root' })
export class UploadRequestsApi {
  private readonly http = inject(HttpClient);

  list(supplierId: number): Observable<readonly UploadRequestItem[]> {
    return this.http.get<ApiItem<readonly UploadRequestItem[]>>(`/api/v1/suppliers/${supplierId}/upload-requests`).pipe(map((r) => r.data));
  }

  send(supplierId: number, input: SendUploadRequestInput): Observable<SentUploadRequest> {
    return this.http.post<ApiItem<SentUploadRequest>>(`/api/v1/suppliers/${supplierId}/upload-requests`, input).pipe(map((r) => r.data));
  }

  /** The halal questions sent to this supplier and the answers, newest first (25 Dec 2026). */
  questionnaires(supplierId: number): Observable<readonly SupplierQuestionnaire[]> {
    return this.http.get<ApiItem<readonly SupplierQuestionnaire[]>>(`/api/v1/suppliers/${supplierId}/questionnaires`).pipe(map((r) => r.data));
  }

  /** The company's own halal questions for the Send email window (25 Dec 2026). */
  halalQuestions(): Observable<HalalQuestionLists> {
    return this.http.get<ApiItem<HalalQuestionLists>>('/api/v1/halal-questions').pipe(map((r) => r.data));
  }

  /** Settings → Supplier questions (26 Dec 2026). */
  saveHalalQuestions(questions: readonly QuestionDraft[]): Observable<HalalQuestionLists> {
    return this.http.put<ApiItem<HalalQuestionLists>>('/api/v1/halal-questions', { questions }).pipe(map((r) => r.data));
  }

  /** The link of an open request again (5 Nov 2026: "Copy link"). */
  link(id: number): Observable<string> {
    return this.http.get<ApiItem<{ link: string }>>(`/api/v1/upload-requests/${id}/link`).pipe(map((r) => r.data.link));
  }

  cancel(id: number): Observable<void> {
    return this.http.delete<void>(`/api/v1/upload-requests/${id}`);
  }
}
