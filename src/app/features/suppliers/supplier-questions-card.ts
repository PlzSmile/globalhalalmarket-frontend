import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { HALAL_ANSWERS, SupplierQuestionnaire } from '../../core/models/questionnaires';
import { ukDate } from '../../shared/format/uk-date';
import { StatusBadge } from '../../shared/ui/status-badge';

/**
 * 25 Dec 2026: the supplier's answers to the halal questions sent with an upload link. The latest answers are open,
 * earlier ones are folded. "No" gets a Check tag; answers never change the red, amber and green of a product.
 */
@Component({
  selector: 'hs-supplier-questions-card',
  imports: [MatCardModule, StatusBadge],
  template: `
    <mat-card appearance="outlined" class="hs-card" data-test="supplier-questions">
      <mat-card-header><mat-card-title><h2 class="card-title">Halal questions</h2></mat-card-title></mat-card-header>
      <mat-card-content>
        @if (unanswered(); as open) {
          <p class="notice" [class.notice--info]="open.status === 'waiting'" data-test="questions-state">
            {{ open.status === 'waiting' ? 'Sent ' + date(open.asked_at) + '. Waiting for the supplier to answer.' : 'Sent ' + date(open.asked_at) + '. The link closed without answers.' }}
          </p>
        }
        @for (set of answered(); track set.id; let first = $first) {
          <details [open]="first" class="set">
            <summary>Answered {{ date(set.answered_at) }}</summary>
            <ul class="answers">
              @for (q of set.questions; track q.key) {
                <li>
                  <span class="answers__question">{{ q.text }}</span>
                  <span class="answers__answer">
                    <strong>{{ q.answer ? labels[q.answer] : '' }}</strong>
                    @if (q.answer === 'no') { <hs-status-badge status="amber" label="Check" /> }
                  </span>
                  @if (q.comment) { <span class="answers__comment">{{ q.comment }}</span> }
                </li>
              }
            </ul>
          </details>
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    .card-title { font-size: var(--text-lg); }
    .notice { margin: 0 0 var(--space-3); }
    .set + .set { border-top: 1px solid var(--color-border); }
    .set summary { display: flex; align-items: center; min-height: var(--touch-target); cursor: pointer; color: var(--color-text-muted); }
    .set summary::before { content: '▸'; margin-inline-end: var(--space-2); }
    .set[open] summary::before { content: '▾'; }
    .answers { list-style: none; margin: 0; padding: 0; }
    .answers li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-1) var(--space-3); padding-block: var(--space-2); border-top: 1px solid var(--color-border); }
    .answers__answer { display: inline-flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--space-2); }
    .answers__comment { grid-column: 1 / -1; color: var(--color-text-muted); overflow-wrap: anywhere; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplierQuestionsCard {
  /** Newest first, as the API gives them. */
  readonly questionnaires = input.required<readonly SupplierQuestionnaire[]>();
  protected readonly labels = HALAL_ANSWERS;
  protected readonly date = (iso: string | null): string => (iso ? ukDate(iso) : '');
  protected readonly answered = computed(() => this.questionnaires().filter((q) => q.status === 'answered'));
  /** Only when the newest request is still without answers; older unanswered ones say nothing new. */
  protected readonly unanswered = computed(() => {
    const newest = this.questionnaires()[0];
    return newest && newest.status !== 'answered' ? newest : null;
  });
}
