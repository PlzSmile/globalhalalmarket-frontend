import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { LiveChanges, onLiveChange } from '../../core/live/live-changes';
import { Paginated } from '../../core/models/catalogue';
import { FollowUpRow, FollowUpState, QuestionnaireItem } from '../../core/models/questionnaires';
import { ukDate } from '../../shared/format/uk-date';
import { EmptyState } from '../../shared/ui/empty-state';
import { Skeleton } from '../../shared/ui/skeleton';
import { FOLLOW_UP_DIALOG_SIZE, FollowUpDialog, FollowUpDialogData } from './follow-up-dialog';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; page: Paginated<FollowUpRow> };
const SHOWN = 2;

/** 27 Dec 2026 (Bilal): every follow-up in one place. To do: suppliers with answers to check. Done: who, when and the comment. */
@Component({
  selector: 'hs-follow-ups',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatChipsModule, MatIconModule, MatPaginatorModule, MatTableModule, EmptyState, Skeleton],
  template: `
    <a routerLink="/suppliers" class="back">← All suppliers</a>
    <h1>Follow-ups</h1>
    <mat-chip-listbox aria-label="To do or done" [value]="tab()" (change)="setTab($event.value ?? 'todo')">
      <mat-chip-option value="todo" data-test="tab-todo">To do</mat-chip-option>
      <mat-chip-option value="done" data-test="tab-done">Done</mat-chip-option>
    </mat-chip-listbox>

    @let s = view();
    @if (s.kind === 'loading') {
      <hs-skeleton kind="table" label="Loading follow-ups" />
    } @else if (s.kind === 'error') {
      <mat-card appearance="outlined" class="hs-card"><mat-card-content class="load-error">
        <p role="alert">We couldn't load your follow-ups.</p>
        <button mat-stroked-button type="button" class="btn" (click)="load()" data-test="retry">Try again</button>
      </mat-card-content></mat-card>
    } @else if (s.page.meta.total === 0) {
      @if (tab() === 'todo') {
        <hs-empty-state icon="check" heading="Nothing to follow up" text="When a supplier gives an answer you want to check, it shows here." />
      } @else {
        <hs-empty-state icon="check" heading="Nothing done yet" text="Follow-ups you save show here, with the date, the person and the comment." />
      }
    } @else {
      <mat-card appearance="outlined" class="hs-card table-card">
        <table mat-table [dataSource]="s.page.data" class="hs-responsive-table">
          <caption class="visually-hidden">{{ tab() === 'todo' ? 'Suppliers to follow up' : 'Follow-ups done' }}</caption>
          <ng-container matColumnDef="supplier">
            <th mat-header-cell *matHeaderCellDef scope="col">Supplier</th>
            <td mat-cell *matCellDef="let row" class="hs-cell--primary">
              @if (row.supplier.archived) { <strong>{{ row.supplier.name }}</strong> <span class="subtle">(archived)</span> }
              @else { <a [routerLink]="['/suppliers', row.supplier.id]" class="row-link" data-test="supplier-link">{{ row.supplier.name }}</a> }
            </td>
          </ng-container>
          <ng-container matColumnDef="points">
            <th mat-header-cell *matHeaderCellDef scope="col">To check</th>
            <td mat-cell *matCellDef="let row" class="hs-cell--primary">
              @let points = pointsOf(row);
              <ul class="points">
                @for (q of points.slice(0, shown); track $index) { <li>{{ q.text }} <strong>{{ q.answer_label }}</strong></li> }
                @if (points.length > shown) { <li class="subtle">and {{ points.length - shown }} more</li> }
              </ul>
            </td>
          </ng-container>
          <ng-container matColumnDef="received">
            <th mat-header-cell *matHeaderCellDef scope="col">Received</th>
            <td mat-cell *matCellDef="let row" data-label="Received" class="date">{{ date(row.sets[0].answered_at) }}</td>
          </ng-container>
          <ng-container matColumnDef="done">
            <th mat-header-cell *matHeaderCellDef scope="col">Followed up</th>
            <td mat-cell *matCellDef="let row" data-label="Followed up">
              @if (row.sets[0].followed_up; as f) { <span>{{ date(f.at) }}@if (f.by) { <span class="subtle by"> by {{ f.by }}</span> }</span> }
            </td>
          </ng-container>
          <ng-container matColumnDef="comment">
            <th mat-header-cell *matHeaderCellDef scope="col">Comment</th>
            <td mat-cell *matCellDef="let row" class="hs-cell--primary comment">
              @if (row.sets[0].followed_up?.note; as note) { {{ note }} } @else { <span class="subtle">No comment</span> }
            </td>
          </ng-container>
          <ng-container matColumnDef="action">
            <th mat-header-cell *matHeaderCellDef scope="col"><span class="visually-hidden">Action</span></th>
            <td mat-cell *matCellDef="let row" class="action">
              @if (tab() === 'todo') {
                <button mat-flat-button type="button" class="btn" (click)="followUp(row)" [attr.aria-label]="'Follow up with ' + row.supplier.name" [attr.data-test]="'follow-up-' + row.supplier.id">Follow up</button>
              } @else if (!row.supplier.archived) {
                <button mat-stroked-button type="button" class="btn" (click)="editNote(row)" [attr.aria-label]="'Comment for ' + row.supplier.name" [attr.data-test]="'edit-note-' + row.sets[0].id"><mat-icon svgIcon="edit" /> {{ row.sets[0].followed_up?.note ? 'Edit' : 'Add comment' }}</button>
              }
            </td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="columns()"></tr>
          <tr mat-row *matRowDef="let row; columns: columns()" data-test="follow-up-row"></tr>
        </table>
        @if (s.page.meta.last_page > 1) {
          <mat-paginator [length]="s.page.meta.total" [pageSize]="s.page.meta.per_page" [pageIndex]="page() - 1" [hidePageSize]="true" (page)="onPage($event)" aria-label="Choose page" />
        }
      </mat-card>
    }
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-4); }
    h1 { font-size: var(--text-2xl); letter-spacing: -0.02em; }
    .back { display: inline-flex; align-items: center; min-height: var(--touch-target); }
    mat-chip-option { --mat-chip-container-height: var(--touch-target); }
    .btn { min-height: var(--touch-target); white-space: nowrap; }
    .subtle { color: var(--color-text-muted); }
    .points { display: grid; gap: var(--space-half); list-style: none; margin: 0; padding: 0; overflow-wrap: anywhere; }
    .comment { white-space: pre-line; overflow-wrap: anywhere; }
    .load-error { display: grid; gap: var(--space-3); justify-items: start; }
    @media (min-width: 768px) {
      table { table-layout: fixed; width: 100%; }
      .mat-mdc-cell { padding-block: var(--space-2); }
      .mat-column-supplier { width: 24%; }
      .mat-column-received { width: 8rem; }
      .mat-column-done { width: 9.5rem; }
      .by { display: block; }
      .mat-column-action { width: 13rem; text-align: end; text-overflow: clip; padding-inline-end: var(--space-6); } /* clear of the How to use tab */
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FollowUps implements OnInit {
  private readonly api = inject(SuppliersApi);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly live = inject(LiveChanges);
  private readonly router = inject(Router);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;

  protected readonly shown = SHOWN;
  protected readonly view = signal<State>({ kind: 'loading' });
  protected readonly tab = signal<FollowUpState>(this.query.get('tab') === 'done' ? 'done' : 'todo');
  protected readonly page = signal(1);
  protected readonly columns = (): readonly string[] => (this.tab() === 'todo' ? ['supplier', 'points', 'received', 'action'] : ['supplier', 'comment', 'done', 'action']);
  protected readonly date = (iso: string | null): string => (iso ? ukDate(iso) : '');
  protected readonly pointsOf = (row: FollowUpRow): readonly QuestionnaireItem[] => row.sets.flatMap((set) => set.questions.filter((q) => q.check));
  protected readonly liveRefresh = onLiveChange(() => void this.load(true));
  private loads = 0;

  ngOnInit(): void {
    void this.load();
  }

  protected setTab(tab: FollowUpState): void {
    this.tab.set(tab);
    this.page.set(1);
    void this.router.navigate([], { queryParams: { tab: tab === 'done' ? 'done' : null }, replaceUrl: true });
    void this.load();
  }

  protected onPage(event: PageEvent): void {
    this.page.set(event.pageIndex + 1);
    void this.load();
  }

  /** quiet: the list stays on screen (live refresh, after saving). */
  protected async load(quiet = false): Promise<void> {
    const mine = ++this.loads; // an older answer never replaces a newer one (tabs pressed quickly)
    if (!quiet) this.view.set({ kind: 'loading' });
    try {
      const page = await firstValueFrom(this.api.followUps(this.tab(), this.page()));
      if (mine !== this.loads) return;
      if (page.data.length === 0 && this.page() > 1) { // the last row of the last page was just done
        this.page.set(Math.max(1, page.meta.last_page));
        await this.load(quiet);
        return;
      }
      this.view.set({ kind: 'ready', page });
    } catch {
      if (mine === this.loads && !quiet) this.view.set({ kind: 'error' });
    }
  }

  protected followUp(row: FollowUpRow): Promise<void> {
    const until = row.sets.map((set) => set.answered_at ?? '').sort().at(-1) ?? '';
    return this.open({ supplier: row.supplier, sets: row.sets, mark: { requestIds: row.sets.map((set) => set.id), until } }, 'Saved. You find it under Done.');
  }

  protected editNote(row: FollowUpRow): Promise<void> {
    return this.open({ supplier: row.supplier, sets: row.sets, mark: null }, 'Comment saved.');
  }

  private async open(data: FollowUpDialogData, done: string): Promise<void> {
    const saved = await firstValueFrom(this.dialog.open<FollowUpDialog, FollowUpDialogData, boolean>(FollowUpDialog, { data, ...FOLLOW_UP_DIALOG_SIZE }).afterClosed());
    if (!saved) return;
    this.snackBar.open(done, 'Close', { duration: 4000 });
    await this.load(true);
    void this.live.check(); // the badge in the menu follows at once
  }
}
