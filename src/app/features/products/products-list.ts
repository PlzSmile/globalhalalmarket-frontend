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
import { MatTableModule } from '@angular/material/table';
import { ProductsApi } from '../../core/api/products-api';
import { Paginated, ProductDetail, ProductListItem } from '../../core/models/catalogue';
import { AuthService } from '../../core/auth/auth.service';
import { collapseSpaces } from '../../shared/forms/normalise';
import { EmptyState } from '../../shared/ui/empty-state';
import { ProductDialog, ProductDialogData } from './product-dialog';

import { Skeleton } from '../../shared/ui/skeleton';
import { SearchField } from '../../shared/ui/search-field';
import { onLiveChange } from '../../core/live/live-changes';
type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; page: Paginated<ProductListItem> };

@Component({
  selector: 'hs-products-list',
  imports: [DatePipe, Skeleton, SearchField,
    ReactiveFormsModule, RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatPaginatorModule, MatTableModule, EmptyState,
  ],
  template: `
    <header class="hs-list-head">
      <h1>Products</h1>
      <hs-search-field class="hs-list-head__search" [control]="search" label="Search by name or SKU" />
      <div class="hs-list-head__actions">
        @if (auth.canManageTeam()) {
          <a mat-stroked-button routerLink="/import" class="btn" data-test="import-csv">Import CSV</a>
        }
        <button mat-flat-button type="button" class="btn" (click)="add()" data-test="add-product"><mat-icon svgIcon="plus" /> Add product</button>
      </div>
    </header>

    @let s = state();
    @if (s.kind === 'loading') {
      <hs-skeleton kind="table" label="Loading products" />
    } @else if (s.kind === 'error') {
      <mat-card appearance="outlined" class="hs-card"><mat-card-content class="load-error">
        <p role="alert">We couldn't load your products.</p>
        <button mat-stroked-button type="button" class="btn" (click)="load()" data-test="retry">Try again</button>
      </mat-card-content></mat-card>
    } @else if (s.page.meta.total === 0 && !query().search) {
      <hs-empty-state icon="box" heading="Add your first product" text="List the products you export. Then add their ingredients and who supplies them.">
        <button mat-flat-button type="button" class="btn" (click)="add()">Add product</button>
      </hs-empty-state>
    } @else if (s.page.meta.total === 0) {
      <p class="muted" role="status">No products match "{{ query().search }}".
        <button mat-button type="button" class="btn" (click)="search.setValue('')">Clear search</button></p>
    } @else {
      <mat-card appearance="outlined" class="hs-card table-card">
        <table mat-table [dataSource]="s.page.data" class="hs-responsive-table hs-two-lines">
          <caption class="visually-hidden">Your products</caption>
          <ng-container matColumnDef="added">
            <th mat-header-cell *matHeaderCellDef scope="col" class="added">Date added</th>
            <td mat-cell *matCellDef="let p" data-label="Date added" class="added">{{ p.added_on | date: 'd MMM y' }}</td>
          </ng-container>
          <ng-container matColumnDef="name">
            <th mat-header-cell *matHeaderCellDef scope="col">Product</th>
            <td mat-cell *matCellDef="let p" class="hs-cell--primary">
              <a [routerLink]="['/products', p.id]" class="row-link" data-test="product-link">{{ p.name }}</a>
              @if (p.sku) { <span class="subtle mono sku"> · {{ p.sku }}</span> }
            </td>
          </ng-container>
          <ng-container matColumnDef="ingredients">
            <th mat-header-cell *matHeaderCellDef scope="col">Ingredients</th>
            <td mat-cell *matCellDef="let p" data-label="Ingredients">
              <span class="hs-tags">
                @for (name of p.ingredient_names ?? []; track $index) { <span class="hs-tag" [title]="name">{{ name }}</span> }
                @let shown = p.ingredient_names?.length ?? 0;
                @if (p.ingredients_count === 0) { <span class="subtle">None yet</span> }
                @else if (p.ingredients_count > shown) { <span class="hs-tag hs-tag--count">{{ shown ? '+' + (p.ingredients_count - shown) : p.ingredients_count }}</span> }
              </span>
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
    @media (min-width: 768px) { .mat-column-ingredients { width: 55%; } .sku { white-space: nowrap; } } @media (min-width: 768px) and (max-width: 1199px) { .added { width: 7.5rem; } .mat-column-ingredients { width: 48%; } } /* four names in two lines */
    @media (max-width: 767px) { .added { width: auto; } .hs-cell--primary { order: -1; } } /* on a phone card the name comes first */
    .load-error { display: grid; gap: var(--space-3); justify-items: start; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductsList implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(ProductsApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);

  protected readonly columns = ['added', 'name', 'ingredients'];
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
    if (params.get('add') === '1') { // 27 Dec 2026: "Add" on the dashboard opens the form at once
      void this.router.navigate([], { relativeTo: this.route, queryParams: { add: null }, queryParamsHandling: 'merge', replaceUrl: true });
      void this.add();
    }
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
    const data: ProductDialogData = { product: null };
    const ref = this.dialog.open<ProductDialog, ProductDialogData, ProductDetail>(ProductDialog, {
      data, autoFocus: 'first-tabbable', width: '520px', maxWidth: 'calc(100vw - 32px)',
    });
    const saved = await firstValueFrom(ref.afterClosed());
    if (saved) {
      await this.router.navigate(['/products', saved.id]);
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
