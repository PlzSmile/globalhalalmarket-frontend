import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { STANDINGS, SupplierScorecard } from '../../core/models/scorecard';
import { StatusBadge } from '../../shared/ui/status-badge';

const SHOWN = 3;
/** It has its own line with the button. */
const CHECK_REASON = /^\d+ answers? to check$/;
const isMarketReason = (reason: string): boolean => reason.includes(' not accepted in ');

/** 26 Dec 2026 (approved by Bilal): how this supplier is doing. Only the customer sees it, never the supplier. */
@Component({
  selector: 'hs-supplier-scorecard-card',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatTooltipModule, StatusBadge],
  template: `
    @let c = scorecard();
    <mat-card appearance="outlined" class="hs-card" data-test="supplier-scorecard">
      <mat-card-content class="body">
        <div class="head">
          <h2 class="card-title">Scorecard</h2>
          <div class="label">
            @if (view().colour; as colour) { <hs-status-badge [status]="colour" [label]="view().label" /> } @else { <span class="muted">{{ view().label }}</span> }
            <!-- 1 Jan 2027 (Bilal): which markets is only on this icon: the mouse shows it, a click or tap opens the details. -->
            @if (info(); as text) {
              <button mat-icon-button type="button" class="info" data-no-dots [matTooltip]="text" matTooltipPosition="above" [attr.aria-label]="text + '. Show the products'"
                      [attr.aria-expanded]="infoOpen()" (click)="infoOpen.set(!infoOpen())" data-test="markets-info"><mat-icon svgIcon="info" /></button>
            }
          </div>
        </div>
        <!-- 27 Dec 2026 (Bilal): the numbers as four boxes; a colour only where there is something. -->
        <dl class="counts" aria-label="Halal certificates">
          @for (count of counts(); track count.label) {
            <div class="count" [class]="count.value ? 'count--' + count.tone : ''"><dt>{{ count.label }}</dt><dd>{{ count.value }}</dd></div>
          }
        </dl>
        @if (reasons().length) {
          <ul class="lines" data-test="scorecard-reasons">
            @for (reason of reasons(); track reason) { <li class="line"><mat-icon svgIcon="alert" class="line__alert" aria-hidden="true" /><span>{{ reason }}</span></li> }
            @if (hidden(); as more) { <li class="line muted">and {{ more }} more</li> }
          </ul>
        } @else if (!c.answers_to_check && !info()) {
          <p class="line muted">{{ c.standing === 'good' ? 'Nothing to do for this supplier now.' : 'Add the ingredients it supplies to see how it is doing.' }}</p>
        }
        @if (info() && infoOpen()) {
          <!-- 28 Dec 2026 (Bilal): a market nobody sells to should not worry anyone: say where to untick it. -->
          <div class="markets" data-test="refused-products">
              <p>{{ info() }}</p>
            @if (c.refused_products?.length) {
              <p>Sold there: @for (product of c.refused_products; track product.id; let last = $last) {<a [routerLink]="['/products', product.id]">{{ product.name }}</a>{{ last ? '' : ', ' }}}@if (moreProducts(); as more) { and {{ more }} more}.</p>
              <p class="muted">Not selling there? Open the product, press Edit and untick the market.</p>
            } @else {
              <p class="muted">Not selling there? Untick the market in <a routerLink="/settings" [queryParams]="{ tab: 'markets' }">Settings › Markets</a>.</p>
            }
          </div>
        }
        @if (c.certificates.waiting; as waiting) { <p class="line muted"><mat-icon svgIcon="clock" aria-hidden="true" /><span>{{ waiting }} waiting for your review</span></p> }
        @if (reply(); as text) { <p class="line muted"><mat-icon svgIcon="mail" aria-hidden="true" /><span>Usually replies in {{ text }}</span></p> }
        @if (c.answers_to_check; as checks) {
          <div class="follow">
            <p class="line"><mat-icon svgIcon="alert" class="line__alert" aria-hidden="true" /><span>{{ checks === 1 ? '1 answer' : checks + ' answers' }} to check with the supplier</span></p>
            <button mat-flat-button type="button" class="btn" (click)="followUp.emit()" [disabled]="busy()" data-test="follow-up">Follow up</button>
          </div>
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    .body { display: grid; gap: var(--space-3); }
    .head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-3); }
    .label { display: flex; align-items: center; gap: var(--space-1); }
    .info { color: var(--color-warning-fg); }
    .card-title { margin: 0; font-size: var(--text-lg); }
    .counts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-2); margin: 0; }
    .count { display: flex; flex-direction: column-reverse; align-items: center; padding: var(--space-2) var(--space-1); border: 1px solid var(--color-border); border-radius: var(--radius-card); background: var(--color-surface-muted); color: var(--color-text-muted); }
    .count dt { font-size: var(--text-sm); }
    .count dd { margin: 0; font-size: var(--text-xl); font-weight: var(--weight-semibold); line-height: 1.3; }
    .count--success { border-color: var(--color-success-border); background: var(--color-success-bg); color: var(--color-success-fg); }
    .count--warning { border-color: var(--color-warning-border); background: var(--color-warning-bg); color: var(--color-warning-fg); }
    .count--danger { border-color: var(--color-danger-border); background: var(--color-danger-bg); color: var(--color-danger-fg); }
    .lines { display: grid; gap: var(--space-2); list-style: none; margin: 0; padding: 0; }
    .line { display: flex; align-items: flex-start; gap: var(--space-2); min-width: 0; margin: 0; overflow-wrap: anywhere; }
    .line span { min-width: 0; }
    .line mat-icon { flex: none; width: 20px; height: 20px; }
    .line__alert { color: var(--color-warning-fg); }
    .markets { display: grid; gap: var(--space-1); }
    .markets p { margin: 0; overflow-wrap: anywhere; }
    .follow { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-3); padding-top: var(--space-3); border-top: 1px solid var(--color-border); }
    .btn { min-height: var(--touch-target); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplierScorecardCard {
  readonly scorecard = input.required<SupplierScorecard>();
  readonly busy = input(false);
  readonly followUp = output<void>();

  protected readonly view = computed(() => STANDINGS[this.scorecard().standing]);
  /** The markets that do not accept the certifier go on the info icon, never in the list of reasons. */
  protected readonly info = computed(() => this.scorecard().reasons.filter(isMarketReason).join('. '));
  protected readonly infoOpen = signal(false);
  private readonly allReasons = computed(() => this.scorecard().reasons.filter((reason) => !CHECK_REASON.test(reason) && !isMarketReason(reason)));
  protected readonly reasons = computed(() => this.allReasons().slice(0, SHOWN));
  protected readonly hidden = computed(() => Math.max(0, this.allReasons().length - SHOWN));
  protected readonly moreProducts = computed(() => (this.scorecard().refused_products_count ?? 0) - (this.scorecard().refused_products?.length ?? 0));
  protected readonly counts = computed(() => {
    const c = this.scorecard().certificates;
    return [
      { label: 'Valid', value: c.valid, tone: 'success' },
      { label: 'Expiring', value: c.expiring, tone: 'warning' },
      { label: 'Expired', value: c.expired, tone: 'danger' },
      { label: 'Missing', value: c.missing, tone: 'warning' },
    ];
  });
  protected readonly reply = computed(() => {
    const { reply_days: days, replies } = this.scorecard();
    return days === null ? null : `${days === 0 ? 'less than a day' : days === 1 ? '1 day' : days + ' days'} (${replies} replies)`;
  });
}
