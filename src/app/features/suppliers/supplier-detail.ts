import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatSnackBar } from '@angular/material/snack-bar';
import { IngredientsApi } from '../../core/api/ingredients-api';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { LinkTarget, NamedRef, SUPPLIER_TYPES, SupplierDetail } from '../../core/models/catalogue';
import { CertificateDetail, bodyName } from '../../core/models/certificates';
import { errorMessage, isNotFound } from '../../shared/forms/error-message';
import { ukDate, ukDateTime } from '../../shared/format/uk-date';
import { CertificateStatusBadge } from '../../shared/ui/certificate-status-badge';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/ui/confirm-dialog';
import { LinkPicker } from '../../shared/ui/link-picker';
import { UploadRequestsApi } from '../../core/api/upload-requests-api';
import { CLOSED_REASON_TEXT, UploadRequestItem, missingIngredients } from '../../core/models/upload-requests';
import { CertificateDialog, CertificateDialogData } from '../certificates/certificate-dialog';
import { SupplierQuestionnaire } from '../../core/models/questionnaires';
import { SupplierQuestionsCard } from './supplier-questions-card';
import { RequestIngredients } from './request-ingredients';
import { UPLOAD_REQUEST_DIALOG_SIZE, UploadRequestDialog, UploadRequestDialogData } from './upload-request-dialog';
import { SupplierScorecard } from '../../core/models/scorecard';
import { FOLLOW_UP_DIALOG_SIZE, FollowUpDialog, FollowUpDialogData } from './follow-up-dialog';
import { SupplierScorecardCard } from './supplier-scorecard-card';
import { SUPPLIER_DIALOG_SIZE, SupplierDialog, SupplierDialogData } from './supplier-dialog';

import { NextStep } from '../../shared/ui/next-step';
import { Skeleton } from '../../shared/ui/skeleton';
import { onLiveChange } from '../../core/live/live-changes';
type State = { kind: 'loading' } | { kind: 'notFound' } | { kind: 'error' } | { kind: 'ready'; supplier: SupplierDetail };

@Component({
  selector: 'hs-supplier-detail',
  imports: [NgTemplateOutlet, NextStep, Skeleton, RouterLink, MatButtonModule, MatCardModule, MatIconModule, LinkPicker, CertificateStatusBadge, RequestIngredients, SupplierQuestionsCard, SupplierScorecardCard],
  template: `
    <a routerLink="/suppliers" class="back">← All suppliers</a>
    @let s = state();
    @if (s.kind === 'loading') {
      <hs-skeleton kind="detail" label="Loading supplier" />
    } @else if (s.kind === 'notFound') {
      <mat-card appearance="outlined" class="hs-card"><mat-card-content class="load-error">
        <h1 class="card-title">Supplier not found</h1>
        <p class="muted">It may have been deleted.</p>
        <a mat-stroked-button routerLink="/suppliers" class="btn">Back to suppliers</a>
      </mat-card-content></mat-card>
    } @else if (s.kind === 'error') {
      <mat-card appearance="outlined" class="hs-card"><mat-card-content class="load-error">
        <p role="alert">We couldn't load this supplier.</p>
        <button mat-stroked-button type="button" class="btn" (click)="load()" data-test="retry">Try again</button>
      </mat-card-content></mat-card>
    } @else {
      @let supplier = s.supplier;
      <header class="page-top">
        <div>
          <h1 class="page-top__title">{{ supplier.name }}</h1>
          <!-- 25 Dec 2026 (Bilal): the email beside the place -->
          <p class="muted where"><span>{{ place(supplier) || 'Country not set' }}</span>
            @if (supplier.contact_email) {
              <a [href]="mailto(supplier.contact_email)" class="tap" data-test="mailto">{{ supplier.contact_email }}</a>
            } @else {
              <span>No contact email yet</span>
            }
          </p>
        </div>
        <div class="actions">
          <button mat-stroked-button type="button" class="btn" (click)="editSupplier(supplier)" [disabled]="busy()">Edit</button>
          <button mat-stroked-button type="button" class="btn" (click)="deleteSupplier()" [disabled]="busy()">Delete</button>
        </div>
      </header>

      <!-- 27 Dec 2026 (Bilal): what to do next with this supplier, before everything else. -->
      @if (nextStep(); as next) {
        <hs-next-step [text]="next.text" [heading]="next.wait ? 'Waiting for the supplier' : 'Next step'" [tone]="next.wait ? 'wait' : 'todo'">
          @if (next.certificateId) { <a mat-flat-button class="btn" [routerLink]="['/certificates', next.certificateId]" data-test="next-review">Review certificate</a> }
          @if (next.request) { <button mat-flat-button type="button" class="btn" (click)="requestCertificates()" [disabled]="busy()" data-test="next-request"><mat-icon svgIcon="mail" /> Request halal certificate</button> }
        </hs-next-step>
      }

      <ng-template #ingredientsCard>
        <mat-card appearance="outlined" class="hs-card">
          <mat-card-header><mat-card-title><h2 class="card-title">Ingredients it supplies</h2></mat-card-title></mat-card-header>
          <mat-card-content>
            <hs-link-picker label="Add ingredient (search or type a new one)" testId="add-ingredient" [search]="searchIngredients"
                            [excludeIds]="ingredientIds(supplier)" [busy]="busy()" (picked)="linkIngredient($event)" />
            @if (supplier.ingredients.length === 0) {
              <p class="muted">No ingredients linked yet.</p>
            } @else {
              <ul class="rows">
                @for (ingredient of supplier.ingredients; track ingredient.id) {
                  <li class="row">
                    <span>{{ ingredient.name }}</span>
                    <button mat-button type="button" class="btn" (click)="unlinkIngredient(ingredient)" [disabled]="busy()"
                            [attr.aria-label]="'Remove ' + ingredient.name + ' from ' + supplier.name">Remove</button>
                  </li>
                }
              </ul>
            }
          </mat-card-content>
        </mat-card>
      </ng-template>
      <ng-template #detailsCard>
        @let facts = details(supplier);
        @if (facts.length) {
          <mat-card appearance="outlined" class="hs-card" data-test="supplier-details">
          <mat-card-header><mat-card-title><h2 class="card-title">Supplier details</h2></mat-card-title></mat-card-header>
          <mat-card-content>
            <dl class="facts">
              @for (fact of facts; track fact.label) {
                <div><dt>{{ fact.label }}</dt><dd>@if (fact.href) { <a [href]="fact.href" [attr.target]="fact.external ? '_blank' : null" rel="noopener noreferrer" class="tap">{{ fact.value }}</a> } @else { {{ fact.value }} }</dd></div>
              }
            </dl>
          </mat-card-content></mat-card>
        }
      </ng-template>

      <!-- 27 Dec 2026 (Bilal): two columns of cards from 1200px, each filled from the top, so no card leaves a gap beside it.
           What the supplier sent goes under the scorecard; without it the ingredients take that place. -->
      <div class="cards">
        <div class="cards__column">
          @if (scorecard(); as card) { <hs-supplier-scorecard-card [scorecard]="card" [busy]="busy()" (followUp)="followUp(card)" /> }
          @if (questionnaires().length) {
            <hs-supplier-questions-card [questionnaires]="questionnaires()" [supplierName]="supplier.name" [busy]="busy()" (followUp)="followUpAll()" (editNote)="editNote($event)" />
          } @else {
            <ng-container [ngTemplateOutlet]="ingredientsCard" />
            <ng-container [ngTemplateOutlet]="detailsCard" />
          }
        </div>
        <div class="cards__column">
          @if (questionnaires().length) { <ng-container [ngTemplateOutlet]="ingredientsCard" /> }
      <mat-card appearance="outlined" class="hs-card cards__certificates" data-test="supplier-certificates">
        <mat-card-header><mat-card-title><h2 class="card-title">Certificates History</h2></mat-card-title></mat-card-header>
        <mat-card-content>
          <!-- 27 Dec 2026: both ways in the open (they were inside one "Add certificate" menu): ask by email, or upload the PDF. -->
          <div class="actions">
            <button mat-stroked-button type="button" class="btn" (click)="requestCertificates()" [disabled]="busy() || supplier.ingredients.length === 0" data-test="request-certificates"><mat-icon svgIcon="mail" /> Request from supplier</button>
            <button mat-stroked-button type="button" class="btn" (click)="addCertificate()" [disabled]="busy()" data-test="add-manually"><mat-icon svgIcon="upload" /> Upload PDF</button>
          </div>
          @if (supplier.ingredients.length === 0) { <p class="muted" data-test="request-hint">To ask by email, first add an ingredient this supplier sells you.</p> }
          <div class="history"><div>
          @if (requests().length) { <h3 class="sub-title">Certificates</h3> }
          @if (supplier.certificates?.length) {
            <ul class="rows">
              @for (certificate of supplier.certificates; track certificate.id) {
                <li class="row">
                  <div class="cert-main">
                    <a [routerLink]="['/certificates', certificate.id]" class="tap">{{ name(certificate) }}</a>
                    <span class="muted dates">@if (certificate.type && certificate.type !== 'halal') { {{ certificate.type_label }} · }@if (certificate.created_at) { Added {{ date(certificate.created_at) }} · }Expires {{ date(certificate.expires_on) }}</span>
                  </div>
                  <span class="cert-meta">
                    <hs-certificate-status-badge [status]="certificate.status" />
                  </span>
                </li>
              }
            </ul>
          } @else {
            <p class="muted">No certificates yet.</p>
          }
          </div>

          @if (requests().length) {
            <div>
            <!-- 27 Dec 2026 (Bilal): only the newest request; Expand shows the earlier ones. -->
            <div class="requests-head">
              <h3 class="sub-title">Requests sent</h3>
              @if (requests().length > 1) {
                <button mat-stroked-button type="button" class="btn expand" [class.expand--open]="expanded()" (click)="expanded.set(!expanded())" [attr.aria-expanded]="expanded()" aria-controls="requests-sent" data-test="expand-requests">
                  <mat-icon svgIcon="chevron-down" /> {{ expanded() ? 'Collapse' : 'Expand (' + (requests().length - 1) + ' earlier)' }}
                </button>
              }
            </div>
            <ul class="rows" id="requests-sent" data-test="upload-requests">
              @for (item of shownRequests(); track item.id) {
                <li class="row link-row">
                  <div class="link-row__main">
                    <span class="link-state link-state--{{ item.status }}">{{ item.status === 'open' ? 'Link active: waiting for the supplier' : item.status === 'expired' ? 'Link expired' : 'Link closed' }}</span>
                    <hs-request-ingredients [ingredients]="item.ingredients" [closedReason]="item.closed_reason" [sent]="item.uploads_count > 0" [type]="item.type" [otherTypes]="item.other_types" />
                    <span class="email-line email-line--{{ item.email.status }}" [attr.data-test]="'email-' + item.id">
                      <mat-icon [svgIcon]="item.email.status === 'failed' ? 'alert' : item.email.status === 'sent' ? 'check' : 'mail'" />
                      {{ emailText(item) }}
                    </span>
                    <span class="muted">{{ item.created_at ? 'Requested ' + date(item.created_at) : '' }}{{ item.requested_by ? ' by ' + item.requested_by.name : '' }}{{ item.created_at || item.requested_by ? ' · ' : '' }}link expires {{ date(item.expires_at) }} · {{ item.uploads_count }} of {{ item.max_uploads }} uploaded</span>
                    @if (item.closed_reason) { <span class="muted">{{ reasonText[item.closed_reason] }}</span> }
                  </div>
                  @if (canAskAgain(item)) {
                    <div class="link-actions"><button mat-stroked-button type="button" class="btn" (click)="askForMissing(item)" data-test="ask-missing">Ask for the missing</button></div>
                  }
                  @if (item.status === 'open') {
                    <div class="link-actions">
                      @if (item.can_copy_link) {
                        <button mat-stroked-button type="button" class="btn" (click)="copyLink(item)" [disabled]="busy()" [attr.data-test]="'copy-' + item.id">Copy link</button>
                      }
                      <button mat-button type="button" class="btn" (click)="cancelLink(item)" [disabled]="busy()">Cancel link</button>
                    </div>
                  }
                </li>
              }
            </ul>
            </div>
          }
          </div>
        </mat-card-content>
      </mat-card>
          @if (questionnaires().length) { <ng-container [ngTemplateOutlet]="detailsCard" /> }
        </div>
      </div>
    }
  `,
  styles: `
    :host { display: grid; gap: var(--space-4); }
    .back { display: inline-flex; align-items: center; min-height: var(--touch-target); }
    /* A link in a line of text: no extra space above it, but still a full-size tap area on a phone. */
    .tap { position: relative; }
    .tap::after { content: ''; position: absolute; inset-inline: 0; top: 50%; height: var(--touch-target); transform: translateY(-50%); }
    .where { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-4); margin: var(--space-1) 0 0; overflow-wrap: anywhere; }
    .cert-main { display: grid; gap: var(--space-half); min-width: 0; padding-block: var(--space-2); }
    .dates { font-size: var(--text-sm); }
    .page-top { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--space-3); }
    .page-top__title { font-size: var(--text-2xl); letter-spacing: -0.02em; }
    .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .btn { min-height: var(--touch-target); }
    .btn + .muted { margin-top: var(--space-2); }
    .card-title { font-size: var(--text-lg); }
    .facts { display: grid; gap: var(--space-3) var(--space-4); margin: 0; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); }
    .facts dt { font-size: var(--text-sm); color: var(--color-text-muted); }
    .facts dd { margin: 0; overflow-wrap: anywhere; white-space: pre-line; }
    .cards { display: grid; gap: var(--space-4); align-items: start; }
    .cards__column { display: grid; gap: var(--space-4); min-width: 0; }
    @media (min-width: 1200px) { .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .history { display: grid; gap: var(--space-4); }
    .requests-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-3); }
    .requests-head .sub-title { margin: 0; }
    .requests-head + .rows { margin-top: var(--space-2); }
    .expand mat-icon { transition: transform 0.2s; }
    .expand--open mat-icon { transform: rotate(180deg); }
    @media (prefers-reduced-motion: reduce) { .expand mat-icon { transition: none; } }
    .history > div { min-width: 0; }
    .rows { list-style: none; margin: var(--space-4) 0 0; padding: 0; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); border-top: 1px solid var(--color-border); padding-block: var(--space-1); }
    .cert-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--space-2); }
    .link-row { align-items: flex-start; flex-wrap: wrap; padding-block: var(--space-3); }
    .link-row__main { display: grid; gap: var(--space-1); min-width: 0; }
    .link-state { font-size: var(--text-xs); font-weight: var(--weight-semibold); }
    .link-state--open { color: var(--color-success-fg); }
    .link-state--expired { color: var(--color-warning-fg); }
    .link-state--closed { color: var(--color-text-muted); }
    .link-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
    .sub-title { font-size: var(--text-base); margin: var(--space-4) 0 0; }
    .email-line { display: inline-flex; align-items: center; gap: var(--space-1); overflow-wrap: anywhere; }
    .email-line mat-icon { width: 16px; height: 16px; flex: none; }
    .email-line--sent mat-icon { color: var(--color-success-fg); }
    .email-line--failed { color: var(--color-danger-fg); }
    .email-line--not_sent { color: var(--color-text-muted); }
    .load-error { display: grid; gap: var(--space-3); justify-items: start; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplierDetailPage implements OnInit {
  readonly id = input.required<string>();

  private readonly suppliers = inject(SuppliersApi);
  private readonly ingredients = inject(IngredientsApi);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);

  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly liveRefresh = onLiveChange(() => {
    void this.load(true);
    void this.loadRequests();
  });
  protected readonly busy = signal(false);
  protected readonly name = bodyName;
  protected readonly date = ukDate;
  private readonly uploads = inject(UploadRequestsApi);
  private readonly clipboard = inject(Clipboard);
  protected readonly requests = signal<readonly UploadRequestItem[]>([]);
  protected readonly expanded = signal(false);
  protected readonly shownRequests = computed(() => (this.expanded() ? this.requests() : this.requests().slice(0, 1)));
  /** 25 Dec 2026: halal questions sent with upload links, newest first. */
  protected readonly questionnaires = signal<readonly SupplierQuestionnaire[]>([]);
  protected readonly scorecard = signal<SupplierScorecard | null>(null);
  protected readonly reasonText = CLOSED_REASON_TEXT;
  protected readonly searchIngredients = (text: string): Observable<readonly NamedRef[]> => this.ingredients.search(text);

  /** 27 Dec 2026 (Bilal): the first thing to do with this supplier; null when nothing is needed. */
  protected readonly nextStep = computed<{ text: string; certificateId?: number; request?: boolean; wait?: boolean } | null>(() => {
    const s = this.state();
    if (s.kind !== 'ready') return null;
    const { name, ingredients, certificates } = s.supplier;
    const waiting = certificates?.find((c) => c.status === 'pending' && !c.archived_at);
    if (waiting) return { text: `A certificate from ${name} is waiting for your review. Check it, then approve it.`, certificateId: waiting.id };
    if (ingredients.length === 0) return { text: `Add the ingredients ${name} sells you. Then ask for the halal certificate.` };
    const link = this.requests().find((r) => r.status === 'open');
    if (link) return { text: `${name} has your upload link until ${ukDate(link.expires_at)}. You get an email and a bell message when something arrives.`, wait: true };
    const counts = this.scorecard()?.certificates;
    // 27 Dec 2026 (Bilal): another certificate type was approved, so say why the halal one is still asked for.
    const other = certificates?.find((c) => c.status === 'approved' && !c.archived_at && c.type && c.type !== 'halal');
    if (other && counts && counts.missing > 0 && counts.valid + counts.expiring + counts.expired === 0) {
      return { text: `You approved the ${other.type_label} certificate, but it does not prove halal. ${name} still needs to send a halal certificate.`, request: true };
    }
    if (counts && counts.missing > 0) return { text: `Ask ${name} for the halal certificate. They get an email with a link to upload it; no account needed.`, request: true };
    if (counts && counts.expired + counts.expiring > 0) return { text: `A certificate from ${name} ${counts.expired > 0 ? 'has expired' : 'expires soon'}. Ask for the new one.`, request: true };
    return null;
  });

  private get supplierId(): number {
    return Number(this.id());
  }

  /** The page waits for it, so the cards never change place after they appear. */
  private firstRequests: Promise<void> = Promise.resolve();

  ngOnInit(): void {
    this.firstRequests = this.loadRequests();
    void this.load();
  }

  /** silent: a live refresh (5 Nov 2026) keeps the page on screen if the server cannot be reached. */
  async load(silent = false): Promise<void> {
    if (this.state().kind !== 'ready') {
      this.state.set({ kind: 'loading' });
    }
    try {
      const supplier = await firstValueFrom(this.suppliers.get(this.supplierId));
      await this.firstRequests;
      this.state.set({ kind: 'ready', supplier });
      void this.loadScorecard();
    } catch (error) {
      if (!silent || isNotFound(error)) {
        this.state.set({ kind: isNotFound(error) ? 'notFound' : 'error' });
      }
    }
  }

  /** Encoded, so a crafted address ("a?bcc=…") cannot add hidden recipients in the mail client. */
  protected mailto(email: string): string {
    return 'mailto:' + encodeURIComponent(email);
  }

  protected place(supplier: SupplierDetail): string {
    return [supplier.city, supplier.country?.name].filter(Boolean).join(', ');
  }

  /** 22 Dec 2026: only the details that are filled in. */
  protected details(s: SupplierDetail): readonly { label: string; value: string; href?: string; external?: boolean }[] {
    const rows: { label: string; value: string | null | undefined; href?: string; external?: boolean }[] = [
      { label: 'Supplier type', value: s.supplier_type ? SUPPLIER_TYPES[s.supplier_type] : null },
      { label: 'Your supplier code', value: s.supplier_code },
      { label: 'Registration number', value: s.registration_number },
      { label: 'Website', value: s.website?.replace(/^https?:\/\//, '').replace(/\/$/, ''), href: s.website ?? undefined, external: true },
      { label: 'Contact person', value: [s.contact_name, s.contact_role].filter(Boolean).join(', ') },
      { label: 'Phone', value: s.contact_phone, href: s.contact_phone ? 'tel:' + s.contact_phone.replace(/[^0-9+]/g, '') : undefined },
      { label: 'Address', value: [s.address, s.city, s.postcode].filter(Boolean).join(', ') },
      { label: 'Notes', value: s.notes },
    ];
    return rows.filter((row): row is typeof row & { value: string } => !!row.value);
  }

  protected ingredientIds(supplier: SupplierDetail): readonly number[] {
    return supplier.ingredients.map((i) => i.id);
  }

  protected async linkIngredient(target: LinkTarget): Promise<void> {
    await this.run(async () => {
      const supplier = await firstValueFrom(this.suppliers.linkIngredient(this.supplierId, target));
      this.state.set({ kind: 'ready', supplier });
      void this.loadScorecard();
      const name = 'name' in target ? target.name : supplier.ingredients.find((i) => i.id === target.id)?.name;
      this.notify(`${name ?? 'Ingredient'} added.`);
    }, 'The ingredient could not be added. Please try again.');
  }

  protected async unlinkIngredient(ingredient: NamedRef): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.suppliers.unlinkIngredient(this.supplierId, ingredient.id));
      await this.load();
      this.notify(`${ingredient.name} removed.`);
    }, 'The ingredient could not be removed. Please try again.');
  }

  protected async addCertificate(): Promise<void> {
    const s = this.state();
    if (s.kind !== 'ready') {
      return;
    }
    const data: CertificateDialogData = { certificate: null, supplier: { id: s.supplier.id, name: s.supplier.name } };
    const saved = await firstValueFrom(this.dialog.open<CertificateDialog, CertificateDialogData, CertificateDetail>(CertificateDialog, {
      data, autoFocus: 'first-tabbable', width: '640px', maxWidth: 'calc(100vw - 32px)',
    }).afterClosed());
    if (saved) {
      await this.load();
      this.notify('Certificate saved.');
    }
  }

  /** 26 Dec 2026: after the page itself, so a slow scorecard never holds it back. */
  private async loadScorecard(): Promise<void> {
    try {
      this.scorecard.set(await firstValueFrom(this.suppliers.scorecard(this.supplierId)));
    } catch {
      // Keep what is on screen; the rest of the page works without it.
    }
  }

  /** 27 Dec 2026 (Bilal): the points to check and a comment field in one window; saving marks them as followed up. */
  protected async followUp(card: SupplierScorecard): Promise<void> {
    if (card.checks_until === null) return;
    await this.openFollowUp({ sets: this.questionnaires().filter((q) => card.check_request_ids.includes(q.id)), mark: { requestIds: card.check_request_ids, until: card.checks_until } }, 'Marked as followed up.');
  }

  /** From the "Received from Supplier" card: the same window. */
  protected async followUpAll(): Promise<void> {
    const sets = this.questionnaires().filter((q) => q.answered_at !== null && !q.followed_up && q.questions.some((x) => x.check));
    const until = sets.map((q) => q.answered_at ?? '').sort().at(-1);
    if (until) await this.openFollowUp({ sets, mark: { requestIds: sets.map((q) => q.id), until } }, 'Marked as followed up.');
  }

  protected async editNote(set: SupplierQuestionnaire): Promise<void> {
    await this.openFollowUp({ sets: [set], mark: null }, 'Comment saved.');
  }

  private async openFollowUp(what: Pick<FollowUpDialogData, 'sets' | 'mark'>, done: string): Promise<void> {
    const s = this.state();
    if (s.kind !== 'ready') return;
    const data: FollowUpDialogData = { supplier: { id: s.supplier.id, name: s.supplier.name }, ...what };
    const saved = await firstValueFrom(this.dialog.open<FollowUpDialog, FollowUpDialogData, boolean>(FollowUpDialog, { data, ...FOLLOW_UP_DIALOG_SIZE }).afterClosed());
    if (saved) {
      this.notify(done);
      void this.loadScorecard();
      await this.loadRequests();
    }
  }

  private async loadRequests(): Promise<void> {
    await Promise.all([this.loadSent(), this.loadAnswers()]);
  }

  private async loadSent(): Promise<void> {
    try {
      this.requests.set(await firstValueFrom(this.uploads.list(this.supplierId)));
    } catch {
      this.requests.set([]);
    }
  }

  private async loadAnswers(): Promise<void> {
    try {
      this.questionnaires.set(await firstValueFrom(this.uploads.questionnaires(this.supplierId)));
    } catch {
      // Keep the answers already on screen (a live refresh without a connection).
    }
  }

  protected askForMissing(item: UploadRequestItem): Promise<void> {
    return this.requestCertificates(missingIngredients(item.ingredients, item.uploads_count > 0, item.closed_reason).map((i) => i.id));
  }

  /** ingredientIds: the ones ticked at first; all when left out. */
  protected async requestCertificates(ingredientIds?: readonly number[]): Promise<void> {
    const s = this.state();
    if (s.kind !== 'ready') {
      return;
    }
    const data: UploadRequestDialogData = { supplier: s.supplier, hasOpenLink: this.requests().some((r) => r.status === 'open'), ingredientIds };
    await firstValueFrom(this.dialog.open(UploadRequestDialog, { data, ...UPLOAD_REQUEST_DIALOG_SIZE }).afterClosed());
    void this.loadScorecard();
    await this.loadRequests();
  }

  protected async cancelLink(item: UploadRequestItem): Promise<void> {
    const data: ConfirmDialogData = { title: 'Cancel this upload link?', message: 'The supplier will no longer be able to upload with it.', confirmLabel: 'Cancel link' };
    const confirmed = await firstValueFrom(this.dialog.open(ConfirmDialog, { data, width: '440px', maxWidth: 'calc(100vw - 32px)' }).afterClosed());
    if (confirmed !== true) {
      return;
    }
    await this.run(async () => {
      await firstValueFrom(this.uploads.cancel(item.id));
      void this.loadScorecard();
      await this.loadRequests();
      this.notify('Upload link cancelled.');
    }, 'The link could not be cancelled. Please try again.');
  }

  /** 5 Nov 2026: the open link again, to send by WhatsApp, Teams or another way. */
  protected async copyLink(item: UploadRequestItem): Promise<void> {
    await this.run(async () => {
      const link = await firstValueFrom(this.uploads.link(item.id));
      this.notify(this.clipboard.copy(link) ? 'Link copied. Share it only with the supplier.' : 'The link could not be copied.');
    }, 'The link could not be copied. Please try again.');
  }

  /** Where and when the request email went, or why it did not (4 Nov 2026: requests need a trace). */
  protected emailText(item: UploadRequestItem): string {
    const { status, to, at } = item.email;
    const when = at ? ukDateTime(at) : '';
    switch (status) {
      case 'sent':
        return `Emailed to ${to ?? 'the supplier'} · ${when}`;
      case 'failed':
        return `Email to ${to ?? 'the supplier'} failed · ${when}` + (item.status === 'open' ? '. Send a new request to try again.' : '');
      default:
        return 'Not emailed: the link was copied to send another way';
    }
  }

  /** Only on the newest request, and only when its link is closed: an open link can still get the rest. */
  protected canAskAgain(item: UploadRequestItem): boolean {
    return item.id === this.requests()[0]?.id && item.status !== 'open' && missingIngredients(item.ingredients, item.uploads_count > 0, item.closed_reason).length > 0;
  }

  protected async editSupplier(supplier: SupplierDetail): Promise<void> {
    const data: SupplierDialogData = { supplier };
    const saved = await firstValueFrom(this.dialog.open<SupplierDialog, SupplierDialogData, SupplierDetail>(SupplierDialog, { data, ...SUPPLIER_DIALOG_SIZE }).afterClosed());
    if (saved) {
      this.state.set({ kind: 'ready', supplier: saved });
      this.notify('Supplier saved.');
    }
  }

  protected async deleteSupplier(): Promise<void> {
    const s = this.state();
    const name = s.kind === 'ready' ? s.supplier.name : 'this supplier';
    const count = s.kind === 'ready' ? s.supplier.ingredients.length : 0;
    const data: ConfirmDialogData = {
      title: `Delete ${name}?`,
      message: `It is removed from ${count} ${count === 1 ? 'ingredient' : 'ingredients'}. Products and ingredients stay.`,
      confirmLabel: 'Delete supplier',
    };
    const confirmed = await firstValueFrom(this.dialog.open(ConfirmDialog, { data, width: '440px', maxWidth: 'calc(100vw - 32px)' }).afterClosed());
    if (confirmed !== true) {
      return;
    }
    await this.run(async () => {
      await firstValueFrom(this.suppliers.remove(this.supplierId));
      await this.router.navigate(['/suppliers']);
      this.notify('Supplier deleted.');
    }, 'The supplier could not be deleted. Please try again.');
  }

  private async run(action: () => Promise<void>, fallback: string): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await action();
    } catch (error) {
      if (isNotFound(error)) {
        // The supplier OR a linked ingredient is gone: reload decides (not found only if the supplier was deleted).
        await this.load();
        if (this.state().kind === 'ready') {
          this.snackBar.open('Someone else changed this just now. The page is up to date again.', 'Close', { duration: 6000 });
        }
      } else {
        this.snackBar.open(errorMessage(error, fallback), 'Close', { duration: 6000 });
      }
    } finally {
      this.busy.set(false);
    }
  }

  private notify(message: string): void {
    this.snackBar.open(message, 'Close', { duration: 4000 });
  }
}
