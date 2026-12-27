import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, firstValueFrom, map } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { SupplierDetail, SupplierListItem, SupplierPage } from '../../core/models/catalogue';
import { STANDINGS, SupplierStanding } from '../../core/models/scorecard';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessage } from '../../shared/forms/error-message';
import { collapseSpaces } from '../../shared/forms/normalise';
import { StatusBadge } from '../../shared/ui/status-badge';
import { EmptyState } from '../../shared/ui/empty-state';
import { SUPPLIER_DIALOG_SIZE, SupplierDialog, SupplierDialogData } from './supplier-dialog';

import { Skeleton } from '../../shared/ui/skeleton';
import { SearchField } from '../../shared/ui/search-field';
import { onLiveChange } from '../../core/live/live-changes';
type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; page: SupplierPage };
interface Query { readonly search: string; readonly page: number; readonly standing: SupplierStanding | null; }

/** Only the two labels with a filter button. */
const standingOf = (value: string | null): SupplierStanding | null => (value === 'at_risk' || value === 'attention' ? value : null);

@Component({
  selector: 'hs-suppliers-list',
  imports: [DatePipe, Skeleton, SearchField,
    ReactiveFormsModule, RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatChipsModule, MatPaginatorModule, MatTableModule, EmptyState, StatusBadge,
  ],
  template: `
    <header class="hs-list-head">
      <h1>Suppliers</h1>
      <hs-search-field class="hs-list-head__search" [control]="search" label="Search by name" />
      <div class="hs-list-head__actions">
        @if (auth.canManageTeam()) {
          <a mat-stroked-button routerLink="/import" class="btn" data-test="import-csv">Import CSV</a>
        }
        <button mat-flat-button type="button" class="btn" (click)="add()" data-test="add-supplier"><mat-icon svgIcon="plus" /> Add supplier</button>
      </div>
    </header>

    @let s = state();
    @if (counts(); as n) {
      <mat-chip-listbox class="filters" aria-label="Filter suppliers" [value]="query().standing ?? 'all'" (change)="setStanding($event.value)" data-test="standing-filter">
        <mat-chip-option value="all">All</mat-chip-option>
        <mat-chip-option value="at_risk">At risk ({{ n.at_risk }})</mat-chip-option>
        <mat-chip-option value="attention">Needs attention ({{ n.attention }})</mat-chip-option>
      </mat-chip-listbox>
    }
    @if (s.kind === 'loading') {
      <hs-skeleton kind="table" label="Loading suppliers" />
    } @else if (s.kind === 'error') {
      <mat-card appearance="outlined" class="hs-card"><mat-card-content class="load-error">
        <p role="alert">We couldn't load your suppliers.</p>
        <button mat-stroked-button type="button" class="btn" (click)="load()" data-test="retry">Try again</button>
      </mat-card-content></mat-card>
    } @else if (s.page.meta.total === 0 && !query().search && !query().standing) {
      <hs-empty-state icon="truck" heading="Add your first supplier" text="Record who supplies your ingredients, so certificates can be requested from them.">
        <button mat-flat-button type="button" class="btn" (click)="add()">Add supplier</button>
      </hs-empty-state>
    } @else if (s.page.meta.total === 0) {
      <p class="muted" role="status">
        @if (query().search) {
          No suppliers match "{{ query().search }}"{{ query().standing ? ' with this label' : '' }}.
          <button mat-button type="button" class="btn" (click)="search.setValue('')">Clear search</button>
        } @else {
          No suppliers with this label now.
          <button mat-button type="button" class="btn" (click)="setStanding('all')">Show all</button>
        }
      </p>
    } @else {
      <mat-card appearance="outlined" class="hs-card table-card">
        <table mat-table [dataSource]="s.page.data" class="hs-responsive-table">
          <caption class="visually-hidden">Your suppliers</caption>
          <ng-container matColumnDef="added">
            <th mat-header-cell *matHeaderCellDef scope="col" class="added">Date added</th>
            <td mat-cell *matCellDef="let supplier" data-label="Date added" class="added">{{ supplier.added_on | date: 'd MMM y' }}</td>
          </ng-container>
          <ng-container matColumnDef="name">
            <th mat-header-cell *matHeaderCellDef scope="col">Supplier</th>
            <td mat-cell *matCellDef="let supplier" class="hs-cell--primary">
              <a [routerLink]="['/suppliers', supplier.id]" class="row-link" data-test="supplier-link">{{ supplier.name }}</a>
            </td>
          </ng-container>
          <ng-container matColumnDef="standing">
            <th mat-header-cell *matHeaderCellDef scope="col">Scorecard</th>
            <td mat-cell *matCellDef="let supplier" data-label="Scorecard" class="standing" [attr.data-test]="'standing-' + supplier.id">
              @if (supplier.standing; as standing) {
                @let view = viewOf(standing.status);
                @if (view.colour) { <hs-status-badge [status]="view.colour" [label]="view.label" [detail]="standing.reason" /> } @else { <span class="subtle">{{ view.label }}</span> }
              }
            </td>
          </ng-container>
          <ng-container matColumnDef="country">
            <th mat-header-cell *matHeaderCellDef scope="col">Country</th>
            <td mat-cell *matCellDef="let supplier" data-label="Country">{{ supplier.country?.name ?? '—' }}</td>
          </ng-container>
          <ng-container matColumnDef="ingredients">
            <th mat-header-cell *matHeaderCellDef scope="col">Ingredients</th>
            <td mat-cell *matCellDef="let supplier" data-label="Ingredients">
              <span class="hs-tags">
                @for (name of supplier.ingredient_names ?? []; track $index) { <span class="hs-tag">{{ name }}</span> }
                @let shown = supplier.ingredient_names?.length ?? 0;
                @if (supplier.ingredients_count === 0) { <span class="subtle">None yet</span> }
                @else if (supplier.ingredients_count > shown) { <span class="hs-tag hs-tag--count">{{ shown ? '+' + (supplier.ingredients_count - shown) : supplier.ingredients_count }}</span> }
              </span>
            </td>
          </ng-container>
          <ng-container matColumnDef="edit">
            <th mat-header-cell *matHeaderCellDef scope="col" class="edit"><span class="visually-hidden">Edit</span></th>
            <td mat-cell *matCellDef="let supplier" class="edit">
              <button type="button" class="hs-edit-button" (click)="edit(supplier)" [title]="'Edit ' + supplier.name" [attr.aria-label]="'Edit ' + supplier.name"
                      [attr.data-test]="'edit-supplier-' + supplier.id"><mat-icon svgIcon="edit" /></button>
            </td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="columns"></tr>
          <tr mat-row *matRowDef="let row; columns: columns"></tr>
        </table>
        <mat-paginator [length]="s.page.meta.total" [pageSize]="25" [pageIndex]="query().page - 1" [hidePageSize]="true"
                       (page)="onPage($event)" aria-label="Choose page" />
      </mat-card>
    }
  `,
  styles: `
    :host { display: grid; gap: var(--space-4); }
    .btn { min-height: var(--touch-target); }
    .filters mat-chip-option { --mat-chip-container-height: var(--touch-target); } /* touch targets */
    .standing { max-width: 20rem; padding-block: var(--space-2); }
    @media (min-width: 768px) and (max-width: 1199px) { td, th { padding-inline: var(--space-2); } } /* all columns fit on a tablet */
    .table-card { overflow: hidden; }
    .row-link { display: inline-flex; align-items: center; min-height: var(--touch-target); font-weight: var(--weight-semibold); }
    .added { width: 9rem; white-space: nowrap; color: var(--color-text-muted); }
    .edit { width: 72px; padding-inline: var(--space-2) var(--space-5); text-align: right; } /* clear of the How to use tab */
    @media (max-width: 767px) { /* on a phone card: top right, beside the name */
      .mat-mdc-row { position: relative; }
      td.edit { position: absolute; top: var(--space-4); right: var(--space-2); width: auto; padding: 0; }
      .added { width: auto; }
      .standing { max-width: none; padding-block: 0; }
      .standing hs-status-badge { flex: 1; min-width: 0; justify-items: end; text-align: end; }
      .hs-cell--primary { order: -1; padding-inline-end: var(--space-12); }
    }
    .load-error { display: grid; gap: var(--space-3); justify-items: start; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuppliersList implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(SuppliersApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private opening = false;

  protected readonly columns = ['added', 'name', 'standing', 'country', 'ingredients', 'edit'];
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly query = signal<Query>({ search: '', page: 1, standing: null });
  protected readonly viewOf = (status: SupplierStanding): (typeof STANDINGS)[SupplierStanding] => STANDINGS[status];
  /** Kept while the next page loads, so the filter does not jump away. */
  protected readonly counts = signal<SupplierPage['standings'] | null>(null);
  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly liveRefresh = onLiveChange(() => void this.load(true));
  /** Only the newest request may update the list (a slow older reply must not overwrite a newer one). */
  private latestRequest = 0;

  constructor() {
    this.search.valueChanges.pipe(
      debounceTime(300),
      map((value) => collapseSpaces(value)),
      distinctUntilChanged(),
      takeUntilDestroyed(),
    ).subscribe((search) => this.go({ ...this.query(), search, page: 1 }));
  }

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const page = Number(params.get('page'));
    const search = collapseSpaces(params.get('search') ?? '').slice(0, 100);
    this.query.set({ search, page: Number.isInteger(page) && page > 0 ? page : 1, standing: standingOf(params.get('standing')) });
    this.search.setValue(search, { emitEvent: false });
    void this.load();
  }

  /** silent: a live refresh (5 Nov 2026) keeps the list on screen instead of showing the skeleton. */
  async load(silent = false): Promise<void> {
    const request = ++this.latestRequest;
    if (!silent || this.state().kind !== 'ready') {
      this.state.set({ kind: 'loading' });
    }
    try {
      const { search, page, standing } = this.query();
      const result = await firstValueFrom(this.api.list(search, page, standing));
      if (request === this.latestRequest) {
        this.state.set({ kind: 'ready', page: result });
        this.counts.set(result.standings ?? null);
      }
    } catch {
      if (request === this.latestRequest && !(silent && this.state().kind === 'ready')) {
        this.state.set({ kind: 'error' });
      }
    }
  }

  protected setStanding(value: string | undefined): void {
    this.go({ ...this.query(), page: 1, standing: standingOf(value ?? null) });
  }

  protected onPage(event: PageEvent): void {
    this.go({ ...this.query(), page: event.pageIndex + 1 });
  }

  protected async add(): Promise<void> {
    const data: SupplierDialogData = { supplier: null };
    const ref = this.dialog.open<SupplierDialog, SupplierDialogData, SupplierDetail>(SupplierDialog, { data, ...SUPPLIER_DIALOG_SIZE });
    const saved = await firstValueFrom(ref.afterClosed());
    if (saved) {
      await this.router.navigate(['/suppliers', saved.id]);
    }
  }

  /** 22 Dec 2026 (Bilal): edit from the list. The pressed button shows the dots while the details load (ButtonWait). */
  protected async edit(row: SupplierListItem): Promise<void> {
    if (this.opening) {
      return;
    }
    this.opening = true;
    try {
      const data: SupplierDialogData = { supplier: await firstValueFrom(this.api.get(row.id)) };
      const ref = this.dialog.open<SupplierDialog, SupplierDialogData, SupplierDetail>(SupplierDialog, { data, ...SUPPLIER_DIALOG_SIZE });
      if (await firstValueFrom(ref.afterClosed())) {
        this.snackBar.open('Supplier saved.', 'Close', { duration: 4000 });
        await this.load(true);
      }
    } catch (error) {
      this.snackBar.open(errorMessage(error, 'The supplier could not be opened. Please try again.'), 'Close', { duration: 6000 });
    } finally {
      this.opening = false;
    }
  }

  private go(query: Query): void {
    this.query.set(query);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { search: query.search || null, page: query.page > 1 ? query.page : null, standing: query.standing },
      replaceUrl: true,
    });
    void this.load();
  }
}
