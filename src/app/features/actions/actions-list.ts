import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { ActionsApi } from '../../core/api/actions-api';
import { MarketsApi } from '../../core/api/markets-api';
import { shortReason } from '../../shared/text/short-reason';
import { onLiveChange } from '../../core/live/live-changes';
import { ActionItem, ActionState } from '../../core/models/actions';
import { Paginated } from '../../core/models/catalogue';
import { AuthorityCode, MarketOption, marketLabel } from '../../core/models/markets';
import { ukDate } from '../../shared/format/uk-date';
import { EmptyState } from '../../shared/ui/empty-state';
import { Skeleton } from '../../shared/ui/skeleton';
import { StatusBadge } from '../../shared/ui/status-badge';
import { ActionDialog, ActionDialogData } from './action-dialog';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; page: Paginated<ActionItem> };
type OwnerFilter = 'me' | 'none' | null;

/** "Fixed on 22 Dec 2026" / "Market removed on 22 Dec 2026". */
export function closedText(action: ActionItem): string {
  return action.closed_at ? `${action.closed_label ?? 'Closed'} on ${ukDate(action.closed_at)}` : '';
}

/**
 * 21 Dec 2026: Actions list. One automatic action per red or amber product × market; the team sets owner, due date
 * and note. Closed actions are kept (read-only) as proof of follow-up.
 */
@Component({
  selector: 'hs-actions-list',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatChipsModule, MatFormFieldModule, MatPaginatorModule, MatSelectModule, MatTableModule, EmptyState, Skeleton, StatusBadge],
  template: `
    <header class="hs-list-head">
      <h1>Actions</h1>
    </header>

    <div class="filters">
      <mat-chip-listbox aria-label="Open or closed actions" [value]="state()" (change)="setState($event.value ?? 'open')">
        <mat-chip-option value="open" data-test="tab-open">Open</mat-chip-option>
        <mat-chip-option value="closed" data-test="tab-closed">Closed</mat-chip-option>
      </mat-chip-listbox>
      @if (state() === 'open') {
        <mat-chip-listbox aria-label="Filter actions" [value]="filterValue()" (change)="setFilter($event.value ?? 'all')">
          <mat-chip-option value="all" data-test="filter-all">All</mat-chip-option>
          <mat-chip-option value="me" data-test="filter-mine">Mine</mat-chip-option>
          <mat-chip-option value="none" data-test="filter-none">No owner</mat-chip-option>
          <mat-chip-option value="overdue" data-test="filter-overdue">Overdue</mat-chip-option>
        </mat-chip-listbox>
      }
      @if (markets().length > 1) {
        <mat-form-field appearance="outline" class="market-filter" subscriptSizing="dynamic">
          <mat-label>Market</mat-label>
          <mat-select [value]="market()" (selectionChange)="setMarket($event.value)" data-test="market-filter">
            <mat-option [value]="null">All markets</mat-option>
            @for (m of markets(); track m.code) { <mat-option [value]="m.code">{{ label(m.code) }}</mat-option> }
          </mat-select>
        </mat-form-field>
      }
    </div>

    @let s = view();
    @if (s.kind === 'loading') {
      <hs-skeleton kind="table" label="Loading actions" />
    } @else if (s.kind === 'error') {
      <mat-card appearance="outlined" class="hs-card"><mat-card-content class="load-error">
        <p role="alert">We couldn't load your actions.</p>
        <button mat-stroked-button type="button" class="btn" (click)="load()" data-test="retry">Try again</button>
      </mat-card-content></mat-card>
    } @else if (s.page.meta.total === 0 && state() === 'open' && filterValue() === 'all') {
      <hs-empty-state icon="check" heading="No open actions" text="No open actions. Every product is green in every market." />
    } @else if (s.page.meta.total === 0) {
      <p class="muted" role="status">{{ state() === 'closed' ? 'No closed actions yet.' : 'No actions match this filter.' }}</p>
    } @else {
      <mat-card appearance="outlined" class="hs-card table-card">
        <table mat-table [dataSource]="s.page.data" class="hs-responsive-table hs-two-lines">
          <caption class="visually-hidden">{{ state() === 'open' ? 'Open actions' : 'Closed actions' }}</caption>
          <ng-container matColumnDef="product">
            <th mat-header-cell *matHeaderCellDef scope="col">Product</th>
            <td mat-cell *matCellDef="let a" class="hs-cell--primary" [title]="a.reason ?? ''">
              @if (a.closed_at) { <a [routerLink]="['/products', a.product.id]" class="row-link">{{ a.product.name }}</a> }
              @else { <button type="button" class="row-link row-button" (click)="edit(a)" [attr.data-test]="'edit-' + a.id">{{ a.product.name }}</button> }
              <span class="subtle"> · {{ a.market.short_name }}</span>
              @if (a.reason) { <span class="reason">{{ shortReason(a.reason) }}</span> }
            </td>
          </ng-container>
          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef scope="col">Status</th>
            <td mat-cell *matCellDef="let a" data-label="Status"><hs-status-badge [status]="a.current_status ?? a.worst_status" /></td>
          </ng-container>
          <ng-container matColumnDef="owner">
            <th mat-header-cell *matHeaderCellDef scope="col">Owner</th>
            <td mat-cell *matCellDef="let a" data-label="Owner">{{ a.owner?.name ?? 'No owner' }}</td>
          </ng-container>
          <ng-container matColumnDef="due">
            <th mat-header-cell *matHeaderCellDef scope="col">{{ state() === 'open' ? 'Due' : 'Closed' }}</th>
            <td mat-cell *matCellDef="let a" [attr.data-label]="state() === 'open' ? 'Due' : 'Closed'" class="date">
              @if (a.closed_at) { {{ closed(a) }} }
              @else if (a.due_on) { <span [class.overdue]="a.overdue">{{ date(a.due_on) }}@if (a.overdue) { <span class="late"> overdue</span> }</span> }
              @else { <span class="subtle">Not set</span> }
            </td>
          </ng-container>
          <ng-container matColumnDef="opened">
            <th mat-header-cell *matHeaderCellDef scope="col">Opened</th>
            <td mat-cell *matCellDef="let a" data-label="Opened" class="date">{{ date(a.opened_at) }}</td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="columns"></tr>
          <tr mat-row *matRowDef="let row; columns: columns" data-test="action-row"></tr>
        </table>
        <mat-paginator [length]="s.page.meta.total" [pageSize]="25" [pageIndex]="page() - 1" [hidePageSize]="true" (page)="onPage($event)" aria-label="Choose page" />
      </mat-card>
    }
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-4); }
    .filters { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); }
    .date { white-space: nowrap; }
    .reason { display: block; color: var(--color-text-muted); font-size: var(--text-sm); }
    @media (min-width: 768px) {
      table { table-layout: fixed; width: 100%; }
      .market-filter { max-width: 18rem; }
      .mat-column-product { width: auto; }
      .mat-column-status { width: 11.5rem; }
      .mat-column-owner { width: 7.5rem; }
      .mat-column-due, .mat-column-opened { width: 7rem; }
      .late { display: block; font-size: var(--text-xs); }
      .reason { font-size: var(--text-xs); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    }
    @media (min-width: 768px) and (max-width: 1199px) { .mat-column-opened { display: none; } .mat-column-status { width: 10rem; } .mat-column-owner { width: 6.5rem; } .mat-column-due { width: 6.5rem; } .reason { white-space: normal; } }
    .filters mat-chip-option { --mat-chip-container-height: var(--touch-target); }
    .market-filter { width: 100%; }
    .btn { min-height: var(--touch-target); }
    .row-button { background: none; border: 0; padding: 0; font: inherit; color: var(--color-link); cursor: pointer; text-align: left; min-height: var(--touch-target); }
    .row-button:hover { text-decoration: underline; }
    .subtle { color: var(--color-text-muted); }
    .overdue { color: var(--color-danger-fg); font-weight: 600; }
    .load-error { display: grid; gap: var(--space-3); justify-items: start; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActionsList implements OnInit {
  private readonly api = inject(ActionsApi);
  private readonly marketsApi = inject(MarketsApi);
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  /** The list shows what is wrong; the advice after it is on the product page (and on hover). */
  protected readonly shortReason = shortReason;
  protected readonly columns = ['product', 'status', 'owner', 'due', 'opened'];
  protected readonly view = signal<State>({ kind: 'loading' });
  protected readonly state = signal<ActionState>('open');
  protected readonly owner = signal<OwnerFilter>(null);
  protected readonly overdue = signal(false);
  protected readonly market = signal<AuthorityCode | null>(null);
  /** The company's own export markets (the filter shows only when there are two or more). */
  protected readonly markets = signal<readonly MarketOption[]>([]);
  protected readonly page = signal(1);

  protected readonly liveRefresh = onLiveChange(() => void this.load(true));

  async ngOnInit(): Promise<void> {
    void firstValueFrom(this.marketsApi.list()).then((all) => this.markets.set(all.filter((m) => m.selected))).catch(() => undefined);
    await this.load();
    const id = Number(this.route.snapshot.queryParamMap.get('action'));
    if (Number.isInteger(id) && id > 0) {
      try {
        this.open(await firstValueFrom(this.api.get(id)));
      } catch {
        // an action of another company or one that no longer exists: the list is enough
      }
    }
  }

  protected filterValue(): 'all' | 'me' | 'none' | 'overdue' {
    return this.overdue() ? 'overdue' : (this.owner() ?? 'all');
  }

  protected setState(state: ActionState): void {
    this.state.set(state);
    this.owner.set(null);
    this.overdue.set(false);
    this.page.set(1);
    void this.load();
  }

  protected setFilter(value: 'all' | 'me' | 'none' | 'overdue'): void {
    this.owner.set(value === 'me' || value === 'none' ? value : null);
    this.overdue.set(value === 'overdue');
    this.page.set(1);
    void this.load();
  }

  protected setMarket(code: AuthorityCode | null): void {
    this.market.set(code);
    this.page.set(1);
    void this.load();
  }

  protected onPage(event: PageEvent): void {
    this.page.set(event.pageIndex + 1);
    void this.load();
  }

  async load(quiet = false): Promise<void> {
    if (!quiet) { this.view.set({ kind: 'loading' }); }
    try {
      const page = await firstValueFrom(this.api.list({ state: this.state(), owner: this.owner(), overdue: this.overdue(), market: this.market(), page: this.page() }));
      this.view.set({ kind: 'ready', page });
    } catch {
      if (!quiet) { this.view.set({ kind: 'error' }); }
    }
  }

  protected edit(action: ActionItem): void {
    this.open(action);
  }

  private open(action: ActionItem): void {
    if (action.closed_at) { return; }
    const ref = this.dialog.open<ActionDialog, ActionDialogData, ActionItem>(ActionDialog, {
      data: { action }, autoFocus: 'first-tabbable', width: '520px', maxWidth: 'calc(100vw - 32px)',
    });
    ref.afterClosed().subscribe((saved) => {
      if (this.route.snapshot.queryParamMap.has('action')) {
        void this.router.navigate([], { queryParams: { action: null }, queryParamsHandling: 'merge', replaceUrl: true });
      }
      if (saved) { void this.load(true); }
    });
  }

  protected date(iso: string): string { return ukDate(iso); }
  protected label(code: AuthorityCode): string { return marketLabel(code); }
  protected closed(action: ActionItem): string { return closedText(action); }
}
