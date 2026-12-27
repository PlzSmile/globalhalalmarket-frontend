import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { STANDINGS, SupplierScorecard } from '../../core/models/scorecard';
import { StatusBadge } from '../../shared/ui/status-badge';

const SHOWN = 3;

/** 26 Dec 2026 (approved by Bilal): how this supplier is doing. Only the customer sees it, never the supplier. */
@Component({
  selector: 'hs-supplier-scorecard-card',
  imports: [MatButtonModule, MatCardModule, StatusBadge],
  template: `
    @let c = scorecard();
    <mat-card appearance="outlined" class="hs-card" data-test="supplier-scorecard">
      <mat-card-content>
        <div class="head">
          <h2 class="card-title">Scorecard</h2>
          @if (view().colour; as colour) { <hs-status-badge [status]="colour" [label]="view().label" /> } @else { <span class="muted">{{ view().label }}</span> }
        </div>
        @if (c.reasons.length) {
          <ul class="reasons" data-test="scorecard-reasons">
            @for (reason of reasons(); track reason) { <li>{{ reason }}</li> }
            @if (hidden(); as more) { <li class="muted">and {{ more }} more</li> }
          </ul>
        } @else {
          <p class="muted reasons">{{ c.standing === 'good' ? 'Nothing to do for this supplier now.' : 'Add the ingredients it supplies to see how it is doing.' }}</p>
        }
        <dl class="facts">
          @for (fact of facts(); track fact.label) { <div><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div> }
          @if (c.answers_to_check) {
            <div class="checks"><dt>Answers to check</dt><dd>{{ c.answers_to_check }}
              <button mat-stroked-button type="button" class="btn" (click)="followedUp.emit()" [disabled]="busy()" data-test="follow-up">Mark as followed up</button></dd></div>
          }
        </dl>
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    .head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-3); }
    .card-title { margin: 0; font-size: var(--text-lg); }
    .reasons { margin: var(--space-2) 0 0; }
    ul.reasons { padding-inline-start: var(--space-5); overflow-wrap: anywhere; }
    .facts { display: flex; flex-wrap: wrap; gap: var(--space-3) var(--space-8); margin: var(--space-3) 0 0; padding-top: var(--space-3); border-top: 1px solid var(--color-border); }
    .facts dt { font-size: var(--text-sm); color: var(--color-text-muted); }
    .facts dd { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-3); margin: 0; }
    .btn { min-height: var(--touch-target); }
    @media (max-width: 767px) { .facts { display: grid; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplierScorecardCard {
  readonly scorecard = input.required<SupplierScorecard>();
  readonly busy = input(false);
  readonly followedUp = output<void>();

  protected readonly view = computed(() => STANDINGS[this.scorecard().standing]);
  protected readonly reasons = computed(() => this.scorecard().reasons.slice(0, SHOWN));
  protected readonly hidden = computed(() => Math.max(0, this.scorecard().reasons.length - SHOWN));
  protected readonly facts = computed(() => {
    const { certificates: c, reply_days: days, replies } = this.scorecard();
    const facts = [{ label: 'Halal certificates', value: [
      `${c.valid} valid`, `${c.expiring} expiring`, `${c.expired} expired`, `${c.missing} missing`, ...(c.waiting ? [`${c.waiting} waiting for review`] : []),
    ].join(' · ') }];
    if (days !== null) {
      facts.push({ label: 'Usually replies in', value: `${days === 0 ? 'less than a day' : days === 1 ? '1 day' : days + ' days'} (${replies} replies)` });
    }
    return facts;
  });
}
