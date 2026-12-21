import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle } from '@angular/material/dialog';
import { ComplianceApi } from '../../core/api/compliance-api';
import { WhatIfMarket, WhatIfResult } from '../../core/models/compliance';
import { marketLabel } from '../../core/models/markets';
import { errorMessage } from '../../shared/forms/error-message';
import { Loader } from '../../shared/ui/loader';

export interface WhatIfDialogData { readonly bodyId: number; readonly bodyName: string; }

/** "3 products would turn red" in plain words. */
export function turnsRedText(market: WhatIfMarket): string {
  const n = market.turns_red.length;
  if (n === 0) { return 'No product would turn red'; }
  return `${n} ${n === 1 ? 'product' : 'products'} would turn red`;
}

/**
 * 21 Dec 2026: "What if this Halal Certifier lost its recognition?" The same rules as the matrix, run on a copy with
 * the certifier removed from every list it is on today. Read-only: nothing is saved and nobody is told.
 */
@Component({
  selector: 'hs-what-if-dialog',
  imports: [RouterLink, MatButtonModule, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, Loader],
  template: `
    <h2 mat-dialog-title>What if {{ data.bodyName }} lost its recognition?</h2>
    <mat-dialog-content class="whatif">
      <p class="notice notice--info" data-test="whatif-note">This is only a what-if. {{ data.bodyName }} is still recognised by these lists today.</p>
      @if (error(); as message) {
        <p class="notice notice--error" role="alert" data-test="whatif-error">{{ message }}</p>
      } @else if (result(); as r) {
        @if (r.markets.length === 0) {
          <p data-test="whatif-empty">None of your products depends only on {{ data.bodyName }}.</p>
        } @else {
          @for (m of r.markets; track m.market) {
            <section class="whatif__market" [class.whatif__market--bad]="m.turns_red.length > 0" data-test="whatif-market">
              <h3>{{ label(m) }}</h3>
              <strong class="whatif__count">{{ count(m) }}</strong>
              @if (m.turns_red.length) {
                <ul>@for (p of m.turns_red; track p.id) { <li><a [routerLink]="['/products', p.id]" mat-dialog-close>{{ p.name }}</a></li> }</ul>
              }
              @if (m.stays_ok.length) {
                <p class="whatif__ok" data-test="whatif-ok">Still fine, another certificate covers them:
                  @for (p of m.stays_ok; track p.id; let last = $last) { <a [routerLink]="['/products', p.id]" mat-dialog-close>{{ p.name }}</a>{{ last ? '' : ', ' }} }
                </p>
              }
            </section>
          }
        }
        <p class="subtle">Based on your approved certificates and today's official lists.</p>
      } @else {
        <hs-loader label="Checking your products" />
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" class="btn" mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    .whatif { display: grid; gap: var(--space-3); }
    .whatif .notice { margin: 0; }
    .whatif__market { display: grid; gap: var(--space-1); padding: var(--space-3); border-radius: var(--radius-md); background: var(--color-success-bg); }
    .whatif__market--bad { background: var(--color-danger-bg); }
    .whatif__market h3 { margin: 0; font-size: var(--text-base); }
    .whatif__count { color: var(--color-success-fg); }
    .whatif__market--bad .whatif__count { color: var(--color-danger-fg); }
    .whatif__market ul { margin: 0; padding-left: var(--space-4); }
    .whatif__ok { margin: 0; }
    .subtle { margin: 0; color: var(--color-text-muted); font-size: var(--text-sm); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WhatIfDialog implements OnInit {
  protected readonly data = inject<WhatIfDialogData>(MAT_DIALOG_DATA);
  private readonly api = inject(ComplianceApi);

  protected readonly result = signal<WhatIfResult | null>(null);
  protected readonly error = signal<string | null>(null);

  protected label(m: WhatIfMarket): string { return marketLabel(m.market); }
  protected count(m: WhatIfMarket): string { return turnsRedText(m); }

  async ngOnInit(): Promise<void> {
    try {
      this.result.set(await firstValueFrom(this.api.whatIf(this.data.bodyId)));
    } catch (e) {
      this.error.set(errorMessage(e, 'Could not check your products. Please try again.'));
    }
  }
}
