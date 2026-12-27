import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, firstValueFrom, map } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { CertificatesApi } from '../../core/api/certificates-api';
import { MeApi } from '../../core/api/me-api';
import { Paginated } from '../../core/models/catalogue';
import { CERTIFICATE_TYPES, CertificateDetail, CertificateListItem, CertificateStatus, CertificateType, bodyName } from '../../core/models/certificates';
import { expiryNote, ukDate } from '../../shared/format/uk-date';
import { collapseSpaces } from '../../shared/forms/normalise';
import { CertificateStatusBadge } from '../../shared/ui/certificate-status-badge';
import { EmptyState } from '../../shared/ui/empty-state';
import { CertificateDialog, CertificateDialogData } from './certificate-dialog';

import { Skeleton } from '../../shared/ui/skeleton';
import { SearchField } from '../../shared/ui/search-field';
import { onLiveChange } from '../../core/live/live-changes';
type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; page: Paginated<CertificateListItem> };
type Filter = 'all' | CertificateStatus | 'expiring' | 'archived';
interface Query { readonly search: string; readonly status: CertificateStatus | null; readonly type: CertificateType | null; readonly expiring: boolean; readonly archived: boolean; readonly page: number; }

const STATUSES: readonly CertificateStatus[] = ['approved', 'pending', 'rejected'];

/** The list's filters from the address (?search, status, type, expiring, archived, page). */
function fromParams(params: ParamMap): Query {
  const page = Number(params.get('page'));
  const status = params.get('status');
  const type = params.get('type');
  return {
    search: collapseSpaces(params.get('search') ?? '').slice(0, 100),
    status: STATUSES.includes(status as CertificateStatus) ? (status as CertificateStatus) : null,
    type: CERTIFICATE_TYPES.some((t) => t.value === type) ? (type as CertificateType) : null,
    expiring: params.get('expiring') === '1',
    archived: params.get('archived') === '1',
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

@Component({
  selector: 'hs-certificates-list',
  imports: [Skeleton, SearchField, 
    ReactiveFormsModule, RouterLink, MatButtonModule, MatCardModule, MatChipsModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatPaginatorModule, MatSelectModule, MatTableModule, CertificateStatusBadge, EmptyState,
  ],
  template: `
    <header class="hs-list-head">
      <h1>Certificates</h1>
      <hs-search-field class="hs-list-head__search" [control]="search" label="Search body, number or supplier" />
      <div class="hs-list-head__actions">
        <!-- 14 Nov 2026 (Bilal, like Xero's "Invoice Reminders: On"): the expiry reminder status, to its settings -->
        @if (remindersOn() !== null) {
          <a class="reminders-pill" routerLink="/settings" [queryParams]="{ tab: 'reminders' }" [class.reminders-pill--off]="!remindersOn()" data-test="reminders-pill">
            <span class="reminders-pill__dot" aria-hidden="true"></span>Expiry reminders: {{ remindersOn() ? 'On' : 'Off' }}
          </a>
        }
        <button mat-flat-button type="button" class="btn" (click)="add()" data-test="add-certificate"><mat-icon svgIcon="plus" /> Add certificate</button>
      </div>
    </header>

    <div class="filters">
      <mat-chip-listbox aria-label="Filter certificates" [value]="activeFilter()" (change)="setFilter($event.value ?? 'all')">
        @for (f of filters; track f.value) { <mat-chip-option [value]="f.value" [selectable]="true">{{ f.label }}</mat-chip-option> }
      </mat-chip-listbox>
      <!-- 17 Nov 2026 (week 8 follow-up): filter by certificate type -->
      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="type-filter">
        <mat-label>Type</mat-label>
        <mat-select [value]="query().type ?? ''" (selectionChange)="setType($event.value || null)" data-test="type-filter">
          <mat-option value="">All types</mat-option>
          @for (t of types; track t.value) { <mat-option [value]="t.value">{{ t.label }}</mat-option> }
        </mat-select>
      </mat-form-field>
    </div>

    @let s = state();
    @if (s.kind === 'loading') {
      <hs-skeleton kind="table" label="Loading certificates" />
    } @else if (s.kind === 'error') {
      <mat-card appearance="outlined" class="hs-card"><mat-card-content class="load-error">
        <p role="alert">We couldn't load your certificates.</p>
        <button mat-stroked-button type="button" class="btn" (click)="load()" data-test="retry">Try again</button>
      </mat-card-content></mat-card>
    } @else if (s.page.meta.total === 0 && isUnfiltered()) {
      <hs-empty-state icon="file" heading="Add your first certificate" text="Upload your suppliers' halal certificates (PDF), and their BRCGS, ISO 22000, organic or other certificates too. We check every file before storing it.">
        <button mat-flat-button type="button" class="btn" (click)="add()">Add certificate</button>
      </hs-empty-state>
    } @else if (s.page.meta.total === 0) {
      <p class="muted" role="status">No certificates match these filters.</p>
    } @else {
      <mat-card appearance="outlined" class="hs-card table-card">
        <table mat-table [dataSource]="s.page.data" class="hs-responsive-table hs-two-lines">
          <caption class="visually-hidden">Your certificates</caption>
          <ng-container matColumnDef="body">
            <th mat-header-cell *matHeaderCellDef scope="col">Halal Certifier</th>
            <td mat-cell *matCellDef="let c" class="hs-cell--primary">
              <a [routerLink]="['/certificates', c.id]" class="row-link" data-test="certificate-link">{{ name(c) }}</a>
              <!-- week 8: other certificate types show their type; "not in our list" is about halal bodies only -->
              @if (c.type && c.type !== 'halal') { <span class="subtle line-2" data-test="type-label">{{ c.type_label }}</span> }
              @else if (!c.body) { <span class="subtle line-2">Not in our list</span> }
            </td>
          </ng-container>
          <ng-container matColumnDef="supplier">
            <th mat-header-cell *matHeaderCellDef scope="col">Supplier</th>
            <td mat-cell *matCellDef="let c" data-label="Supplier">{{ c.supplier.name }}</td>
          </ng-container>
          <ng-container matColumnDef="number">
            <th mat-header-cell *matHeaderCellDef scope="col">Number</th>
            <td mat-cell *matCellDef="let c" data-label="Number">@if (c.certificate_number) { <span class="mono">{{ c.certificate_number }}</span> } @else { <span class="subtle">Not given</span> }</td>
          </ng-container>
          <ng-container matColumnDef="added">
            <th mat-header-cell *matHeaderCellDef scope="col">Added</th>
            <td mat-cell *matCellDef="let c" data-label="Added" data-test="added"><span class="date">{{ date(c.created_at) }}</span></td>
          </ng-container>
          <ng-container matColumnDef="issued">
            <th mat-header-cell *matHeaderCellDef scope="col">Issued</th>
            <td mat-cell *matCellDef="let c" data-label="Issued">@if (c.issued_on) { <span class="date">{{ date(c.issued_on) }}</span> } @else { <span class="subtle">Not given</span> }</td>
          </ng-container>
          <ng-container matColumnDef="expires">
            <th mat-header-cell *matHeaderCellDef scope="col">Expires</th>
            <td mat-cell *matCellDef="let c" data-label="Expires">
              <span class="date">{{ date(c.expires_on) }}</span>
              @let note = expiry(c.expires_on);
              @if (note.text) { <span [class]="'note note--' + note.tone">{{ note.text }}</span> }
            </td>
          </ng-container>
          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef scope="col">Status</th>
            <td mat-cell *matCellDef="let c" data-label="Status"><hs-certificate-status-badge [status]="c.status" /></td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="columns"></tr>
          <tr mat-row *matRowDef="let row; columns: columns"></tr>
        </table>
        <mat-paginator [length]="s.page.meta.total" [pageSize]="25" [pageIndex]="query().page - 1" [hidePageSize]="true" (page)="onPage($event)" aria-label="Choose page" />
      </mat-card>
    }
  `,
  styles: `
    :host { display: grid; gap: var(--space-4); }
    .filters { display: grid; gap: var(--space-3); }
    /* Touch targets ≥ 44 px (Material chips default to 32 px). */
    .filters mat-chip-option { --mat-chip-container-height: var(--touch-target); }
    .type-filter { width: 100%; max-width: var(--container-form); }
    .btn { min-height: var(--touch-target); }
    .reminders-pill { display: inline-flex; align-items: center; gap: var(--space-2); min-height: var(--touch-target); padding: 0 var(--space-4);
      border: 1px solid var(--color-border-strong); border-radius: var(--radius-md); background: var(--color-surface);
      font-weight: var(--weight-semibold); color: var(--color-link); text-decoration: none; white-space: nowrap; }
    .reminders-pill:hover { border-color: var(--color-primary); }
    .reminders-pill__dot { width: 10px; height: 10px; border-radius: 50%; background: var(--color-success-fg); }
    .reminders-pill--off { color: var(--color-text-muted); }
    .reminders-pill--off .reminders-pill__dot { background: var(--color-text-subtle); }
    .table-card { overflow: hidden; }
    .row-link { display: inline-flex; align-items: center; min-height: var(--touch-target); font-weight: var(--weight-semibold); }
    .date, .mono { white-space: nowrap; }
    .line-2 { display: block; font-size: var(--text-xs); }
    @media (min-width: 768px) { .note { display: block; white-space: nowrap; } }
    .note { font-size: var(--text-xs); font-weight: var(--weight-semibold); }
    /* A tablet has no room for every date: the issue date is on the certificate itself. */
    @media (min-width: 768px) and (max-width: 1199px) {
      .mat-column-issued, .mat-column-number { display: none; } /* two lines per row; both are on the certificate's page */
      .mat-mdc-cell, .mat-mdc-header-cell { padding-inline: var(--space-2); }
    }
    @media (max-width: 767px) { .hs-cell--primary { order: -1; } }
    .note--danger { color: var(--color-danger-fg); }
    .note--warning { color: var(--color-warning-fg); }
    .load-error { display: grid; gap: var(--space-3); justify-items: start; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CertificatesList implements OnInit {
  private readonly api = inject(CertificatesApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);
  private readonly me = inject(MeApi);
  /** null until known (or if it could not be loaded: then the pill is simply not shown). */
  protected readonly remindersOn = signal<boolean | null>(null);

  protected readonly columns = ['added', 'body', 'supplier', 'number', 'issued', 'expires', 'status'] // 25 Dec 2026 (Bilal): dates on every row;
  protected readonly filters: readonly { value: Filter; label: string }[] = [
    { value: 'all', label: 'All' }, { value: 'approved', label: 'Approved' }, { value: 'pending', label: 'Pending' },
    { value: 'rejected', label: 'Rejected' }, { value: 'expiring', label: 'Expired or expiring within 60 days' },
    { value: 'archived', label: 'Archived' },
  ];
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly types = CERTIFICATE_TYPES;
  protected readonly query = signal<Query>({ search: '', status: null, type: null, expiring: false, archived: false, page: 1 });
  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly liveRefresh = onLiveChange(() => void this.load(true));
  protected readonly name = bodyName;
  protected readonly date = ukDate;
  protected readonly expiry = (iso: string) => expiryNote(iso);
  private latestRequest = 0;
  /** The filters last loaded, so the list's own URL updates do not load twice. */
  private applied = '';

  constructor() {
    this.search.valueChanges.pipe(debounceTime(300), map((v) => collapseSpaces(v)), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((search) => this.go({ ...this.query(), search, page: 1 }));
    // 22 Dec 2026: follows the URL, so the sidebar's "Waiting for review" / "Expiring soon" / "Archived" work from this page too.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const next = fromParams(params);
      if (JSON.stringify(next) === this.applied) return; // our own URL update (go) or nothing new
      this.applied = JSON.stringify(next);
      this.query.set(next);
      this.search.setValue(next.search, { emitEvent: false });
      void this.load();
    });
  }

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    if (params.get('add') === '1') { // 27 Dec 2026: "Add" on the dashboard opens the form at once
      void this.router.navigate([], { relativeTo: this.route, queryParams: { add: null }, queryParamsHandling: 'merge', replaceUrl: true });
      void this.add();
    }
    firstValueFrom(this.me.company()).then((c) => this.remindersOn.set(c.reminders?.certificates ?? null), () => undefined);
  }

  protected activeFilter(): Filter {
    const q = this.query();
    return q.archived ? 'archived' : q.expiring ? 'expiring' : (q.status ?? 'all');
  }

  protected isUnfiltered(): boolean {
    const q = this.query();
    return !q.search && !q.status && !q.type && !q.expiring && !q.archived;
  }

  protected setFilter(filter: Filter): void {
    this.go({ ...this.query(), status: STATUSES.includes(filter as CertificateStatus) ? (filter as CertificateStatus) : null, expiring: filter === 'expiring', archived: filter === 'archived', page: 1 });
  }

  protected setType(type: CertificateType | null): void {
    this.go({ ...this.query(), type, page: 1 });
  }

  /** silent: a live refresh (5 Nov 2026) keeps the list on screen instead of showing the skeleton. */
  async load(silent = false): Promise<void> {
    const request = ++this.latestRequest;
    if (!silent || this.state().kind !== 'ready') {
      this.state.set({ kind: 'loading' });
    }
    try {
      const q = this.query();
      const result = await firstValueFrom(this.api.list({ search: q.search, status: q.status, type: q.type, supplierId: null, expiring: q.expiring, archived: q.archived, page: q.page }));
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
    const data: CertificateDialogData = { certificate: null };
    const saved = await firstValueFrom(this.dialog.open<CertificateDialog, CertificateDialogData, CertificateDetail>(CertificateDialog, {
      data, autoFocus: 'first-tabbable', width: '640px', maxWidth: 'calc(100vw - 32px)',
    }).afterClosed());
    if (saved) {
      await this.router.navigate(['/certificates', saved.id]);
    }
  }

  private go(query: Query): void {
    this.query.set(query);
    this.applied = JSON.stringify(query);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { search: query.search || null, status: query.status, type: query.type, expiring: query.expiring ? 1 : null, archived: query.archived ? 1 : null, page: query.page > 1 ? query.page : null },
      replaceUrl: true,
    });
    void this.load();
  }
}
