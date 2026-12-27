import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { SupplierQuestionnaire } from '../../core/models/questionnaires';
import { ukDate } from '../../shared/format/uk-date';
import { CertificateStatusBadge } from '../../shared/ui/certificate-status-badge';
import { StatusBadge } from '../../shared/ui/status-badge';
import { RequestIngredients } from './request-ingredients';

/**
 * 25 Dec 2026: the supplier's answers to the halal questions sent with an upload link. The latest answers are open,
 * earlier ones are folded. Each set names its request: supplier, ingredients and the certificates that came with it. An answer the customer marked (first "No") gets a Check tag; answers never change the red, amber and green of a product.
 */
@Component({
  selector: 'hs-supplier-questions-card',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, CertificateStatusBadge, RequestIngredients, StatusBadge],
  template: `
    <mat-card appearance="outlined" class="hs-card received" data-test="supplier-questions">
      <mat-card-header><mat-card-title><h2 class="card-title">Received from Supplier</h2></mat-card-title><mat-card-subtitle>{{ supplierName() }}</mat-card-subtitle></mat-card-header>
      <mat-card-content>
        @if (unanswered(); as open) {
          <p class="notice" [class.notice--info]="open.status === 'waiting'" data-test="questions-state">
            Requested {{ date(open.asked_at) }}. {{ open.status === 'waiting' ? 'Waiting for the supplier to reply.' : 'The link closed without a reply.' }}
          </p>
        }
        @for (set of answered(); track set.id; let first = $first) {
          <details [open]="first" class="set">
            <summary>Received {{ date(set.answered_at) }}</summary>
            <dl class="about" data-test="answers-about">
              <dt>Requested</dt><dd>{{ date(set.asked_at) }}{{ set.requested_by ? ' by ' + set.requested_by : '' }}</dd>
              @if (set.ingredients.length) {
                <dt>Ingredients</dt>
                <dd><hs-request-ingredients [ingredients]="set.ingredients" [sent]="set.certificates.length > 0" [type]="set.type" [otherTypes]="set.other_types" /></dd>
              }
              <dt>Certificate</dt>
              <dd>
                @for (c of set.certificates; track c.id) {
                  <span class="cert">
                    <a [routerLink]="['/certificates', c.id]" data-test="answers-certificate">{{ c.name }}</a>
                    @if (c.type_label !== 'Halal') { <span class="muted">{{ c.type_label }} certificate</span> }
                    <span class="muted">received {{ date(c.created_at) }}, expires {{ date(c.expires_on) }}</span>
                    <hs-certificate-status-badge [status]="c.status" />
                  </span>
                } @empty { None with this link yet }
              </dd>
            </dl>
            @if (set.followed_up; as done) {
              <div class="follow" data-test="followed-up">
                <div class="follow__text">
                  <strong>Followed up {{ date(done.at) }}{{ done.by ? ' by ' + done.by : '' }}</strong>
                  @if (done.note) { <span class="follow__note">{{ done.note }}</span> }
                </div>
                <button mat-stroked-button type="button" class="btn" (click)="editNote.emit(set)" [disabled]="busy()" data-test="edit-note"><mat-icon svgIcon="edit" /> {{ done.note ? 'Edit comment' : 'Add comment' }}</button>
              </div>
            } @else if (checks(set); as count) {
              <div class="follow follow--open" data-test="to-follow-up">
                <span class="follow__text">{{ count === 1 ? '1 point' : count + ' points' }} to check with the supplier</span>
                <button mat-flat-button type="button" class="btn" (click)="followUp.emit()" [disabled]="busy()" data-test="received-follow-up">Follow up</button>
              </div>
            }
            <ul class="answers">
              @for (q of set.questions; track q.key) {
                <li>
                  <span class="answers__question">{{ q.text }}</span>
                  <span class="answers__answer">
                    <strong>{{ q.answer_label }}</strong>
                    @if (q.check) { <hs-status-badge status="amber" label="Check" /> }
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
    /* 25 Dec 2026 (Bilal): a light theme colour, so what came from the supplier stands out. */
    .mat-mdc-card.received { --mat-card-outlined-container-color: var(--color-primary-soft); --mat-card-outlined-outline-color: var(--color-success-border); }
    .notice { margin: 0 0 var(--space-3); }
    .set + .set { border-top: 1px solid var(--color-success-border); }
    .set summary { display: flex; align-items: center; min-height: var(--touch-target); cursor: pointer; color: var(--color-text-muted); }
    .set summary::before { content: '▸'; margin-inline-end: var(--space-2); }
    .set[open] summary::before { content: '▾'; }
    .about { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--space-2) var(--space-4); margin: 0 0 var(--space-3); padding: var(--space-3); border: 1px solid var(--color-success-border); border-radius: var(--radius-card); background: var(--color-surface); }
    .about dt { color: var(--color-text-muted); font-size: var(--text-sm); }
    .about dd { margin: 0; min-width: 0; }
    .cert { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-3); }
    .cert a { font-weight: var(--weight-semibold); overflow-wrap: anywhere; }
    .cert + .cert { margin-top: var(--space-2); }
    @media (max-width: 1199px) { .cert a { display: inline-flex; align-items: center; min-height: var(--touch-target); } }
    @media (max-width: 767px) { .about { grid-template-columns: minmax(0, 1fr); gap: var(--space-1); } .about dd { margin-bottom: var(--space-2); } .about dd:last-child { margin-bottom: 0; } }
    .follow { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-3); margin-bottom: var(--space-3); padding: var(--space-2) var(--space-3); border: 1px solid var(--color-success-border); border-radius: var(--radius-card); background: var(--color-surface); }
    .follow--open { border-color: var(--color-warning-border); background: var(--color-warning-bg); color: var(--color-warning-fg); font-weight: var(--weight-semibold); }
    .follow__text { display: grid; gap: var(--space-half); flex: 1 1 12rem; min-width: 0; }
    .follow__note { white-space: pre-line; overflow-wrap: anywhere; }
    .btn { min-height: var(--touch-target); }
    .answers { list-style: none; margin: 0; padding: 0; }
    .answers li { display: grid; grid-template-columns: minmax(0, 1fr) fit-content(45%); gap: var(--space-1) var(--space-3); padding-block: var(--space-2); border-top: 1px solid var(--color-success-border); }
    .answers__answer { display: inline-flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--space-2); }
    @media (max-width: 767px) { .answers li { grid-template-columns: minmax(0, 1fr); } .answers__answer { justify-content: flex-start; } }
    .answers__comment { grid-column: 1 / -1; color: var(--color-text-muted); overflow-wrap: anywhere; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplierQuestionsCard {
  /** Newest first, as the API gives them. */
  readonly questionnaires = input.required<readonly SupplierQuestionnaire[]>();
  readonly supplierName = input.required<string>();
  readonly busy = input(false);
  readonly followUp = output<void>();
  readonly editNote = output<SupplierQuestionnaire>();
  protected readonly checks = (set: SupplierQuestionnaire): number => set.questions.filter((q) => q.check).length;
  protected readonly date = (iso: string | null): string => (iso ? ukDate(iso) : '');
  protected readonly answered = computed(() => this.questionnaires().filter((q) => q.status === 'answered'));
  /** Only when the newest request is still without answers; older unanswered ones say nothing new. */
  protected readonly unanswered = computed(() => {
    const newest = this.questionnaires()[0];
    return newest && newest.status !== 'answered' ? newest : null;
  });
}
