import { ActionsApi } from '../../core/api/actions-api';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ProductDetailPage, supplierLines } from './product-detail';
import { ProductsApi } from '../../core/api/products-api';
import { IngredientsApi } from '../../core/api/ingredients-api';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { UploadRequestsApi } from '../../core/api/upload-requests-api';
import { ComplianceApi } from '../../core/api/compliance-api';
import { AuthService } from '../../core/auth/auth.service';
import { ProductDetail } from '../../core/models/catalogue';
import { settle } from '../../../testing/settle';

const PRODUCT: ProductDetail = {
  id: 7, name: 'Chicken sausage', sku: 'CS-500',
  ingredients: [{ id: 3, name: 'Gelatin', products_count: 2, suppliers: [{ id: 5, name: 'Acme Gelatin' }] }],
};
const SUPPLIER = { id: 5, name: 'Acme Gelatin', contact_email: 'q@acme.test', country: null, ingredients: [{ id: 3, name: 'Gelatin' }] };
const NOT_FOUND = new HttpErrorResponse({ status: 404 });

function setup(overrides: { products?: Record<string, unknown>; ingredients?: Record<string, unknown>; confirm?: unknown; auditPack?: unknown } = {}) {
  const products = { get: vi.fn(() => of(PRODUCT)), linkIngredient: vi.fn(() => of(PRODUCT)), unlinkIngredient: vi.fn(() => of(undefined)), remove: vi.fn(() => of(undefined)), ...overrides.products };
  const ingredients = { remove: vi.fn(() => of({ unlinked_products: 2, unlinked_suppliers: 1 })), linkSupplier: vi.fn(() => of({})), unlinkSupplier: vi.fn(() => of(undefined)), rename: vi.fn(() => of({})), search: vi.fn(() => of([])), ...overrides.ingredients };
  const dialog = { open: vi.fn(() => ({ afterClosed: () => of(overrides.confirm ?? true) })) };
  const snackBar = { open: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ProductsApi, useValue: products },
      { provide: IngredientsApi, useValue: ingredients },
      { provide: SuppliersApi, useValue: { options: vi.fn(() => of([])), get: vi.fn(() => of(SUPPLIER)) } },
      { provide: UploadRequestsApi, useValue: { list: vi.fn(() => of([{ status: 'open' }])) } },
      { provide: ComplianceApi, useValue: {
        product: vi.fn(() => of([{ market: 'JAKIM', authority: 'JAKIM', status: 'red', next_expiry_on: null, reasons: ['Gelatin · No supplier linked: add a supplier'], ingredients: [] }])),
        history: vi.fn(() => of({ data: [], meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 } })),
        statusOn: vi.fn(),
        auditPack: overrides.auditPack ?? vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
      } },
      { provide: AuthService, useValue: { canManageTeam: () => true } },
      { provide: ActionsApi, useValue: { forProduct: vi.fn(() => of([])) } },
      { provide: MatDialog, useValue: dialog },
      { provide: MatSnackBar, useValue: snackBar },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ProductDetailPage);
  fixture.componentRef.setInput('id', '7');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const page = fixture.componentInstance as unknown as Record<string, any>;
  return { fixture, page, products, ingredients, dialog, snackBar, navigate, el: fixture.nativeElement as HTMLElement };
}

describe('ProductDetailPage', () => {
  it('shows the product, its ingredients and their suppliers', async () => {
    const { fixture, products, el } = setup();
    await settle(fixture);
    expect(products.get).toHaveBeenCalledWith(7);
    expect(el.querySelector('h1')?.textContent).toContain('Chicken sausage');
    expect(el.textContent).toContain('CS-500');
    expect(el.textContent).toContain('Gelatin');
    expect(el.textContent).toContain('Acme Gelatin');
  });

  it('links an ingredient picked or created in the picker', async () => {
    const { fixture, page, products, snackBar } = setup();
    await settle(fixture);
    await page['linkIngredient']({ name: 'Cocoa butter' });
    expect(products.linkIngredient).toHaveBeenCalledWith(7, { name: 'Cocoa butter' });
    expect(snackBar.open).toHaveBeenCalledWith('Cocoa butter added.', 'Close', { duration: 4000 });
  });

  it('unlinks a supplier from an ingredient and reloads', async () => {
    const { fixture, page, ingredients, products } = setup();
    await settle(fixture);
    await page['unlinkSupplier'](PRODUCT.ingredients[0], PRODUCT.ingredients[0].suppliers[0]);
    expect(ingredients.unlinkSupplier).toHaveBeenCalledWith(3, 5);
    expect(products.get).toHaveBeenCalledTimes(2);
  });

  it('links each supplier to its page and offers the certificate step', async () => {
    const { fixture, page, el, dialog } = setup();
    await settle(fixture);
    expect(el.querySelector('[data-test="supplier-3-5"] a')?.getAttribute('href')).toBe('/suppliers/5');
    expect(el.querySelector('[data-test="request-3-5"]')?.textContent).toContain('Request from supplier');
    expect(el.querySelector('[data-test="upload-3-5"]')?.textContent).toContain('Upload PDF');

    await page['addCertificate']({ id: 5, name: 'Acme Gelatin' });
    expect((dialog.open.mock.calls[0] as unknown[])[1]).toMatchObject({ data: { certificate: null, supplier: { id: 5, name: 'Acme Gelatin' } } });
    await page['requestCertificate']({ id: 5, name: 'Acme Gelatin' });
    expect((dialog.open.mock.calls[1] as unknown[])[1]).toMatchObject({ data: { supplier: SUPPLIER, hasOpenLink: true } });
  });

  it('names the next step in every situation (27 Dec 2026)', async () => {
    const step = async (ingredients: ProductDetail['ingredients']): Promise<HTMLElement> => {
      TestBed.resetTestingModule();
      const { fixture, el } = setup({ products: { get: vi.fn(() => of({ ...PRODUCT, ingredients })) } });
      await settle(fixture);
      return el;
    };
    const gelatin = PRODUCT.ingredients[0];

    const empty = await step([]);
    expect(empty.querySelector('[data-test="next-step"]')?.textContent).toContain('Add the ingredients of this product');
    expect(empty.querySelector('[data-test="audit-pack"]'), 'nothing to pack yet').toBeNull();
    expect((await step([{ ...gelatin, suppliers: [] }])).querySelector('[data-test="next-step"]')?.textContent).toContain('Choose who supplies Gelatin');
    expect((await step([gelatin])).querySelector('[data-test="next-request"]')).not.toBeNull();
    const asked = await step([{ ...gelatin, open_request: { supplier: { id: 5, name: 'Acme Gelatin' }, until: '2027-01-10' } }]);
    expect(asked.querySelector('[data-test="next-step"]')?.textContent).toContain('Acme Gelatin has your upload link until 10 Jan 2027');
    expect(asked.querySelector('[data-test="next-request"]'), 'already asked').toBeNull();
    const pending = await step([{ ...gelatin, pending_certificate_id: 12 }]);
    expect(pending.querySelector('[data-test="next-review"]')?.getAttribute('href')).toBe('/certificates/12');
    expect(pending.querySelector('[data-test="cert-3"]')?.textContent).toContain('waiting for your review');
    expect((await step([{ ...gelatin, certificate: { id: 1, status: 'approved', expires_on: '2020-01-01' } }])).querySelector('[data-test="next-step"]')?.textContent).toContain('has expired');
    expect((await step([{ ...gelatin, certificate: { id: 1, status: 'approved', expires_on: '2099-01-01' } }])).querySelector('[data-test="next-step"]')).toBeNull();
  });

  it('offers the request when a certified ingredient still needs another certificate, with one supplier only (27 Dec 2026)', async () => {
    const step = async (extra: Partial<ProductDetail['ingredients'][number]>): Promise<HTMLElement> => {
      TestBed.resetTestingModule();
      const certified = { ...PRODUCT.ingredients[0], certificate: { id: 1, status: 'approved' as const, expires_on: '2099-01-01' }, ...extra };
      const { fixture, el } = setup({ products: { get: vi.fn(() => of({ ...PRODUCT, ingredients: [certified] })) } });
      (TestBed.inject(ComplianceApi) as unknown as { product: ReturnType<typeof vi.fn> }).product.mockReturnValue(of([{ market: 'JAKIM', authority: 'JAKIM', status: 'red', next_expiry_on: null, reasons: [],
        ingredients: [{ id: 3, name: certified.name, status: 'red', reasons: [], next_step: 'Ask the supplier for a certificate from a Halal Certifier this market accepts.', certificates: [] }] }]));
      await settle(fixture);
      return el;
    };

    const one = await step({});
    expect(one.querySelector('[data-test="next-step"]')?.textContent).toContain('this market accepts');
    expect(one.querySelector('[data-test="next-request"]')).not.toBeNull();
    const two = await step({ suppliers: [{ id: 5, name: 'Acme' }, { id: 6, name: 'Other' }] });
    expect(two.querySelector('[data-test="next-step"]')).not.toBeNull();
    expect(two.querySelector('[data-test="next-request"]')).toBeNull();
    const asked = await step({ open_request: { supplier: { id: 5, name: 'Acme' }, until: '2027-01-10' } });
    expect(asked.querySelector('[data-test="next-step"]')?.textContent).toContain('Acme has your upload link until 10 Jan 2027');
  });

  it('edits a supplier with its full details, then refreshes the page and the dropdown', async () => {
    const { fixture, page, dialog, products } = setup();
    await settle(fixture);
    const picker = { reopen: vi.fn(), editReady: vi.fn() };
    dialog.open.mockReturnValue({ afterClosed: () => of({ ...SUPPLIER, city: 'Leeds' }) } as never);
    await page['editSupplier']({ id: 5, name: 'Acme Gelatin' }, picker);
    expect((dialog.open.mock.calls[0] as unknown[])[1]).toMatchObject({ data: { supplier: SUPPLIER } });
    expect(picker.editReady).toHaveBeenCalledWith(true);
    expect(products.get).toHaveBeenCalledTimes(2);
    expect(picker.reopen).toHaveBeenCalledWith({ id: 5, name: 'Acme Gelatin', details: ['Leeds', 'q@acme.test'] });
  });

  it('opens the full supplier form for a new supplier and links it when saved (Bilal, 26 Dec 2026)', async () => {
    const { fixture, page, dialog, ingredients, snackBar } = setup();
    await settle(fixture);
    dialog.open.mockReturnValue({ afterClosed: () => of({ ...SUPPLIER, id: 46, name: 'Cardiff Foods' }) } as never);
    await page['linkSupplier'](PRODUCT.ingredients[0], { name: 'Cardiff' });
    expect((dialog.open.mock.calls[0] as unknown[])[1]).toMatchObject({ data: { supplier: null, name: 'Cardiff' } });
    expect(ingredients.linkSupplier).toHaveBeenCalledWith(3, { id: 46 });
    expect((snackBar.open.mock.calls[0] as unknown[])[0]).toContain('Cardiff Foods added to');
  });

  it('creates and links nothing when the new supplier form is cancelled', async () => {
    const { fixture, page, dialog, ingredients } = setup();
    await settle(fixture);
    dialog.open.mockReturnValue({ afterClosed: () => of(undefined) } as never);
    await page['linkSupplier'](PRODUCT.ingredients[0], { name: 'Cardiff' });
    expect(ingredients.linkSupplier).not.toHaveBeenCalled();
    await page['linkSupplier'](PRODUCT.ingredients[0], { id: 9 });
    expect(ingredients.linkSupplier).toHaveBeenCalledWith(3, { id: 9 });
  });

  it('keeps the dropdown open and explains when the supplier cannot be loaded for editing', async () => {
    const { fixture, page, dialog, snackBar } = setup();
    await settle(fixture);
    (TestBed.inject(SuppliersApi) as unknown as { get: ReturnType<typeof vi.fn> }).get.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    const picker = { reopen: vi.fn(), editReady: vi.fn() };
    await page['editSupplier']({ id: 5, name: 'Acme Gelatin' }, picker);
    expect(picker.editReady).toHaveBeenCalledWith(false);
    expect(dialog.open).not.toHaveBeenCalled();
    expect(snackBar.open).toHaveBeenCalledTimes(1);
  });

  it('shows only the filled-in details under a supplier name', () => {
    const empty = { id: 1, name: 'A', supplier_type: null, supplier_code: null, city: null, country: null, contact_name: null, contact_email: null, contact_phone: null };
    expect(supplierLines(empty)).toEqual([]);
    expect(supplierLines({ ...empty, supplier_type: 'farm', city: 'Leeds', country: { code: 'GB', name: 'United Kingdom' }, contact_email: 'a@b.test', contact_phone: '020' }))
      .toEqual(['Farm or grower · Leeds, United Kingdom', 'a@b.test · 020']);
  });

  it('confirms with the product count before deleting an ingredient everywhere', async () => {
    const { fixture, page, dialog, ingredients } = setup();
    await settle(fixture);
    await page['deleteIngredient'](PRODUCT.ingredients[0]);
    const data = (dialog.open.mock.calls[0] as unknown[])[1] as { data: { message: string } };
    expect(data.data.message).toContain('used in 2 products');
    expect(ingredients.remove).toHaveBeenCalledWith(3);
  });

  it('does not delete when the confirm is cancelled', async () => {
    const { fixture, page, ingredients } = setup({ confirm: false });
    await settle(fixture);
    await page['deleteIngredient'](PRODUCT.ingredients[0]);
    expect(ingredients.remove).not.toHaveBeenCalled();
  });

  it('deletes the product and goes back to the list', async () => {
    const { fixture, page, products, navigate, snackBar } = setup();
    await settle(fixture);
    await page['deleteProduct']();
    expect(products.remove).toHaveBeenCalledWith(7);
    expect(navigate).toHaveBeenCalledWith(['/products']);
    expect(snackBar.open).toHaveBeenCalledWith('Product deleted.', 'Close', { duration: 4000 });
  });

  it('shows not found for a missing product', async () => {
    const { fixture, el } = setup({ products: { get: vi.fn(() => throwError(() => NOT_FOUND)) } });
    await settle(fixture);
    expect(el.textContent).toContain('Product not found');
  });

  it('shows not found when an action returns 404 because the product itself was deleted', async () => {
    const get = vi.fn().mockReturnValueOnce(of(PRODUCT)).mockReturnValue(throwError(() => NOT_FOUND));
    const { fixture, page, el } = setup({ products: { get, linkIngredient: vi.fn(() => throwError(() => NOT_FOUND)) } });
    await settle(fixture);
    await page['linkIngredient']({ id: 9 });
    fixture.detectChanges();
    expect(el.textContent).toContain('Product not found');
  });

  it('keeps the product and explains when only a linked record was removed meanwhile', async () => {
    const { fixture, page, el, snackBar, products } = setup({ ingredients: { unlinkSupplier: vi.fn(() => throwError(() => NOT_FOUND)) } });
    await settle(fixture);
    await page['unlinkSupplier'](PRODUCT.ingredients[0], PRODUCT.ingredients[0].suppliers[0]);
    fixture.detectChanges();
    expect(products.get).toHaveBeenCalledTimes(2);
    expect(el.textContent).not.toContain('Product not found');
    expect(el.querySelector('h1')?.textContent).toContain('Chicken sausage');
    expect(snackBar.open).toHaveBeenCalledWith('Someone else changed this just now. The page is up to date again.', 'Close', { duration: 6000 });
  });

  it('shows the server message and ignores clicks while busy', async () => {
    const error = new HttpErrorResponse({ status: 422, error: { errors: { name: ['Choose an ingredient from your list.'] } } });
    const { fixture, page, products, snackBar } = setup({ products: { linkIngredient: vi.fn(() => throwError(() => error)) } });
    await settle(fixture);
    await page['linkIngredient']({ id: 9 });
    expect(snackBar.open).toHaveBeenCalledWith('Choose an ingredient from your list.', 'Close', { duration: 6000 });
    page['busy'].set(true);
    await page['linkIngredient']({ id: 9 });
    expect(products.linkIngredient).toHaveBeenCalledTimes(1);
  });

  it('shows each ingredient certificate status as information', async () => {
    const product: ProductDetail = { ...PRODUCT, ingredients: [
      { ...PRODUCT.ingredients[0], certificate: { id: 11, status: 'approved', expires_on: '2099-03-12' } },
      { id: 4, name: 'Pepper', products_count: 1, suppliers: [], certificate: { id: 12, status: 'approved', expires_on: '2020-01-05' } },
      { id: 5, name: 'Sugar', products_count: 1, suppliers: [], certificate: null },
    ] };
    const { fixture, el } = setup({ products: { get: vi.fn(() => of(product)) } });
    await settle(fixture);
    expect(el.querySelector('[data-test="cert-3"]')?.textContent).toContain('Certified until 12 Mar 2099');
    expect(el.querySelector('[data-test="cert-4"]')?.textContent).toContain('Certificate expired on 5 Jan 2020');
    expect(el.querySelector('[data-test="cert-5"]')?.textContent).toContain('No approved certificate');
  });

  it('shows the compliance card and reloads it after a change', async () => {
    const { fixture, el } = setup();
    await settle(fixture);
    const compliance = TestBed.inject(ComplianceApi) as unknown as { product: ReturnType<typeof vi.fn> };
    expect(el.querySelector('[data-test="compliance-card"]')?.textContent).toContain('No supplier linked: add a supplier');
    const calls = compliance.product.mock.calls.length;
    await (fixture.componentInstance as unknown as { load: () => Promise<void> }).load();
    await settle(fixture);
    expect(compliance.product.mock.calls.length).toBeGreaterThan(calls);
  });

  it('loads the history once when the page opens, and again after a change', async () => {
    const { fixture } = setup();
    await settle(fixture);
    const compliance = TestBed.inject(ComplianceApi) as unknown as { history: ReturnType<typeof vi.fn> };
    expect(compliance.history).toHaveBeenCalledTimes(1);

    await (fixture.componentInstance as unknown as { load: () => Promise<void> }).load();
    await settle(fixture);
    expect(compliance.history).toHaveBeenCalledTimes(2);
  });
});

describe('ProductDetailPage audit pack (Phase 7b)', () => {
  it('offers the audit pack per market and saves the ZIP', async () => {
    const auditPack = vi.fn(() => of(new HttpResponse({ body: new Blob(['zip']), headers: new HttpHeaders({ 'Content-Disposition': 'attachment; filename="pack.zip"' }) })));
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { fixture, page, el } = setup({ auditPack });
    await settle(fixture);
    await settle(fixture); // the compliance breakdown loads after the product

    expect(el.querySelector('[data-test="audit-pack"]')?.textContent).toContain('Audit pack');
    await page['downloadAuditPack']('JAKIM');

    expect(auditPack).toHaveBeenCalledWith(7, 'JAKIM');
    expect(click).toHaveBeenCalledTimes(1);
    expect(page['downloading']()).toBe(false);
    click.mockRestore();
  });

  it('says so when the pack cannot be made', async () => {
    const { fixture, page, snackBar } = setup();
    await settle(fixture);
    await page['downloadAuditPack']('JAKIM');
    expect(snackBar.open).toHaveBeenCalledWith('The audit pack could not be created. Please try again.', 'Close', { duration: 6000 });
  });

  it('leaves a plan limit to the upgrade dialog', async () => {
    const limited = setup({ auditPack: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 422 }))) });
    await settle(limited.fixture);
    await limited.page['downloadAuditPack']('JAKIM');
    expect(limited.snackBar.open).not.toHaveBeenCalled();
  });
});
