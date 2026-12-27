import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RequestedIngredient, UploadClosedReason, missingIngredients } from '../../core/models/upload-requests';

/** 25 Dec 2026 (Bilal): the ingredients of a request, which ones got a certificate, and a clear message about the rest. */
@Component({
  selector: 'hs-request-ingredients',
  imports: [MatIconModule],
  template: `
    <ul class="tags">
      @for (i of ingredients(); track i.id) {
        <li class="tag" [class.tag--received]="i.received" [class.tag--missing]="missingIds().has(i.id)">
          @if (i.received) { <mat-icon svgIcon="check" aria-hidden="true" /> } @else if (missingIds().has(i.id)) { <mat-icon svgIcon="alert" aria-hidden="true" /> }
          <span>{{ i.name }}</span>
          @if (i.received) { <span class="visually-hidden">: received</span> } @else if (missingIds().has(i.id)) { <span class="visually-hidden">: missing</span> }
        </li>
      }
    </ul>
    @if (message(); as text) { <p class="message" [class.message--missing]="missing().length" data-test="ingredients-received">{{ text }}</p> }
  `,
  styles: `
    :host { display: grid; gap: var(--space-2); min-width: 0; }
    .tags { list-style: none; display: flex; flex-wrap: wrap; gap: var(--space-1); margin: 0; padding: 0; }
    .tag { display: inline-flex; align-items: center; gap: var(--space-1); max-width: 100%; padding: 0 var(--space-2); border: 1px solid var(--color-border); border-radius: var(--radius-pill);
      background: var(--color-surface); font-size: var(--text-sm); overflow-wrap: anywhere; }
    .tag mat-icon { flex: none; width: 16px; height: 16px; }
    .tag--received { border-color: var(--color-success-border); background: var(--color-success-bg); color: var(--color-success-fg); }
    .tag--missing { border-color: var(--color-warning-border); background: var(--color-warning-bg); color: var(--color-warning-fg); }
    .message { margin: 0; font-size: var(--text-sm); color: var(--color-success-fg); overflow-wrap: anywhere; }
    .message--missing { color: var(--color-warning-fg); font-weight: var(--weight-semibold); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestIngredients {
  readonly ingredients = input.required<readonly RequestedIngredient[]>();
  readonly closedReason = input<UploadClosedReason | null>(null);
  /** At least one certificate came through the link. */
  readonly sent = input.required<boolean>();
  readonly type = input('halal');
  readonly otherTypes = input<readonly string[]>([]);
  protected readonly missing = computed(() => missingIngredients(this.ingredients(), this.sent(), this.closedReason()));
  protected readonly missingIds = computed(() => new Set(this.missing().map((i) => i.id)));
  protected readonly message = computed(() => {
    const total = this.ingredients().length;
    const received = this.ingredients().filter((i) => i.received).length;
    if (this.missing().length > 0) {
      const names = this.missing().map((i) => i.name).join(', ');
      const other = this.otherTypes().length ? ` You asked for: ${this.type()}. The supplier sent: ${this.otherTypes().join(', ')}.` : '';
      return (received > 0 ? `Certificates received for ${received} of ${total} ingredients. Still missing: ${names}.` : `No ${this.type()} certificate yet for: ${names}.`) + other;
    }
    return total > 0 && received === total ? (total === 1 ? (this.type() === 'halal' ? 'Certificate received.' : `${this.type()} certificate received.`) : `Certificates received for all ${total} ingredients.`) : null;
  });
}
