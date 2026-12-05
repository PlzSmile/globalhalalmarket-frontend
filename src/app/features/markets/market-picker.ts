import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FormControl, FormRecord, ReactiveFormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MarketsApi } from '../../core/api/markets-api';
import { AuthorityCode, MarketOption } from '../../core/models/markets';
import { applyServerErrorsOr } from '../../shared/forms/server-errors';

import { Loader } from '../../shared/ui/loader';
/** Tick the export markets and save. Used in the dashboard dialog and in Settings → Markets. */
@Component({
  selector: 'hs-market-picker',
  imports: [Loader, ReactiveFormsModule, RouterLink, MatButtonModule, MatCheckboxModule, MatIconModule, MatTooltipModule],
  template: `
    <form class="picker" [class.picker--compact]="!showNotes()" [formGroup]="form" (ngSubmit)="save()" novalidate>
      <fieldset class="picker__list">
        <legend class="visually-hidden">Export markets</legend>
        @for (option of markets(); track option.code) {
          @let isLocked = locked().has(option.code);
          <!-- 5 Dec 2026 (Bilal): past the plan's number the other markets stay visible, locked, with an upgrade tip. -->
          <div class="picker__row" [class.picker__row--locked]="isLocked" [matTooltip]="isLocked ? lockTip() : ''" [matTooltipDisabled]="!isLocked"
               matTooltipPosition="above" [attr.data-test]="isLocked ? 'locked-' + option.code : null">
            <div class="picker__line">
              <mat-checkbox [formControlName]="option.code" [attr.data-test]="'market-' + option.code">
                <span class="picker__name">{{ option.market }} · {{ option.authority }}</span>
              </mat-checkbox>
              @if (isLocked) { <mat-icon svgIcon="lock" class="picker__lock" aria-hidden="true" /> <span class="visually-hidden">Locked</span> }
            </div>
            @if (showNotes() && option.data_note) { <p class="picker__note">{{ option.data_note }}</p> }
          </div>
        }
      </fieldset>
      @if (locked().size > 0) {
        <p class="picker__upgrade" data-test="markets-upgrade">{{ lockTip() }} <a routerLink="/settings" [queryParams]="{ tab: 'billing' }">See plans</a></p>
      }
      @if (error(); as message) { <p class="notice notice--error" role="alert">{{ message }}</p> }
      @if (!readonly()) {
        <div class="picker__actions">
          <ng-content select="[pickerCancel]" />
          <button mat-flat-button type="submit" [disabled]="busy()" data-test="save-markets">Save markets</button>
        </div>
      }
      @if (busy()) { <hs-loader label="Saving markets" /> }
    </form>
  `,
  styles: `
    .picker { display: grid; gap: var(--space-4); }
    .picker__list { border: 0; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
    .picker__row { display: grid; gap: var(--space-1); padding-block: var(--space-2); border-bottom: 1px solid var(--color-border); }
    .picker__row mat-checkbox { min-height: var(--touch-target); display: flex; align-items: center; }
    .picker__name { font-weight: var(--weight-semibold); }
    /* 5 Dec 2026 (Bilal): the dashboard menu has no notes, so rows sit close together (still 44px to tap). */
    .picker--compact { gap: var(--space-2); }
    .picker--compact .picker__list { gap: 0; }
    .picker--compact .picker__row { padding-block: 0; gap: 0; }
    .picker__line { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
    .picker__lock { flex: none; width: 20px; height: 20px; color: var(--color-text-muted); }
    .picker__row--locked .picker__name { color: var(--color-text-muted); }
    .picker__upgrade { margin: 0; color: var(--color-text-muted); font-size: var(--text-sm); }
    .picker__note { color: var(--color-text-muted); font-size: var(--text-sm); padding-inline-start: var(--space-10); }
    /* 5 Dec 2026 (Bilal): Save stays at the bottom while the market list scrolls. */
    .picker__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2);
      position: sticky; bottom: 0; z-index: 1; padding-block: var(--space-3); margin-block-start: calc(-1 * var(--space-3));
      background: var(--mat-menu-container-color, var(--color-surface)); border-top: 1px solid var(--color-border); }
    .picker__actions button { min-height: var(--touch-target); }
    @media (max-width: 767px) { .picker__actions > * { flex: 1 1 100%; } .picker__note { padding-inline-start: 0; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketPicker {
  readonly markets = input.required<readonly MarketOption[]>();
  readonly readonly = input(false);
  /** How many markets the plan allows (null = every market) and its name, for the locked rows. */
  readonly allowed = input<number | null>(null);
  readonly plan = input('');
  /** The data notes under each market (off in the compact dashboard menu). */
  readonly showNotes = input(true);
  readonly saved = output<readonly MarketOption[]>();

  private readonly api = inject(MarketsApi);
  protected readonly form = new FormRecord<FormControl<boolean>>({});
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Unticked markets the plan has no room for. */
  protected readonly locked = signal<ReadonlySet<string>>(new Set());

  constructor() {
    // Follows its inputs (not only the first values): a new market list or role is shown at once.
    effect(() => {
      const markets = this.markets();
      const readonly = this.readonly();
      untracked(() => {
        for (const code of Object.keys(this.form.controls)) {
          if (!markets.some((m) => m.code === code)) {
            this.form.removeControl(code);
          }
        }
        for (const option of markets) {
          const control = this.form.controls[option.code];
          if (control) {
            control.setValue(option.selected);
          } else {
            this.form.addControl(option.code, new FormControl(option.selected, { nonNullable: true }));
          }
        }
        if (readonly) {
          this.form.disable();
        } else {
          this.form.enable();
        }
        this.applyLocks();
      });
    });
    effect(() => { this.allowed(); untracked(() => this.applyLocks()); });
    this.form.valueChanges.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => this.applyLocks());
  }

  protected lockTip(): string {
    const allowed = this.allowed() ?? 0;
    const plan = this.plan() ? `Your ${this.plan()} plan` : 'Your plan';
    return `${plan} includes ${allowed} ${allowed === 1 ? 'market' : 'markets'}. Upgrade your plan to add more.`;
  }

  /** Once the plan's number is ticked, the unticked markets are disabled (untick one to pick another). */
  private applyLocks(): void {
    const allowed = this.allowed();
    const controls = this.form.controls;
    const ticked = Object.values(controls).filter((c) => c.value === true).length;
    const locked = new Set<string>();
    for (const [code, control] of Object.entries(controls)) {
      const lock = !this.readonly() && allowed !== null && control.value !== true && ticked >= allowed;
      if (lock) {
        locked.add(code);
        if (control.enabled) control.disable({ emitEvent: false });
      } else if (!this.readonly() && control.disabled) {
        control.enable({ emitEvent: false });
      }
    }
    this.locked.set(locked);
  }

  async save(): Promise<void> {
    if (this.readonly() || this.busy()) {
      return;
    }
    this.error.set(null);
    const codes: AuthorityCode[] = this.markets().map((m) => m.code).filter((code) => this.form.controls[code]?.value === true);
    if (codes.length === 0) {
      this.error.set('Choose at least one market.');
      return;
    }
    this.busy.set(true);
    try {
      this.saved.emit(await firstValueFrom(this.api.update(codes)));
    } catch (error) {
      const planLimit = error instanceof HttpErrorResponse && error.status === 422 && error.error?.code === 'plan_limit' ? String(error.error.message ?? '') : '';
      this.error.set(error instanceof HttpErrorResponse && error.status === 403
        ? 'Only owners and admins can change markets.'
        : planLimit !== '' ? planLimit // 22 Nov 2026: say it is the plan, not "try again"
          : applyServerErrorsOr(this.form, error, 'Your markets could not be saved. Please try again.'));
    } finally {
      this.busy.set(false);
    }
  }
}
