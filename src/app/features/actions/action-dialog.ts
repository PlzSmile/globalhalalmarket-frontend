import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { DateAdapter, MAT_DATE_LOCALE, provideNativeDateAdapter } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActionsApi } from '../../core/api/actions-api';
import { ActionChanges, ActionItem, ActionOwner } from '../../core/models/actions';
import { errorMessage } from '../../shared/forms/error-message';
import { fromIsoDate, toIsoDate } from '../../shared/format/uk-date';
import { UkDateAdapter } from '../../shared/format/uk-date-adapter';

export interface ActionDialogData { readonly action: ActionItem; }

const NOTE_MAX = 2000;

function startOfToday(): Date {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function twoYearsAhead(): Date {
  const d = startOfToday();
  return new Date(d.getFullYear() + 2, d.getMonth(), d.getDate());
}

/** Today up to two years ahead (the API checks the same). The date already saved stays allowed, even when it has
 * passed, so an overdue action can still get an owner or a note. */
function dueDate(saved: string | null) {
  return (control: AbstractControl<Date | null>): ValidationErrors | null => {
    const value = control.value;
    if (value === null || (saved !== null && toIsoDate(value) === saved)) { return null; }
    if (value < startOfToday()) { return { past: true }; }
    if (value > twoYearsAhead()) { return { tooFar: true }; }
    return null;
  };
}

/**
 * 21 Dec 2026: who fixes it, by when, and what was done. The action itself opens and closes by itself; this only
 * edits the owner, due date and note. On phones it opens as a bottom sheet like every dialog.
 */
@Component({
  selector: 'hs-action-dialog',
  providers: [provideNativeDateAdapter(), { provide: DateAdapter, useClass: UkDateAdapter }, { provide: MAT_DATE_LOCALE, useValue: 'en-GB' }],
  imports: [ReactiveFormsModule, MatButtonModule, MatDatepickerModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  template: `
    <h2 mat-dialog-title>{{ data.action.product.name }} · {{ data.action.market.short_name }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content class="action-form">
        @if (data.action.reason) { <p class="reason" data-test="action-reason">{{ data.action.reason }}</p> }
        <mat-form-field appearance="outline">
          <mat-label>Owner</mat-label>
          <mat-select formControlName="owner" data-test="owner-select">
            <mat-option [value]="null">No owner</mat-option>
            @for (o of owners(); track o.id) { <mat-option [value]="o.id">{{ o.name }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Due date</mat-label>
          <input matInput [matDatepicker]="due" formControlName="due" [max]="max" />
          <mat-datepicker-toggle matIconSuffix [for]="due" />
          <mat-datepicker #due />
          @if (form.controls.due.hasError('matDatepickerParse')) { <mat-error>Enter the date as DD/MM/YYYY.</mat-error> }
          @else if (form.controls.due.hasError('past')) { <mat-error>Choose today or a later date.</mat-error> }
          @else if (form.controls.due.hasError('tooFar') || form.controls.due.hasError('matDatepickerMax')) { <mat-error>Choose a date within two years.</mat-error> }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Note</mat-label>
          <textarea matInput formControlName="note" rows="4" [maxlength]="noteMax" data-test="note-input"></textarea>
          <mat-hint align="end">{{ form.controls.note.value.length }} / {{ noteMax }}</mat-hint>
        </mat-form-field>
        @if (error(); as message) { <p class="notice notice--error" role="alert">{{ message }}</p> }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" class="btn" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" class="btn" [disabled]="saving()" data-test="save-action">Save</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .action-form { display: grid; gap: var(--space-2); }
    .reason { margin: 0 0 var(--space-2); color: var(--color-text-muted); }
    mat-form-field { width: 100%; }
    .btn { min-height: var(--touch-target); }
    .notice { margin: 0; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActionDialog implements OnInit {
  protected readonly data = inject<ActionDialogData>(MAT_DIALOG_DATA);
  private readonly api = inject(ActionsApi);
  private readonly ref = inject<MatDialogRef<ActionDialog, ActionItem>>(MatDialogRef);

  protected readonly noteMax = NOTE_MAX;
  protected readonly max = twoYearsAhead();
  protected readonly owners = signal<readonly ActionOwner[]>([]);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = new FormGroup({
    owner: new FormControl<number | null>(this.data.action.owner?.id ?? null),
    due: new FormControl<Date | null>(fromIsoDate(this.data.action.due_on), { validators: dueDate(this.data.action.due_on) }),
    note: new FormControl<string>(this.data.action.note ?? '', { nonNullable: true }),
  });

  async ngOnInit(): Promise<void> {
    try {
      this.owners.set(await firstValueFrom(this.api.owners()));
    } catch {
      // the current owner still shows; the list can be loaded again by reopening
    }
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const note = raw.note.replace(/\s+/g, ' ').trim();
    this.saving.set(true);
    this.error.set(null);
    try {
      // Only what changed: an unchanged past due date is never sent back (the API would refuse it).
      const before = this.data.action;
      const due = raw.due ? toIsoDate(raw.due) : null;
      const changes: ActionChanges = {
        ...(raw.owner !== (before.owner?.id ?? null) ? { owner_user_id: raw.owner } : {}),
        ...(due !== before.due_on ? { due_on: due } : {}),
        ...((note === '' ? null : note) !== before.note ? { note: note === '' ? null : note } : {}),
      };
      if (Object.keys(changes).length === 0) {
        this.ref.close();
        return;
      }
      const saved = await firstValueFrom(this.api.update(before.id, changes));
      this.ref.close(saved);
    } catch (e) {
      this.error.set(errorMessage(e, 'Could not save the action. Please try again.'));
    } finally {
      this.saving.set(false);
    }
  }
}
