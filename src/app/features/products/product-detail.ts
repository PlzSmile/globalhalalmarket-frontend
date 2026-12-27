import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Observable, firstValueFrom, map } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ComplianceApi } from '../../core/api/compliance-api';
import { IngredientsApi } from '../../core/api/ingredients-api';
import { ProductsApi } from '../../core/api/products-api';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { UploadRequestsApi } from '../../core/api/upload-requests-api';
import { AuthService } from '../../core/auth/auth.service';
import { LinkTarget, NamedRef, PickerOption, ProductDetail, ProductIngredient, SUPPLIER_TYPES, SupplierDetail, SupplierExtras, SupplierOption } from '../../core/models/catalogue';
import { MarketBreakdown } from '../../core/models/compliance';
import { AuthorityCode } from '../../core/models/markets';
import { saveDownload } from '../../shared/format/save-download';
import { HttpErrorResponse } from '@angular/common/http';
import { errorMessage, isNotFound } from '../../shared/forms/error-message';
import { daysUntil, ukDate } from '../../shared/format/uk-date';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/ui/confirm-dialog';
import { LinkPicker } from '../../shared/ui/link-picker';
import { NameDialog, NameDialogData } from '../../shared/ui/name-dialog';
import { ComplianceBreakdown } from '../compliance/compliance-breakdown';
import { ComplianceHistory } from '../compliance/compliance-history';
import { CertificateDetail } from '../../core/models/certificates';
import { CertificateDialog, CertificateDialogData } from '../certificates/certificate-dialog';
import { SUPPLIER_DIALOG_SIZE, SupplierDialog, SupplierDialogData } from '../suppliers/supplier-dialog';
import { UPLOAD_REQUEST_DIALOG_SIZE, UploadRequestDialog, UploadRequestDialogData } from '../suppliers/upload-request-dialog';
import { ProductDialog, ProductDialogData } from './product-dialog';
import { ShareDialog, ShareDialogData } from './share-dialog';
import { ShipmentDialog, ShipmentDialogData } from './shipment-dialog';

import { NextStep } from '../../shared/ui/next-step';
import { Skeleton } from '../../shared/ui/skeleton';
import { onLiveChange } from '../../core/live/live-changes';
import { marketLabel } from '../../core/models/markets';
type State = { kind: 'loading' } | { kind: 'notFound' } | { kind: 'error' } | { kind: 'ready'; product: ProductDetail };

import { ProductActionsCard } from '../actions/product-actions-card';
/** The small lines under a supplier's name in the dropdown: only what is filled in. */
export function supplierLines(s: SupplierExtras & Pick<SupplierOption, 'country' | 'contact_email'>): readonly string[] {
  return [
    [s.supplier_type ? SUPPLIER_TYPES[s.supplier_type] : null, [s.city, s.country?.name].filter(Boolean).join(', '), s.supplier_code ? `Code ${s.supplier_code}` : null],
    [s.contact_name, s.contact_email, s.contact_phone],
  ].map((parts) => parts.filter(Boolean).join(' · ')).filter((line) => line !== '');
}

@Component({
  selector: 'hs-product-detail',
  imports: [NextStep, Skeleton, RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatMenuModule, LinkPicker, ComplianceBreakdown, ComplianceHistory, ProductActionsCard],
  templateUrl: './product-detail.html',
  styles: `
    :host { display: grid; gap: var(--space-4); }
    .back { display: inline-flex; align-items: center; min-height: var(--touch-target); }
    .exported { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin: var(--space-1) 0 0; font-size: var(--text-sm); color: var(--color-text-muted); }
    /* 16 Dec 2026 (Bilal): a clearly visible tag background (brand-50 was almost the page colour). */
    .exported__market { padding: var(--space-1) var(--space-3); border-radius: var(--radius-pill); background: light-dark(var(--brand-100), var(--color-primary-soft)); border: 1px solid light-dark(color-mix(in srgb, var(--brand-500) 25%, transparent), var(--color-border)); color: var(--color-text); font-weight: var(--weight-semibold); line-height: 1.3; }
    .exported__edit { min-height: var(--touch-target); }
    .page-top { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--space-3); }
    .page-top__title { font-size: var(--text-2xl); letter-spacing: -0.02em; }
    .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .btn { min-height: var(--touch-target); }
    .card-title { font-size: var(--text-xl); }
    /* 3 Nov 2026: ingredients as small cards, two per row on large screens. */
    .ingredients { list-style: none; margin: var(--space-4) 0 0; padding: 0; display: grid; gap: var(--space-3); }
    @media (min-width: 1200px) { .ingredients { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .ingredient { display: grid; gap: var(--space-2); align-content: start; padding: var(--space-3); border-radius: var(--radius-md);
      border: 1px solid color-mix(in srgb, var(--color-border) 70%, transparent); background: color-mix(in srgb, var(--color-surface-muted) 45%, var(--color-surface)); }
    .ingredient:last-child:nth-child(odd) { grid-column: 1 / -1; } /* no empty half beside the last one */
    .history { display: grid; gap: var(--space-3); }
    .section-title { font-size: var(--text-lg); }
    .ingredient__top { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
    .ingredient__name { font-weight: var(--weight-semibold); }
    .ingredient__meta { color: var(--color-text-subtle); font-size: var(--text-sm); margin: 0; }
    .ingredient__cert--expired { color: var(--color-danger-fg); }
    .suppliers { list-style: none; margin: 0; padding: 0; display: grid; }
    .supplier { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 var(--space-2); padding-block: var(--space-1); border-top: 1px solid var(--color-border); }
    .supplier__name { display: inline-flex; align-items: center; min-height: var(--touch-target); min-width: 0; overflow-wrap: anywhere; font-weight: var(--weight-semibold); }
    .ingredient__review { display: inline-flex; align-items: center; min-height: var(--touch-target); margin-inline-start: var(--space-2); font-weight: var(--weight-semibold); }
    .supplier__actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
    .load-error { display: grid; gap: var(--space-3); justify-items: start; }
    .compliance-error { display: grid; gap: var(--space-3); justify-items: start; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductDetailPage implements OnInit {
  readonly id = input.required<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly products = inject(ProductsApi);
  private readonly ingredients = inject(IngredientsApi);
  private readonly suppliers = inject(SuppliersApi);
  private readonly uploads = inject(UploadRequestsApi);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);

  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly liveRefresh = onLiveChange(() => void this.load(true)); // compliance follows (effect below)
  protected readonly busy = signal(false);
  protected readonly auth = inject(AuthService);
  private readonly compliance = inject(ComplianceApi);
  protected readonly numericId = computed(() => Number(this.id()));
  protected readonly breakdown = signal<{ kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; markets: readonly MarketBreakdown[] }>({ kind: 'loading' });
  protected readonly complianceVersion = signal(0);

  constructor() {
    // Every successful load or change of the product recalculated compliance on the server: refresh the card.
    effect(() => {
      if (this.state().kind === 'ready') {
        untracked(() => void this.loadCompliance());
      }
    });
  }

  async loadCompliance(): Promise<void> {
    const refreshing = this.breakdown().kind === 'ready'; // the history loads by itself the first time
    try {
      this.breakdown.set({ kind: 'ready', markets: await firstValueFrom(this.compliance.product(this.numericId())) });
      if (refreshing) {
        this.complianceVersion.update((v) => v + 1);
      }
    } catch {
      this.breakdown.set({ kind: 'error' });
    }
  }
  protected readonly downloading = signal(false);
  protected readonly auditPackMarkets = computed(() => {
    const b = this.breakdown();
    return b.kind === 'ready' ? b.markets : [];
  });

  protected marketLabel(code: AuthorityCode): string {
    return marketLabel(code);
  }

  /** Phase 7b: the audit pack for one market. A plan without it gets the upgrade dialog (shared error handler). */
  async downloadAuditPack(market: AuthorityCode): Promise<void> {
    this.downloading.set(true);
    try {
      saveDownload(await firstValueFrom(this.compliance.auditPack(this.numericId(), market)), `audit-pack-${market}.zip`);
    } catch (error) {
      if (!(error instanceof HttpErrorResponse) || error.status !== 422) {
        this.snackBar.open('The audit pack could not be created. Please try again.', 'Close', { duration: 6000 });
      }
    } finally {
      this.downloading.set(false);
    }
  }

  /** 16 Nov 2026: "Share with a buyer", one read-only link per market (the markets with a compliance result). */
  protected shareWithBuyer(product: ProductDetail): void {
    const data: ShareDialogData = { productId: this.numericId(), productName: product.name, markets: this.auditPackMarkets().map((m) => m.market) };
    this.dialog.open(ShareDialog, { data, autoFocus: false, width: '640px', maxWidth: 'calc(100vw - 32px)' });
  }

  /** 15 Dec 2026: "Check a shipment", still OK in one market on the arrival date (the markets with a compliance result). */
  protected checkShipment(product: ProductDetail): void {
    const data: ShipmentDialogData = { productId: this.numericId(), productName: product.name, markets: this.auditPackMarkets().map((m) => m.market) };
    this.dialog.open(ShipmentDialog, { data, autoFocus: false, width: '560px', maxWidth: 'calc(100vw - 32px)' });
  }

  protected readonly searchIngredients =(text: string): Observable<readonly NamedRef[]> => this.ingredients.search(text);
  protected readonly searchSuppliers = (text: string): Observable<readonly PickerOption[]> =>
    this.suppliers.options(text).pipe(map((list) => list.map((s) => ({ id: s.id, name: s.name, details: supplierLines(s) }))));

  private get productId(): number {
    return Number(this.id());
  }

  ngOnInit(): void {
    void this.load();
  }

  /** silent: a live refresh (5 Nov 2026) keeps the page on screen if the server cannot be reached. */
  async load(silent = false): Promise<void> {
    if (this.state().kind !== 'ready') {
      this.state.set({ kind: 'loading' });
    }
    try {
      this.state.set({ kind: 'ready', product: await firstValueFrom(this.products.get(this.productId)) });
    } catch (error) {
      if (!silent || isNotFound(error)) {
        this.state.set({ kind: isNotFound(error) ? 'notFound' : 'error' });
      }
    }
  }

  /** 27 Dec 2026 (Bilal): the first thing to do for this product, in the order a customer works; null when all is fine. */
  protected readonly nextStep = computed<{ text: string; supplier?: NamedRef; certificateId?: number; waitFor?: NamedRef } | null>(() => {
    const s = this.state();
    if (s.kind !== 'ready') return null;
    const list = s.product.ingredients;
    if (list.length === 0) return { text: 'Add the ingredients of this product. Then choose who supplies each one.' };
    const pending = list.find((i) => i.pending_certificate_id);
    if (pending?.pending_certificate_id) {
      return { text: `A certificate for ${pending.name} is waiting for your review. Check it, then approve it.`, certificateId: pending.pending_certificate_id };
    }
    const alone = list.find((i) => i.suppliers.length === 0);
    if (alone) return { text: `Choose who supplies ${alone.name}: use "Add supplier" below.` };
    const needs = list.filter((i) => !i.certificate || this.certificateExpired(i));
    const bare = needs.find((i) => !i.open_request);
    if (bare) {
      const supplier = bare.suppliers[0];
      return { text: bare.certificate
        ? `The certificate for ${bare.name} has expired. Ask ${supplier.name} for the new one, or upload it yourself.`
        : `Get the halal certificate for ${bare.name}. Ask ${supplier.name} by email, or upload the PDF yourself. `.trim(), supplier };
    }
    const asked = needs[0]?.open_request;
    if (asked) return { text: `${asked.supplier.name} has your upload link until ${ukDate(asked.until)}. You get an email and a bell message when the certificate for ${needs[0].name} arrives.`, waitFor: asked.supplier };
    const b = this.breakdown();
    for (const m of b.kind === 'ready' ? b.markets : []) {
      const i = m.status === 'green' ? undefined : m.ingredients.find((x) => x.next_step && x.status !== 'green');
      if (i?.next_step) {
        // The buttons only when there is one supplier: with more, the reasons below name the one to ask.
        const item = i.next_step.startsWith('Ask the supplier') ? list.find((x) => x.id === i.id && x.suppliers.length === 1) : undefined;
        if (item?.open_request) return { text: `${item.open_request.supplier.name} has your upload link until ${ukDate(item.open_request.until)}. You get an email and a bell message when the new certificate for ${i.name} arrives.`, waitFor: item.open_request.supplier };
        return { text: `${i.name}, ${marketLabel(m.market)}: ${i.next_step}`, supplier: item?.suppliers[0] };
      }
    }
    return null;
  });

  /** One line under each ingredient; the red, amber and green result has its own card. */
  protected certificateText(ingredient: ProductIngredient): string {
    const certificate = ingredient.certificate;
    if (!certificate) {
      return ingredient.pending_certificate_id ? 'A certificate is waiting for your review.' : ingredient.open_request ? `Requested from ${ingredient.open_request.supplier.name}. Waiting for the upload.` : 'No approved certificate yet.';
    }
    return this.certificateExpired(ingredient)
      ? `Certificate expired on ${ukDate(certificate.expires_on)}`
      : `Certified until ${ukDate(certificate.expires_on)}`;
  }

  protected certificateExpired(ingredient: ProductIngredient): boolean {
    return !!ingredient.certificate && daysUntil(ingredient.certificate.expires_on) < 0;
  }

  protected ingredientIds(product: ProductDetail): readonly number[] {
    return product.ingredients.map((i) => i.id);
  }

  protected supplierIds(ingredient: ProductIngredient): readonly number[] {
    return ingredient.suppliers.map((s) => s.id);
  }

  protected async linkIngredient(target: LinkTarget): Promise<void> {
    await this.run(async () => {
      const product = await firstValueFrom(this.products.linkIngredient(this.productId, target));
      this.state.set({ kind: 'ready', product });
      const name = 'name' in target ? target.name : product.ingredients.find((i) => i.id === target.id)?.name;
      this.notify(`${name ?? 'Ingredient'} added.`);
    }, 'The ingredient could not be added. Please try again.');
  }

  protected async unlinkIngredient(ingredient: ProductIngredient): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.products.unlinkIngredient(this.productId, ingredient.id));
      await this.load();
      this.notify(`${ingredient.name} removed from this product.`);
    }, 'The ingredient could not be removed. Please try again.');
  }

  /** 26 Dec 2026 (Bilal): a new supplier gets the full form here too, not only a name; saving it links it to the ingredient. */
  protected async linkSupplier(ingredient: ProductIngredient, target: LinkTarget): Promise<void> {
    let created: SupplierDetail | undefined;
    if ('name' in target) {
      const data: SupplierDialogData = { supplier: null, name: target.name };
      created = await firstValueFrom(this.dialog.open<SupplierDialog, SupplierDialogData, SupplierDetail>(SupplierDialog, { data, ...SUPPLIER_DIALOG_SIZE, restoreFocus: false }).afterClosed()); // focus back in the picker opened its list again
      if (!created) {
        return;
      }
    }
    const link: LinkTarget = created ? { id: created.id } : target;
    await this.run(async () => {
      await firstValueFrom(this.ingredients.linkSupplier(ingredient.id, link));
      await this.load();
      this.notify(`${created?.name ?? 'Supplier'} added to ${ingredient.name}. Next: ask for the certificate.`);
      if (created) {
        const id = created.id;
        setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(`[data-test="request-${ingredient.id}-${id}"]`)?.focus());
      }
    }, 'The supplier could not be added. Please try again.');
  }

  protected async unlinkSupplier(ingredient: ProductIngredient, supplier: NamedRef): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.ingredients.unlinkSupplier(ingredient.id, supplier.id));
      await this.load();
      this.notify(`${supplier.name} removed from ${ingredient.name}.`);
    }, 'The supplier could not be removed. Please try again.');
  }

  /** From the dropdown (then the list shows again with the new details) or from a linked supplier's menu. */
  protected async editSupplier(supplier: NamedRef, picker?: LinkPicker): Promise<void> {
    let data: SupplierDialogData;
    try {
      data = { supplier: await firstValueFrom(this.suppliers.get(supplier.id)) };
    } catch (error) {
      picker?.editReady(false);
      this.snackBar.open(errorMessage(error, 'The supplier could not be opened. Please try again.'), 'Close', { duration: 6000 });
      return;
    }
    picker?.editReady(true);
    const saved = await firstValueFrom(this.dialog.open<SupplierDialog, SupplierDialogData, SupplierDetail>(SupplierDialog, { data, ...SUPPLIER_DIALOG_SIZE }).afterClosed());
    picker?.reopen(saved ? { id: saved.id, name: saved.name, details: supplierLines(saved) } : undefined);
    if (saved) {
      this.notify('Supplier saved.');
      await this.load(true);
    }
  }

  protected async addCertificate(supplier: NamedRef): Promise<void> {
    const data: CertificateDialogData = { certificate: null, supplier: { id: supplier.id, name: supplier.name } };
    const saved = await firstValueFrom(this.dialog.open<CertificateDialog, CertificateDialogData, CertificateDetail>(CertificateDialog, {
      data, autoFocus: 'first-tabbable', width: '640px', maxWidth: 'calc(100vw - 32px)',
    }).afterClosed());
    if (saved) {
      await this.load(true);
      this.notify('Certificate saved.');
    }
  }

  protected async requestCertificate(supplier: NamedRef): Promise<void> {
    await this.run(async () => {
      const [detail, requests] = await Promise.all([firstValueFrom(this.suppliers.get(supplier.id)), firstValueFrom(this.uploads.list(supplier.id))]);
      const data: UploadRequestDialogData = { supplier: detail, hasOpenLink: requests.some((r) => r.status === 'open') };
      this.dialog.open(UploadRequestDialog, { data, ...UPLOAD_REQUEST_DIALOG_SIZE }).afterClosed().subscribe(() => void this.load(true)); // now it waits for the supplier
    }, 'The request could not be opened. Please try again.');
  }

  protected async renameIngredient(ingredient: ProductIngredient): Promise<void> {
    const data: NameDialogData = {
      title: 'Rename ingredient', label: 'Ingredient name', value: ingredient.name, maxLength: 120,
      save: (name) => this.ingredients.rename(ingredient.id, name),
    };
    const renamed = await firstValueFrom(this.dialog.open(NameDialog, { data, width: '440px', maxWidth: 'calc(100vw - 32px)' }).afterClosed());
    if (renamed) {
      await this.load();
      this.notify('Ingredient renamed.');
    }
  }

  protected async deleteIngredient(ingredient: ProductIngredient): Promise<void> {
    const count = ingredient.products_count;
    const confirmed = await this.confirm({
      title: `Delete ${ingredient.name}?`,
      message: `It is used in ${count} ${count === 1 ? 'product' : 'products'}; it will be removed from all of them and from its suppliers.`,
      confirmLabel: 'Delete ingredient',
    });
    if (!confirmed) {
      return;
    }
    await this.run(async () => {
      await firstValueFrom(this.ingredients.remove(ingredient.id));
      await this.load();
      this.notify(`${ingredient.name} deleted.`);
    }, 'The ingredient could not be deleted. Please try again.');
  }

  protected async editProduct(product: ProductDetail): Promise<void> {
    const data: ProductDialogData = { product };
    const saved = await firstValueFrom(this.dialog.open<ProductDialog, ProductDialogData, ProductDetail>(ProductDialog, {
      data, autoFocus: 'first-tabbable', width: '520px', maxWidth: 'calc(100vw - 32px)',
    }).afterClosed());
    if (saved) {
      this.state.set({ kind: 'ready', product: saved });
      this.notify('Product saved.');
    }
  }

  protected async deleteProduct(): Promise<void> {
    const s = this.state();
    const name = s.kind === 'ready' ? s.product.name : 'this product';
    const confirmed = await this.confirm({
      title: `Delete ${name}?`,
      message: 'Its ingredient links are removed. Ingredients and suppliers stay.',
      confirmLabel: 'Delete product',
    });
    if (!confirmed) {
      return;
    }
    await this.run(async () => {
      await firstValueFrom(this.products.remove(this.productId));
      await this.router.navigate(['/products']);
      this.notify('Product deleted.');
    }, 'The product could not be deleted. Please try again.');
  }

  /** One action at a time; 404 means the product (or a linked record) is gone → show "not found". */
  private async run(action: () => Promise<void>, fallback: string): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await action();
    } catch (error) {
      if (isNotFound(error)) {
        // The product OR a linked ingredient/supplier is gone: reload decides (load() shows "not found" only if
        // the product itself was deleted).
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

  private async confirm(data: ConfirmDialogData): Promise<boolean> {
    return (await firstValueFrom(this.dialog.open(ConfirmDialog, { data, width: '440px', maxWidth: 'calc(100vw - 32px)' }).afterClosed())) === true;
  }

  private notify(message: string): void {
    this.snackBar.open(message, 'Close', { duration: 4000 });
  }
}
