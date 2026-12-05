import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, afterRenderEffect, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, filter, firstValueFrom, map, of, switchMap } from 'rxjs';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { ComplianceApi } from '../../core/api/compliance-api';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { NamedRef, Paginated } from '../../core/models/catalogue';
import { ComplianceCell, ComplianceFilters, ComplianceStatus, ProductComplianceRow, STATUS_LABELS } from '../../core/models/compliance';
import { DashboardMarket } from '../../core/models/dashboard';
import { AuthorityCode } from '../../core/models/markets';
import { collapseSpaces } from '../../shared/forms/normalise';
import { ukDate } from '../../shared/format/uk-date';
import { StatusBadge } from '../../shared/ui/status-badge';
import { ComplianceReasonsDialog, ComplianceReasonsDialogData } from './compliance-reasons-dialog';
import { statusDetail } from './compliance-format';

import { Skeleton } from '../../shared/ui/skeleton';
type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; page: Paginated<ProductComplianceRow> };

const STATUSES: readonly ComplianceStatus[] = ['red', 'amber', 'green'];
const EMPTY: ComplianceFilters = { market: null, status: null, supplier: null, search: '', page: 1 };

/** Product × market matrix. The URL holds the filters (shareable inside the team, survives reload). */
@Component({
  selector: 'hs-compliance-matrix',
  imports: [Skeleton, 
    ReactiveFormsModule, RouterLink, MatAutocompleteModule, MatButtonModule, MatChipsModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatPaginatorModule, MatSelectModule, MatTableModule, StatusBadge,
  ],
  template: `
    <div class="filters">
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Market</mat-label>
        <mat-select [value]="filters().market" (selectionChange)="go({ market: $event.value, page: 1 })" data-test="market-filter">
          <mat-option [value]="null">All markets</mat-option>
          @for (m of markets(); track m.code) { <mat-option [value]="m.code">{{ m.market }} · {{ m.authority }}</mat-option> }
        </mat-select>
      </mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Status</mat-label>
        <mat-select [value]="filters().status" (selectionChange)="go({ status: $event.value, page: 1 })" data-test="status-filter">
          <mat-option [value]="null">Any status</mat-option>
          @for (s of statuses; track s) { <mat-option [value]="s">{{ labels[s] }}</mat-option> }
        </mat-select>
      </mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Supplier</mat-label>
        <input matInput [formControl]="supplierInput" [matAutocomplete]="auto" maxlength="160" data-test="supplier-filter" />
        <mat-autocomplete #auto="matAutocomplete" [displayWith]="displaySupplier" (optionSelected)="setSupplier($event)">
          @for (s of supplierOptions(); track s.id) { <mat-option [value]="s">{{ s.name }}</mat-option> }
        </mat-autocomplete>
      </mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Search product or SKU</mat-label>
        <input matInput type="search" [formControl]="search" maxlength="100" data-test="search" />
      </mat-form-field>
    </div>

    @if (filters().supplier !== null) {
      <mat-chip-set aria-label="Supplier filter">
        <mat-chip [removable]="true" (removed)="go({ supplier: null, page: 1 })">
          Supplier: {{ supplierName() ?? '…' }}
          <button matChipRemove type="button" aria-label="Remove the supplier filter"><mat-icon svgIcon="close" /></button>
        </mat-chip>
      </mat-chip-set>
    }

    @let s = state();
    @if (s.kind === 'loading') {
      <hs-skeleton kind="table" label="Loading products" />
    } @else if (s.kind === 'error') {
      <div class="load-error">
        <p role="alert">We couldn't load the products.</p>
        <button mat-stroked-button type="button" class="btn" (click)="load()" data-test="retry">Try again</button>
      </div>
    } @else if (s.page.meta.total === 0) {
      <p class="muted" role="status">No products match these filters.</p>
    } @else {
      <!-- 5 Dec 2026 (Bilal): with 8 markets the last column was cut off unseen; a fade and arrow show more to the right. -->
      <div class="matrix-wrap" [class.matrix-wrap--more]="moreRight()" [class.matrix-wrap--less]="moreLeft()">
      <div class="matrix-scroll" #scroller (scroll)="checkScroll()">
        <table mat-table [dataSource]="s.page.data" class="hs-responsive-table matrix">
          <caption class="visually-hidden">Products and their status in each market</caption>
          <ng-container matColumnDef="product" sticky>
            <th mat-header-cell *matHeaderCellDef scope="col"><span class="prod"><span class="row-no row-no--head" aria-hidden="true">#</span><span>Product</span></span></th>
            <td mat-cell *matCellDef="let row; let i = index" class="hs-cell--primary">
              <!-- 5 Dec 2026 (Bilal): a running number at the start of each row (continues across pages). -->
              <div class="prod">
                <span class="row-no" data-test="row-no">{{ (filters().page - 1) * pageSize + i + 1 }}</span>
                <span class="prod__text">
                  <a [routerLink]="['/products', row.id]" class="row-link">{{ row.name }}</a>
                  @if (row.sku) { <span class="sku subtle mono">{{ row.sku }}</span> }
                </span>
              </div>
            </td>
          </ng-container>
          @for (m of markets(); track m.code) {
            <ng-container [matColumnDef]="m.code">
              <th mat-header-cell *matHeaderCellDef scope="col" class="market-col" [attr.title]="m.market + ' · ' + m.authority">
                <span class="mh"><span class="mh__authority">{{ m.authority }}</span><span class="mh__market">{{ shortMarket(m.market) }}</span></span>
              </th>
              <td mat-cell *matCellDef="let row" class="market-col" [attr.data-label]="m.market + ' · ' + m.authority">
                @let c = cell(row, m.code);
                @if (c?.not_sold) {
                  <!-- 5 Nov 2026: the product is not exported to this market, so it is not checked here. -->
                  <span class="not-sold" data-test="not-sold" [attr.aria-label]="row.name + ': not sold in ' + m.market">Not sold here</span>
                } @else {
                <button type="button" class="cell-button" (click)="openReasons(row, m.code)" [attr.aria-label]="cellLabel(row, m, c)" data-test="cell">
                  @if (c?.status; as status) {
                    <hs-status-badge [status]="status" [reason]="c?.reason ?? null" [detail]="detail(c)" />
                  } @else {
                    <span class="muted">Not calculated yet</span>
                  }
                </button>
                }
              </td>
            </ng-container>
          }
          <tr mat-header-row *matHeaderRowDef="columns()"></tr>
          <tr mat-row *matRowDef="let row; columns: columns()"></tr>
        </table>
      </div>
      @if (moreLeft()) {
        <button type="button" class="more-btn more-btn--left" (click)="scrollBy(-1)" aria-label="Show earlier markets" data-test="less-markets">
          <mat-icon svgIcon="chevron-left" />
        </button>
      }
      @if (moreRight()) {
        <button type="button" class="more-btn more-btn--right" (click)="scrollBy(1)" aria-label="Show more markets" data-test="more-markets">
          <mat-icon svgIcon="chevron-right" />
        </button>
      }
      </div>
      <mat-paginator [length]="s.page.meta.total" [pageSize]="pageSize" [pageIndex]="filters().page - 1" [hidePageSize]="true" (page)="onPage($event)" aria-label="Choose page" />
    }
  `,
  styles: `
    :host { display: grid; gap: var(--space-3); }
    .filters { display: grid; gap: var(--space-3); grid-template-columns: minmax(0, 1fr); }
    @media (min-width: 768px) { .filters { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (min-width: 1200px) { .filters { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
    .not-sold { display: inline-flex; align-items: center; min-height: var(--touch-target); color: var(--color-text-subtle, var(--color-text-muted)); font-size: var(--text-sm); }
    /* Tablet/desktop: the table scrolls sideways inside the card, never the page; the product column stays put. */
    .matrix-wrap { position: relative; min-width: 0; --prod-w: 240px; }
    .matrix-scroll { overflow-x: auto; }
    .matrix { min-width: 100%; }
    .sku { display: block; white-space: nowrap; font-size: var(--text-sm); }
    .mh { display: grid; gap: 2px; line-height: 1.25; }
    .mh__authority { font-weight: var(--weight-bold); color: var(--color-text); }
    .mh__market { font-size: var(--text-sm); font-weight: var(--weight-regular, 400); color: var(--color-text-muted); }
    .more-btn { display: none; }
    .prod { display: flex; align-items: flex-start; gap: var(--space-2); }
    .prod__text { display: grid; min-width: 0; }
    .row-no { flex: none; min-width: 1.75rem; min-height: var(--touch-target); display: inline-flex; align-items: center;
      color: var(--color-text-muted); font-size: var(--text-sm); font-variant-numeric: tabular-nums; }
    .row-no--head { min-height: 0; }
    @media (min-width: 768px) {
      /* Product column: fixed width, stays put while the markets scroll under it. */
      .matrix .mat-column-product { width: var(--prod-w); min-width: var(--prod-w); max-width: 280px; }
      /* 5 Dec 2026 (Bilal): the product column is lighter (white) so it reads apart from the markets. */
      .matrix .mat-mdc-table-sticky { box-shadow: 1px 0 0 var(--color-border); }
      .matrix td.mat-column-product { background: var(--color-surface-raised); }
      .matrix th.mat-column-product { background: var(--color-neutral-bg); }
      .matrix .market-col { min-width: 148px; padding-inline: var(--space-2); white-space: nowrap; vertical-align: middle; }
      .matrix th.market-col { white-space: normal; }
      .matrix-wrap--more::after {
        content: ''; position: absolute; inset-block: 0; inset-inline-end: 0; width: 72px; pointer-events: none;
        background: linear-gradient(to right, transparent, var(--mat-card-elevated-container-color, var(--color-surface)));
      }
      .matrix-wrap--less::before {
        content: ''; position: absolute; inset-block: 0; inset-inline-start: var(--prod-w); width: 48px; pointer-events: none; z-index: 2;
        background: linear-gradient(to left, transparent, var(--mat-card-elevated-container-color, var(--color-surface)));
      }
      .more-btn {
        display: inline-flex; align-items: center; justify-content: center; position: absolute; z-index: 3;
        inset-block-start: var(--space-2);
        width: var(--touch-target); height: var(--touch-target); border: 1px solid var(--color-border); border-radius: 50%;
        background: var(--color-surface); color: var(--color-text); box-shadow: var(--shadow-sm); cursor: pointer;
      }
      .more-btn--right { inset-inline-end: var(--space-1); }
      .more-btn--left { inset-inline-start: calc(var(--prod-w) + var(--space-1)); }
      .more-btn:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; }
    }
    .row-link { display: inline-flex; align-items: center; min-height: var(--touch-target); font-weight: var(--weight-semibold); }
    .cell-button {
      display: inline-flex; align-items: center; min-height: var(--touch-target); min-width: var(--touch-target); padding: var(--space-1) 0;
      background: none; border: 0; color: inherit; font: inherit; text-align: start; cursor: pointer;
    }
    .cell-button:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; border-radius: var(--radius-sm); }
    .load-error { display: grid; gap: var(--space-3); justify-items: start; }
    .btn { min-height: var(--touch-target); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComplianceMatrix implements OnInit {
  readonly markets = input.required<readonly DashboardMarket[]>();

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ComplianceApi);
  private readonly suppliers = inject(SuppliersApi);
  private readonly dialog = inject(MatDialog);
  /** A decision in the reasons dialog changed the results (the dashboard refreshes its summary). */
  readonly changed = output<void>();
  private readonly destroyRef = inject(DestroyRef);

  protected readonly statuses = STATUSES;
  protected readonly labels = STATUS_LABELS;
  protected readonly filters = signal<ComplianceFilters>(EMPTY);
  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly supplierName = signal<string | null>(null);
  protected readonly supplierOptions = signal<readonly NamedRef[]>([]);
  protected readonly columns = computed(() => ['product', ...this.markets().map((m) => m.code)]);
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly supplierInput = new FormControl<string | NamedRef>('', { nonNullable: true });
  protected readonly displaySupplier = (value: string | NamedRef | null): string => (value && typeof value !== 'string' ? value.name : (value ?? ''));
  private latestRequest = 0;
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  /** More market columns hidden to the right (tablet/desktop). */
  protected readonly moreRight = signal(false);
  /** Market columns scrolled away to the left (5 Dec 2026: a left arrow to go back). */
  protected readonly moreLeft = signal(false);
  protected readonly pageSize = 25;

  constructor() {
    // After each render (new data, new markets): is anything hidden to the right?
    afterRenderEffect({ read: () => { this.state(); this.markets(); this.checkScroll(); } });
    const onResize = (): void => this.checkScroll();
    window.addEventListener('resize', onResize, { passive: true });
    inject(DestroyRef).onDestroy(() => window.removeEventListener('resize', onResize));
  }

  protected checkScroll(): void {
    const el = this.scroller()?.nativeElement;
    this.moreRight.set(!!el && el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
    this.moreLeft.set(!!el && el.scrollLeft > 4);
  }

  /** One step right (1) or back left (-1). */
  protected scrollBy(direction: 1 | -1): void {
    const el = this.scroller()?.nativeElement;
    el?.scrollBy({ left: direction * Math.max(160, (el.clientWidth - 240) * 0.6), behavior: 'smooth' });
  }

  /** "Gulf (GAC accreditation)" → "Gulf": the authority is already on the line above; the full name is the tooltip. */
  protected shortMarket(market: string): string {
    return market.replace(/\s*\([^)]*\)\s*$/, '');
  }

  ngOnInit(): void {
    // Inputs are set by now, so market codes from the URL can be checked against the company's markets.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => this.fromUrl(params));
    this.search.valueChanges.pipe(debounceTime(300), map((v) => collapseSpaces(v)), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((search) => this.go({ search, page: 1 }));
    this.supplierInput.valueChanges.pipe(
      filter((v): v is string => typeof v === 'string'),
      debounceTime(300),
      map((v) => collapseSpaces(v)),
      distinctUntilChanged(),
      switchMap((text) => (text ? this.suppliers.search(text).pipe(catchError(() => of([] as readonly NamedRef[]))) : of([] as readonly NamedRef[]))),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((list) => this.supplierOptions.set(list));
  }

  protected cell(row: ProductComplianceRow, market: AuthorityCode): ComplianceCell | undefined {
    return row.cells.find((c) => c.market === market);
  }

  /** A button's label replaces its content for screen readers, so the label carries the status, expiry and reason. */
  protected cellLabel(row: ProductComplianceRow, market: DashboardMarket, cell: ComplianceCell | undefined): string {
    const parts = [`${row.name} in ${market.market}: ${cell?.status ? STATUS_LABELS[cell.status] : 'Not calculated yet'}`];
    if (cell?.status && cell.status !== 'red' && cell.next_expiry_on) {
      parts.push(cell.status === 'amber' ? `Expires ${ukDate(cell.next_expiry_on)}` : `Valid until ${ukDate(cell.next_expiry_on)}`);
    }
    if (cell?.status && cell.reason) {
      parts.push(cell.reason);
    }
    parts.push('Show why');
    return parts.join('. ');
  }

    protected detail(cell: ComplianceCell | undefined): string | null {
    return cell ? statusDetail(cell.status, cell.next_expiry_on) : null;
  }

  /** Writes the new filters to the URL; the URL change reloads the page (one source of truth). */
  protected go(patch: Partial<ComplianceFilters>): void {
    const next = { ...this.filters(), ...patch };
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { market: next.market, status: next.status, supplier: next.supplier, q: next.search || null, page: next.page > 1 ? next.page : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected setSupplier(event: MatAutocompleteSelectedEvent): void {
    const supplier = event.option.value as NamedRef;
    this.supplierName.set(supplier.name);
    this.supplierInput.setValue('', { emitEvent: false });
    this.go({ supplier: supplier.id, page: 1 });
  }

  protected onPage(event: PageEvent): void {
    this.go({ page: event.pageIndex + 1 });
  }

  protected async openReasons(row: ProductComplianceRow, market: AuthorityCode): Promise<void> {
    const data: ComplianceReasonsDialogData = { productId: row.id, productName: row.name, market };
    const ref = this.dialog.open(ComplianceReasonsDialog, { data, autoFocus: 'dialog', width: '760px', maxWidth: 'calc(100vw - 32px)' });
    // Keep the component: Material clears ref.componentInstance as soon as the dialog has closed.
    const dialog = ref.componentInstance;
    await firstValueFrom(ref.afterClosed());
    // Only a scope decision changes the results: then refresh in place (focus and scroll stay) and tell the page.
    if (dialog?.changed()) {
      await this.load({ quiet: true });
      this.changed.emit();
    }
  }

  async load(options: { quiet?: boolean } = {}): Promise<void> {
    const request = ++this.latestRequest;
    if (!options.quiet || this.state().kind !== 'ready') {
      this.state.set({ kind: 'loading' });
    }
    try {
      const page = await firstValueFrom(this.api.products(this.filters()));
      if (request === this.latestRequest) {
        this.state.set({ kind: 'ready', page });
      }
    } catch {
      if (request === this.latestRequest) {
        this.state.set({ kind: 'error' });
      }
    }
  }

  private fromUrl(params: ParamMap): void {
    const codes = this.markets().map((m) => m.code);
    const market = params.get('market');
    const status = params.get('status');
    const supplier = Number(params.get('supplier'));
    const page = Number(params.get('page'));
    const next: ComplianceFilters = {
      market: codes.includes(market as AuthorityCode) ? (market as AuthorityCode) : null,
      status: STATUSES.includes(status as ComplianceStatus) ? (status as ComplianceStatus) : null,
      supplier: Number.isInteger(supplier) && supplier > 0 ? supplier : null,
      search: collapseSpaces(params.get('q') ?? '').slice(0, 100),
      page: Number.isInteger(page) && page > 0 ? page : 1,
    };
    this.filters.set(next);
    this.search.setValue(next.search, { emitEvent: false });
    if (next.supplier === null) {
      this.supplierName.set(null);
    } else if (this.supplierName() === null) {
      this.suppliers.get(next.supplier).subscribe({ next: (s) => this.supplierName.set(s.name), error: () => this.go({ supplier: null, page: 1 }) });
    }
    void this.load();
  }
}
