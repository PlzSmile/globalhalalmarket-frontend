import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { ActionsApi } from '../../core/api/actions-api';
import { onLiveChange } from '../../core/live/live-changes';
import { ActionItem } from '../../core/models/actions';
import { ukDate } from '../../shared/format/uk-date';
import { ActionDialog, ActionDialogData } from './action-dialog';

/**
 * 21 Dec 2026: the product page's Actions card. One line per market with an open action (owner, due date, note, Edit)
 * and the number of closed actions. Hidden when the product never needed an action.
 */
@Component({
  selector: 'hs-product-actions-card',
  imports: [RouterLink, MatButtonModule, MatCardModule],
  template: `
    @if (actions().length) {
      <mat-card appearance="outlined" class="hs-card" data-test="product-actions">
        <mat-card-header><mat-card-title><h2 class="card-title">Actions</h2></mat-card-title></mat-card-header>
        <mat-card-content class="actions">
          @if (open().length) { <p class="muted" data-test="actions-help">One line for each market that needs work. Choose who does it and by when. It closes by itself when the problem is fixed.</p> }
          @if (sharedReason(); as reason) { <p data-test="shared-reason"><strong>The same in every market:</strong> {{ reason }}</p> }
          @for (a of open(); track a.id) {
            <div class="action" [attr.data-test]="'product-action-' + a.id">
              <div class="action__text">
                <strong>{{ a.market.short_name }}</strong>
                @if (a.reason && !sharedReason()) { <span>{{ a.reason }}</span> }
                <span class="note">{{ a.owner?.name ?? 'No owner' }} · @if (a.due_on) { <span [class.overdue]="a.overdue">due {{ date(a.due_on) }}@if (a.overdue) { , overdue }</span> } @else { no due date }</span>
                @if (a.note) { <span class="note">{{ a.note }}</span> }
              </div>
              <button mat-stroked-button type="button" class="btn" (click)="edit(a)" [attr.data-test]="'edit-product-action-' + a.id">{{ a.owner ? 'Edit' : 'Assign' }}</button>
            </div>
          } @empty {
            <p class="muted">No open actions for this product.</p>
          }
          @if (closedCount() > 0) {
            <p class="muted"><a routerLink="/actions">Closed actions: {{ closedCount() }}</a></p>
          }
        </mat-card-content>
      </mat-card>
    }
  `,
  styles: `
    .card-title { font-size: var(--text-xl); }
    .actions { display: grid; gap: var(--space-3); }
    .action { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); }
    .action__text { display: grid; gap: var(--space-half); }
    .note { color: var(--color-text-muted); }
    .overdue { color: var(--color-danger-fg); font-weight: 600; }
    .actions p { margin: 0; }
    .muted { margin: 0; color: var(--color-text-muted); }
    .btn { min-height: var(--touch-target); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductActionsCard implements OnInit {
  readonly productId = input.required<number>();

  private readonly api = inject(ActionsApi);
  private readonly dialog = inject(MatDialog);

  protected readonly actions = signal<readonly ActionItem[]>([]);
  protected readonly open = computed(() => this.actions().filter((a) => a.closed_at === null));
  /** Said once when all open markets have the same reason. */
  protected readonly sharedReason = computed(() => {
    const reasons = this.open().map((a) => a.reason);
    return reasons.length > 1 && reasons.every((r) => r === reasons[0]) ? reasons[0] : null;
  });
  protected readonly closedCount = computed(() => this.actions().length - this.open().length);

  protected readonly liveRefresh = onLiveChange(() => void this.load());

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      this.actions.set(await firstValueFrom(this.api.forProduct(this.productId())));
    } catch {
      // the card is extra information: a failed load hides nothing else
    }
  }

  protected edit(action: ActionItem): void {
    this.dialog.open<ActionDialog, ActionDialogData, ActionItem>(ActionDialog, {
      data: { action }, autoFocus: 'first-tabbable', width: '520px', maxWidth: 'calc(100vw - 32px)',
    }).afterClosed().subscribe((saved) => { if (saved) { void this.load(); } });
  }

  protected date(iso: string): string { return ukDate(iso); }
}
