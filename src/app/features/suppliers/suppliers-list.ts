import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, firstValueFrom, map } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { Paginated, SupplierDetail, SupplierListItem } from '../../core/models/catalogue';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessage } from '../../shared/forms/error-message';
import { collapseSpaces } from '../../shared/forms/normalise';
import { EmptyState } from '../../shared/ui/empty-state';
import { SUPPLIER_DIALOG_SIZE, SupplierDialog, SupplierDialogData } from './supplier-dialog';

import { Skeleton } from '../../shared/ui/skeleton';
import { SearchField } from '../../shared/ui/search-field';
import { onLiveChange } from '../../core/live/live-changes';
type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; page: Paginated<SupplierListItem> };

@Component({
  selector: 'hs-suppliers-list',
  imports: [DatePipe, Skeleton, SearchField,
    ReactiveFormsModule, RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatPaginatorModule, MatTableModule, EmptyState,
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
    @if (s.kind === 'loading') {
      <hs-skeleton kind="table" label="Loading suppliers" />
    } @else if (s.kind === 'error') {
      <mat-card appearance="outlined" class="hs-card"><mat-card-content class="load-error">
        <p role="alert">We couldn't load your suppliers.</p>
        <button mat-stroked-button type="button" class="btn" (click)="load()" data-test="retry">Try again</button>
      </mat-card-content></mat-card>
    } @else if (s.page.meta.total === 0 && !query().search) {
      <hs-empty-state icon="truck" heading="Add your first supplier" text="Record who supplies your ingredients, so certificates can be requested from them.">
        <button mat-flat-button type="button" class="btn" (click)="add()">Add supplier</button>
      </hs-empty-state>
    } @else if (s.page.meta.total === 0) {
      <p class="muted" role="status">No suppliers match "{{ query().search }}".
        <button mat-button type="button" class="btn" (click)="search.setValue('')">Clear search</button></p>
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
    .table-card { overflow: hidden; }
    .row-link { display: inline-flex; align-items: center; min-height: var(--touch-target); font-weight: var(--weight-semibold); }
    .added { width: 9rem; white-space: nowrap; color: var(--color-text-muted); }
    .edit { width: 72px; padding-inline: var(--space-2) var(--space-5); text-align: right; } /* clear of the How to use tab */
    @media (max-width: 767px) { /* on a phone card: top right, beside the name */
      .mat-mdc-row { position: relative; }
      td.edit { position: absolute; top: var(--space-4); right: var(--space-2); width: auto; padding: 0; }
      .added { width: auto; }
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

  protected readonly columns = ['added', 'name', 'country', 'ingredients', 'edit'];
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly query = signal({ search: '', page: 1 });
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
    ).subscribe((search) => this.go({ search, page: 1 }));
  }

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const page = Number(params.get('page'));
    const search = collapseSpaces(params.get('search') ?? '').slice(0, 100);
    this.query.set({ search, page: Number.isInteger(page) && page > 0 ? page : 1 });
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
      const { search, page } = this.query();
      const result = await firstValueFrom(this.api.list(search, page));
      if (request === this.latestRequest) {
        this.state.set({ kind: 'ready', page: result });
      }
    } catch {
      if (request === this.latestRequest && !(silent && this.state().kind === 'ready')) {
        this.state.set({ kind: 'error' });
      }
    }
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

  private go(query: { search: string; page: number }): void {
    this.query.set(query);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { search: query.search || null, page: query.page > 1 ? query.page : null },
      replaceUrl: true,
    });
    void this.load();
  }
}
