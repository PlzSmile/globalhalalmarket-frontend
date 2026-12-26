import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { UploadRequestsApi } from '../../core/api/upload-requests-api';
import { HalalQuestionLists, QuestionDraft, questionsProblem } from '../../core/models/questionnaires';
import { errorMessage } from '../../shared/forms/error-message';
import { QuestionEditor } from '../suppliers/question-editor';

/**
 * Settings → Supplier questions (26 Dec 2026, Bilal: change the questions and their answers without starting an
 * email). Until the customer changes them they are our standard ones. Owners and admins only.
 */
@Component({
  selector: 'hs-questions-tab',
  imports: [MatButtonModule, QuestionEditor],
  template: `
    <div class="settings-grid questions">
      <p class="intro">Suppliers can answer these questions when they upload a certificate. They are sent only when you turn on <strong>Also ask halal questions</strong> in the email. Requests you already sent do not change.</p>
      @if (lists(); as l) {
        <hs-question-editor [(questions)]="questions" [standard]="l.standard" />
        @if (error(); as message) { <p class="notice notice--error" role="alert">{{ message }}</p> }
        <div><button mat-flat-button type="button" class="save" (click)="save()" [disabled]="busy()" data-test="save-questions">{{ busy() ? 'Saving…' : 'Save questions' }}</button></div>
      } @else {
        <p role="status">{{ loadError() ?? 'Loading…' }}</p>
      }
    </div>
  `,
  styles: `
    .questions { padding-bottom: var(--space-3); } /* room for the button's tap area: no extra scrollbar */
    .intro { margin: 0; color: var(--color-text-muted); }
    .notice { margin: 0; }
    .save { min-height: var(--touch-target); }
    @media (max-width: 767px) { .save { width: 100%; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionsTab {
  private readonly api = inject(UploadRequestsApi);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly lists = signal<HalalQuestionLists | null>(null);
  protected readonly questions = signal<readonly QuestionDraft[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly loadError = signal<string | null>(null);

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.show(await firstValueFrom(this.api.halalQuestions()));
    } catch {
      this.loadError.set('The questions could not be loaded. Please reload the page.');
    }
  }

  private show(lists: HalalQuestionLists): void {
    this.lists.set(lists);
    this.questions.set(lists.questions);
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    this.error.set(questionsProblem(this.questions()));
    if (this.error()) return;
    this.busy.set(true);
    try {
      this.show(await firstValueFrom(this.api.saveHalalQuestions(this.questions())));
      this.snackBar.open('Questions saved.', 'Close', { duration: 3000 });
    } catch (error) {
      this.error.set(errorMessage(error, 'The questions could not be saved. Please try again.'));
    } finally {
      this.busy.set(false);
    }
  }
}
