import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { DateAdapter, MAT_DATE_LOCALE, provideNativeDateAdapter } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ComplianceApi } from '../../core/api/compliance-api';
import { ShipmentCheckResult } from '../../core/models/compliance';
import { AuthorityCode, marketLabel } from '../../core/models/markets';
import { errorMessage } from '../../shared/forms/error-message';
import { saveDownload } from '../../shared/format/save-download';
import { toIsoDate, ukDate } from '../../shared/format/uk-date';
import { UkDateAdapter } from '../../shared/format/uk-date-adapter';

export interface ShipmentDialogData {
  readonly productId: number;
  readonly productName: string;
  readonly markets: readonly AuthorityCode[];
}

/** About two years ahead, the same limit as the API (ShipmentCheck::MAX_DAYS_AHEAD). */
export const MAX_DAYS_AHEAD = 730;

/** The answer as one plain sentence. */
export function shipmentHeadline(result: ShipmentCheckResult): string {
  if (result.ok === null) { return 'Not calculated yet'; }
  return result.ok ? 'OK to ship' : 'Not OK to ship';
}

/** What ends first, in words; null when the tracker has no end date for this product and market. */
export function shipmentEndText(result: ShipmentCheckResult): string | null {
  const end = result.first_end;
  if (!end) { return null; }
  const what = end.kind === 'recognition'
    ? `${end.body}'s recognition on the ${result.authority} list ends on ${ukDate(end.date)}`
    : `The certificate${end.certificate_number ? ' ' + end.certificate_number : ''} from ${end.supplier} (${end.body}) for ${end.ingredient} is valid until ${ukDate(end.date)}`;
  return result.ok === false ? `${what}, before the arrival date.` : `${what}.`;
}

/**
 * 15 Dec 2026: "Check a shipment". Is the product still OK in one market on the arrival date? Nothing is saved;
 * "Download PDF" gives the same answer on one page for a buyer or freight forwarder (Pro and Consultant plans:
 * other plans get the shared upgrade dialog from the 422 plan_limit answer).
 */
@Component({
  selector: 'hs-shipment-dialog',
  imports: [ReactiveFormsModule, MatButtonModule, MatDatepickerModule, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle,
    MatFormFieldModule, MatInputModule, MatSelectModule],
  providers: [provideNativeDateAdapter(), { provide: DateAdapter, useClass: UkDateAdapter }, { provide: MAT_DATE_LOCALE, useValue: 'en-GB' }],
  template: `
    <h2 mat-dialog-title>Check a shipment</h2>
    <mat-dialog-content class="ship">
      <p class="muted">Will every halal certificate in <strong>{{ data.productName }}</strong> still be valid when the goods arrive?</p>
      <form class="ship__form" [formGroup]="form" (submit)="$event.preventDefault(); check()">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Market</mat-label>
          <mat-select formControlName="market" data-test="ship-market">
            @for (m of data.markets; track m) { <mat-option [value]="m">{{ label(m) }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Ship date (optional)</mat-label>
          <input matInput [matDatepicker]="ship" formControlName="shipOn" [min]="today" [max]="maxDate" placeholder="DD/MM/YYYY" data-test="ship-on" />
          <mat-datepicker-toggle matIconSuffix [for]="ship" />
          <mat-datepicker #ship />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Arrival date</mat-label>
          <input matInput [matDatepicker]="arrive" formControlName="arriveOn" [min]="today" [max]="maxDate" placeholder="DD/MM/YYYY" required data-test="arrive-on" />
          <mat-datepicker-toggle matIconSuffix [for]="arrive" />
          <mat-datepicker #arrive />
        </mat-form-field>
        <button mat-flat-button type="submit" class="btn" [disabled]="busy()" data-test="ship-check">{{ busy() ? 'Checking…' : 'Check' }}</button>
      </form>
      @if (error(); as message) { <p class="notice notice--error" role="alert" data-test="ship-error">{{ message }}</p> }
      @if (result(); as r) {
        <section class="answer" [class.answer--ok]="r.ok === true" [class.answer--bad]="r.ok === false" aria-live="polite" data-test="ship-result">
          <strong class="answer__title">{{ headline(r) }}</strong>
          <span class="muted">{{ label(r.market) }}, arriving {{ date(r.arrive_on) }}</span>
          @if (endText(r); as text) { <p class="answer__text">{{ text }}</p> }
          @if (r.reasons.length) {
            <ul class="answer__reasons">@for (reason of r.reasons; track $index) { <li>{{ reason }}</li> }</ul>
          }
        </section>
        <p class="subtle">Based on your approved certificates and today's official lists. Always confirm with the authority before shipping.</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (result()) {
        <button mat-stroked-button type="button" class="btn" (click)="downloadPdf()" [disabled]="busy()" data-test="ship-pdf">Download PDF</button>
      }
      <button mat-button type="button" class="btn" mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    .ship { display: grid; gap: var(--space-3); min-width: min(100%, var(--container-form)); }
    .ship__form { display: grid; gap: var(--space-3); }
    .ship__form mat-form-field { width: 100%; }
    .answer { display: grid; gap: var(--space-1); padding: var(--space-3); border-radius: var(--radius-md); background: var(--color-surface-muted); }
    .answer--ok { background: var(--color-success-bg); }
    .answer--bad { background: var(--color-danger-bg); }
    .answer__title { font-size: var(--text-lg); }
    .answer--ok .answer__title { color: var(--color-success-fg); }
    .answer--bad .answer__title { color: var(--color-danger-fg); }
    .answer__text, .answer__reasons { margin: 0; }
    .answer__reasons { padding-left: var(--space-4); }
    .subtle { margin: 0; color: var(--color-text-muted); font-size: var(--text-sm); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShipmentDialog {
  protected readonly data = inject<ShipmentDialogData>(MAT_DIALOG_DATA);
  private readonly api = inject(ComplianceApi);

  protected readonly today = startOfToday();
  protected readonly maxDate = new Date(this.today.getFullYear(), this.today.getMonth(), this.today.getDate() + MAX_DAYS_AHEAD);
  protected readonly form = new FormGroup({
    market: new FormControl<AuthorityCode | null>(this.data.markets[0] ?? null, Validators.required),
    shipOn: new FormControl<Date | null>(null),
    arriveOn: new FormControl<Date | null>(null, Validators.required),
  });
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<ShipmentCheckResult | null>(null);

  protected label(code: AuthorityCode): string { return marketLabel(code); }
  protected date(iso: string): string { return ukDate(iso); }
  protected headline(r: ShipmentCheckResult): string { return shipmentHeadline(r); }
  protected endText(r: ShipmentCheckResult): string | null { return shipmentEndText(r); }

  /** The form as API values, or null with a message. */
  private values(): { market: AuthorityCode; arriveOn: string; shipOn: string | null } | null {
    const { market, arriveOn, shipOn } = this.form.getRawValue();
    if (!market || !arriveOn) {
      this.error.set('Choose the market and the arrival date.');
      return null;
    }
    return { market, arriveOn: toIsoDate(arriveOn), shipOn: shipOn ? toIsoDate(shipOn) : null };
  }

  async check(): Promise<void> {
    this.error.set(null);
    const v = this.values();
    if (!v) { return; }
    this.busy.set(true);
    try {
      this.result.set(await firstValueFrom(this.api.shipmentCheck(this.data.productId, v.market, v.arriveOn, v.shipOn)));
    } catch (error) {
      this.result.set(null);
      this.error.set(errorMessage(error, 'The shipment could not be checked. Please try again.'));
    } finally {
      this.busy.set(false);
    }
  }

  async downloadPdf(): Promise<void> {
    this.error.set(null);
    const v = this.values();
    if (!v) { return; }
    this.busy.set(true);
    try {
      saveDownload(await firstValueFrom(this.api.shipmentCheckPdf(this.data.productId, v.market, v.arriveOn, v.shipOn)), `shipment-check-${v.market}-${v.arriveOn}.pdf`);
    } catch (error) {
      // A plan without the PDF gets the upgrade dialog from the shared error handler (422 plan_limit).
      if (!(error instanceof HttpErrorResponse) || error.status !== 422) {
        this.error.set('The PDF could not be created. Please try again.');
      }
    } finally {
      this.busy.set(false);
    }
  }
}

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}
