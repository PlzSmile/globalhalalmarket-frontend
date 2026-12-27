import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { MAX_FOLLOW_UP_NOTE, SupplierQuestionnaire } from '../../core/models/questionnaires';
import { errorMessage } from '../../shared/forms/error-message';
import { ukDate } from '../../shared/format/uk-date';

export const FOLLOW_UP_DIALOG_SIZE = { autoFocus: 'first-tabbable', width: '560px', maxWidth: 'calc(100vw - 32px)' } as const;

export interface FollowUpDialogData {
  readonly supplier: { readonly id: number; readonly name: string };
  /** The requests whose points are shown. */
  readonly sets: readonly SupplierQuestionnaire[];
  /** Mark these (what was on screen); null = only change the comment of the one set shown. */
  readonly mark: { readonly requestIds: readonly number[]; readonly until: string } | null;
}

/** 27 Dec 2026 (Bilal): everything to follow up on one screen, with a comment for the team. Closes with true when saved. */
@Component({
  selector: 'hs-follow-up-dialog',
  imports: [ReactiveFormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>{{ data.mark ? 'Follow up with ' + data.supplier.name : 'Follow-up comment' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content class="body">
        @if (error(); as message) { <p class="notice notice--error" role="alert">{{ message }}</p> }
        @if (data.mark) { <p class="intro">Talk to the supplier about these points, then write what you agreed.</p> }
        @for (set of sets; track set.id) {
          @if (sets.length > 1) { <p class="from">Received {{ date(set.answered_at) }}</p> }
          <ul class="points" data-test="follow-up-points">
            @for (q of set.points; track q.key) {
              <li>
                <span>{{ q.text }}</span>
                <strong>{{ q.answer_label }}</strong>
                @if (q.comment) { <span class="points__comment">Supplier's comment: {{ q.comment }}</span> }
              </li>
            }
          </ul>
        }
        <mat-form-field appearance="outline" class="note">
          <mat-label>Your comment (optional)</mat-label>
          <textarea matInput formControlName="note" rows="3" [attr.maxlength]="maxNote" data-test="follow-up-note"></textarea>
          <mat-hint>Only your team sees this, never the supplier.</mat-hint>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" class="btn" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" class="btn" [disabled]="busy()" data-test="save-follow-up">{{ data.mark ? 'Save as followed up' : 'Save comment' }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .body { display: grid; gap: var(--space-3); }
    .intro, .from { margin: 0; color: var(--color-text-muted); }
    .from { font-size: var(--text-sm); }
    .points { list-style: none; margin: 0; padding: 0 var(--space-3); border: 1px solid var(--color-warning-border); border-radius: var(--radius-card); background: var(--color-warning-bg); color: var(--color-text); }
    .points li { display: grid; grid-template-columns: minmax(0, 1fr) fit-content(40%); gap: var(--space-1) var(--space-4); padding-block: var(--space-3); overflow-wrap: anywhere; }
    .points li + li { border-top: 1px solid var(--color-warning-border); }
    .points__comment { grid-column: 1 / -1; font-size: var(--text-sm); color: var(--color-text-muted); }
    .note { width: 100%; margin-top: var(--space-1); }
    .btn { min-height: var(--touch-target); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FollowUpDialog {
  protected readonly data = inject<FollowUpDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<FollowUpDialog, boolean>>(MatDialogRef);
  private readonly api = inject(SuppliersApi);
  protected readonly date = (iso: string | null): string => (iso ? ukDate(iso) : '');
  protected readonly maxNote = MAX_FOLLOW_UP_NOTE;
  protected readonly sets = this.data.sets.map((set) => ({ ...set, points: set.questions.filter((q) => q.check) })).filter((set) => set.points.length > 0);
  protected readonly form = new FormGroup({ note: new FormControl(this.data.mark ? '' : (this.data.sets[0]?.followed_up?.note ?? ''), { nonNullable: true }) });
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async save(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const { supplier, mark, sets } = this.data;
    const note = this.form.controls.note.value.trim() || null;
    try {
      if (mark) await firstValueFrom(this.api.followUp(supplier.id, mark.requestIds, mark.until, note));
      else await firstValueFrom(this.api.saveFollowUpNote(supplier.id, sets[0].id, note));
      this.dialogRef.close(true);
    } catch (error) {
      this.error.set(errorMessage(error, 'It could not be saved. Please try again.')); // the comment stays on screen
    } finally {
      this.busy.set(false);
    }
  }
}
