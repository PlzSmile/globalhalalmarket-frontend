import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/**
 * 27 Dec 2026 (Bilal): one clear next step at the top of a page, with its buttons inside. "wait" when it is someone
 * else's turn (a supplier has the link): same place, quieter colour.
 */
@Component({
  selector: 'hs-next-step',
  imports: [MatIconModule],
  template: `
    <section class="next" [class.next--wait]="tone() === 'wait'" [attr.aria-label]="heading()" data-test="next-step">
      <mat-icon class="next__icon" [svgIcon]="tone() === 'wait' ? 'clock' : 'info'" aria-hidden="true" />
      <div class="next__body">
        <p class="next__heading">{{ heading() }}</p>
        <p class="next__text">{{ text() }}</p>
      </div>
      <div class="next__actions"><ng-content /></div>
    </section>
  `,
  styles: `
    :host { display: block; }
    .next { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: var(--space-3);
      padding: var(--space-3) var(--space-4); border-radius: var(--radius-card); border: 1px solid var(--color-primary);
      background: var(--color-primary-soft); }
    .next--wait { border-color: var(--color-border-strong); background: var(--color-surface); }
    .next__icon { color: var(--color-primary); }
    .next--wait .next__icon { color: var(--color-text-muted); }
    .next p { margin: 0; }
    .next__heading { font-weight: var(--weight-semibold); }
    .next__text { overflow-wrap: anywhere; }
    .next__actions { grid-column: 2; display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .next__actions:empty { display: none; }
    @media (min-width: 768px) {
      .next { grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; }
      .next__actions { grid-column: 3; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NextStep {
  readonly text = input.required<string>();
  readonly heading = input('Next step');
  readonly tone = input<'todo' | 'wait'>('todo');
}
