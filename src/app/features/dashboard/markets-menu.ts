import { ChangeDetectionStrategy, Component, inject, input, output, signal, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MarketsApi } from '../../core/api/markets-api';
import { MarketChoices, MarketOption } from '../../core/models/markets';
import { MarketPicker } from '../markets/market-picker';

/** What the dashboard knows about a chosen market (DashboardData.markets). */
export interface ChosenMarket { readonly code: string; readonly market: string; readonly authority: string; }

/**
 * 5 Dec 2026 (Bilal): the "Your markets" card became a dropdown with checkboxes in the page header, before
 * "Add product". Same soft grey look as the company name in the top bar. It reuses the market picker, so plan
 * limits and errors read the same as in Settings › Markets.
 */
@Component({
  selector: 'hs-markets-menu',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MarketPicker],
  template: `
    <button mat-button type="button" class="markets-menu" [matMenuTriggerFor]="menu" (menuOpened)="load()" data-test="markets-menu"
            [attr.aria-label]="'Export markets: ' + summary() + '. ' + (canManage() ? 'Change markets' : 'See markets')">
      <mat-icon svgIcon="globe" />
      <span class="markets-menu__label">{{ summary() }}</span>
      <mat-icon svgIcon="chevron-down" iconPositionEnd />
    </button>
    <mat-menu #menu="matMenu" class="markets-menu__panel" xPosition="before">
      <!-- Clicks inside must not close the menu: ticking boxes is the point. -->
      <div class="markets-menu__body" (click)="$event.stopPropagation()" (keydown)="$event.stopPropagation()" role="presentation">
        <p class="markets-menu__title">Your export markets</p>
        @if (failed()) {
          <p class="notice notice--error" role="alert">Markets could not be loaded.</p>
        } @else if (options(); as c) {
          <!-- 5 Dec 2026 (Bilal): no data notes here (they stay in Settings › Markets). -->
          <hs-market-picker [markets]="c.markets" [allowed]="c.allowed" [plan]="c.plan" [showNotes]="false" [readonly]="!canManage()" (saved)="onSaved($event)" />
          @if (!canManage()) { <p class="markets-menu__hint">Only owners and admins can change markets.</p> }
        } @else {
          <p class="markets-menu__hint">Loading…</p>
        }
      </div>
    </mat-menu>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    @media (max-width: 767px) { .markets-menu { width: 100%; } }
    .markets-menu { min-height: var(--touch-target); max-width: 100%; padding-inline: var(--space-3);
      background: var(--color-neutral-bg); color: var(--color-text); border-radius: var(--radius-md); }
    .markets-menu__label { font-weight: var(--weight-semibold); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .markets-menu__body { padding: var(--space-2) var(--space-4) var(--space-3); }
    .markets-menu__title { margin: 0 0 var(--space-1); font-weight: var(--weight-bold); }
    .markets-menu__hint { margin: var(--space-2) 0 0; color: var(--color-text-muted); font-size: var(--text-sm); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketsMenu {
  readonly markets = input.required<readonly ChosenMarket[]>();
  readonly canManage = input(false);
  /** After a save: the dashboard reloads its numbers. */
  readonly changed = output<void>();

  private readonly api = inject(MarketsApi);
  private readonly trigger = viewChild(MatMenuTrigger);
  protected readonly options = signal<MarketChoices | null>(null);
  protected readonly failed = signal(false);

  protected summary(): string {
    const chosen = this.markets();
    if (chosen.length === 0) return 'Choose markets';
    if (chosen.length <= 2) return chosen.map((m) => m.market).join(', ');
    return `${chosen.length} markets`;
  }

  async load(): Promise<void> {
    this.failed.set(false);
    try {
      this.options.set(await firstValueFrom(this.api.choices()));
    } catch {
      this.failed.set(true);
    }
  }

  protected onSaved(saved: readonly MarketOption[]): void {
    this.options.update((c) => (c ? { ...c, markets: saved } : c));
    this.trigger()?.closeMenu();
    this.changed.emit();
  }
}
