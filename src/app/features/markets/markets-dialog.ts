import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MarketsApi } from '../../core/api/markets-api';
import { MarketChoices, MarketOption } from '../../core/models/markets';
import { MarketPicker } from './market-picker';

import { Skeleton } from '../../shared/ui/skeleton';
type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; markets: readonly MarketOption[]; allowed: number | null; plan: string };

@Component({
  selector: 'hs-markets-dialog',
  imports: [Skeleton, MatButtonModule, MatDialogModule, MarketPicker],
  template: `
    <h2 mat-dialog-title>Choose your export markets</h2>
    <mat-dialog-content class="content" [class.content--picker]="state().kind === 'ready'">
      <p class="muted intro">Tick every market you ship halal products to. You can change this later in Settings.</p>
      @let s = state();
      @if (s.kind === 'loading') {
        <hs-skeleton kind="list" label="Loading markets" />
      } @else if (s.kind === 'error') {
        <p class="notice notice--error" role="alert">Markets could not be loaded.</p>
        <button mat-stroked-button type="button" class="dialog-btn" (click)="load()" data-test="retry-markets">Try again</button>
      } @else {
        <hs-market-picker [markets]="s.markets" [allowed]="s.allowed" [plan]="s.plan" (saved)="onSaved($event)">
          <button pickerCancel mat-button type="button" class="picker-cancel" mat-dialog-close>Cancel</button>
        </hs-market-picker>
      }
    </mat-dialog-content>
    @if (state().kind !== 'ready') {
      <mat-dialog-actions align="end"><button mat-button type="button" class="dialog-btn" mat-dialog-close>Cancel</button></mat-dialog-actions>
    }
  `,
  styles: `
    /* The picker's Save bar sticks to the bottom edge: no gap under it where the text shows through (27 Dec 2026). */
    .content.content--picker.content--picker { padding-bottom: 0; --mat-menu-container-color: var(--mat-dialog-container-color, var(--mat-sys-surface)); }
    .intro { margin-bottom: var(--space-4); }
    /* Projected into the picker, so the picker's own button styles do not reach it. */
    .picker-cancel, .dialog-btn { min-height: var(--touch-target); }
    @media (max-width: 767px) { .picker-cancel { flex: 1 1 100%; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketsDialog implements OnInit {
  private readonly api = inject(MarketsApi);
  private readonly dialogRef = inject<MatDialogRef<MarketsDialog, readonly MarketOption[]>>(MatDialogRef);
  protected readonly state = signal<State>({ kind: 'loading' });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set({ kind: 'loading' });
    try {
      const c: MarketChoices = await firstValueFrom(this.api.choices());
      this.state.set({ kind: 'ready', ...c });
    } catch {
      this.state.set({ kind: 'error' });
    }
  }

  onSaved(markets: readonly MarketOption[]): void {
    this.dialogRef.close(markets);
  }
}
