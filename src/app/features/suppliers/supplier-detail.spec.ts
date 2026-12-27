import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Clipboard } from '@angular/cdk/clipboard';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { SupplierDetailPage } from './supplier-detail';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { IngredientsApi } from '../../core/api/ingredients-api';
import { SupplierDetail } from '../../core/models/catalogue';
import { UploadRequestsApi } from '../../core/api/upload-requests-api';
import { UploadRequestItem } from '../../core/models/upload-requests';
import { LiveChanges } from '../../core/live/live-changes';
import { SCORECARD } from '../../../testing/scorecard';
import { settle } from '../../../testing/settle';

const ACME: SupplierDetail = { id: 5, name: 'Acme Gelatin', contact_email: 'q@acme.test', country: { code: 'GB', name: 'United Kingdom' }, ingredients: [{ id: 3, name: 'Gelatin' }],
  certificates: [{ id: 11, status: 'approved', body: null, body_name_other: 'Midlands Halal Board', supplier: { id: 5, name: 'Acme Gelatin' }, certificate_number: 'MHB-1', issued_on: null, expires_on: '2027-03-12', ingredients_count: 1, created_at: '2026-10-02T09:00:00Z' }] };

const REQUESTS: UploadRequestItem[] = [
  { id: 2, status: 'open', closed_reason: null, ingredients: [{ id: 3, name: 'Gelatin', received: false }], type: 'halal', other_types: [], note: null, expires_at: '2026-10-13T10:00:00+00:00', emailed_to_saved_address: true, email: { status: 'sent', to: 'q@acme.test', at: '2026-09-29T10:05:00Z' }, can_copy_link: true, uploads_count: 1, max_uploads: 5, created_at: '2026-09-29T10:00:00+00:00', requested_by: { id: 1, name: 'Aisha' } },
  { id: 1, status: 'closed', closed_reason: 'replaced', ingredients: [{ id: 3, name: 'Gelatin', received: false }], type: 'halal', other_types: [], note: null, expires_at: '2026-10-10T10:00:00+00:00', emailed_to_saved_address: false, email: { status: 'failed', to: 'q@acme.test', at: '2026-09-26T10:05:00Z' }, can_copy_link: false, uploads_count: 0, max_uploads: 5, created_at: '2026-09-26T10:00:00+00:00', requested_by: null },
];

function setup(api: Record<string, unknown> = {}, uploadsOverrides: Record<string, unknown> = {}) {
  const uploads = { list: vi.fn(() => of(REQUESTS)), questionnaires: vi.fn(() => of([])), cancel: vi.fn(() => of(undefined)), link: vi.fn(() => of('https://globalhalalmarket.test/upload/abc')), ...uploadsOverrides };
  const clipboard = { copy: vi.fn(() => true) };
  const suppliers = { get: vi.fn(() => of(ACME)), scorecard: vi.fn(() => of(SCORECARD)), followUp: vi.fn(() => of({ ...SCORECARD, standing: 'good', reasons: [], answers_to_check: 0, check_request_ids: [] })), linkIngredient: vi.fn(() => of(ACME)), unlinkIngredient: vi.fn(() => of(undefined)), remove: vi.fn(() => of(undefined)), ...api };
  const snackBar = { open: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SuppliersApi, useValue: suppliers },
      { provide: IngredientsApi, useValue: { search: vi.fn(() => of([])) } },
      { provide: MatDialog, useValue: { open: vi.fn(() => ({ afterClosed: () => of(true) })) } },
      { provide: MatSnackBar, useValue: snackBar },
      { provide: UploadRequestsApi, useValue: uploads },
      { provide: Clipboard, useValue: clipboard },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SupplierDetailPage);
  fixture.componentRef.setInput('id', '5');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const page = fixture.componentInstance as unknown as Record<string, any>;
  return { fixture, page, suppliers, snackBar, navigate, uploads, el: fixture.nativeElement as HTMLElement };
}

describe('SupplierDetailPage', () => {
  it('shows details with a mailto link and the ingredients it supplies', async () => {
    const { fixture, el } = setup();
    await settle(fixture);
    expect(el.querySelector('h1')?.textContent).toContain('Acme Gelatin');
    expect((el.querySelector('[data-test="mailto"]') as HTMLAnchorElement).getAttribute('href')).toBe('mailto:q%40acme.test');
    expect(el.textContent).toContain('Gelatin');
  });

  it('shows the halal questions card only when questions were sent (25 Dec 2026)', async () => {
    const none = setup();
    await settle(none.fixture);
    expect(none.uploads.questionnaires).toHaveBeenCalledWith(5);
    expect(none.el.querySelector('[data-test="supplier-questions"]')).toBeNull();
    TestBed.resetTestingModule();
    const some = setup({}, { questionnaires: vi.fn(() => of([{ id: 1, status: 'waiting', asked_at: '2027-01-01T10:00:00Z', answered_at: null, questions: [], requested_by: null, ingredients: [], certificates: [] }])) });
    await settle(some.fixture);
    expect(some.el.querySelector('[data-test="supplier-questions"]')?.textContent).toContain('Waiting for the supplier');
  });

  it('opens one window with the points on screen to follow up, from both cards (27 Dec 2026)', async () => {
    const answered = { id: 21, status: 'answered', asked_at: '2026-12-19T10:00:00Z', answered_at: '2026-12-20T10:00:00Z', questions: [{ key: 'a', text: 'Records?', answer: 'no', answer_label: 'No', check: true, comment: null }], requested_by: null, ingredients: [], type: 'halal', other_types: [], certificates: [] };
    const { fixture, el, suppliers, uploads, snackBar } = setup({}, { questionnaires: vi.fn(() => of([answered])) });
    const dialog = TestBed.inject(MatDialog) as unknown as { open: ReturnType<typeof vi.fn> };
    const last = () => (dialog.open.mock.calls.at(-1) as [unknown, { data: unknown }])[1].data;
    await settle(fixture);
    expect(el.querySelector('[data-test="supplier-scorecard"]')?.textContent).toContain('Needs attention');
    (el.querySelector('[data-test="follow-up"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(last()).toEqual({ supplier: { id: 5, name: 'Acme Gelatin' }, sets: [answered], mark: { requestIds: [21], until: '2026-12-20T10:00:00+00:00' } });
    expect(suppliers.scorecard).toHaveBeenCalledTimes(2); // saved: the label is read again
    expect(uploads.questionnaires).toHaveBeenCalledTimes(2);
    expect(snackBar.open).toHaveBeenCalledWith('Marked as followed up.', 'Close', { duration: 4000 });
    (el.querySelector('[data-test="received-follow-up"]') as HTMLButtonElement).click();
    expect(last()).toEqual({ supplier: { id: 5, name: 'Acme Gelatin' }, sets: [answered], mark: { requestIds: [21], until: '2026-12-20T10:00:00Z' } });
  });

  it('works without the scorecard when it cannot be loaded', async () => {
    const { fixture, el } = setup({ scorecard: vi.fn(() => throwError(() => new Error('down'))) });
    await settle(fixture);
    expect(el.querySelector('h1')?.textContent).toContain('Acme');
    expect(el.querySelector('[data-test="supplier-scorecard"]')).toBeNull();
  });

  it('links and unlinks ingredients', async () => {
    const { fixture, page, suppliers } = setup();
    await settle(fixture);
    await page['linkIngredient']({ name: 'Sugar' });
    expect(suppliers.linkIngredient).toHaveBeenCalledWith(5, { name: 'Sugar' });
    await page['unlinkIngredient']({ id: 3, name: 'Gelatin' });
    expect(suppliers.unlinkIngredient).toHaveBeenCalledWith(5, 3);
  });

  it('deletes after confirming and goes back to the list', async () => {
    const { fixture, page, suppliers, navigate, snackBar } = setup();
    await settle(fixture);
    await page['deleteSupplier']();
    expect(suppliers.remove).toHaveBeenCalledWith(5);
    expect(navigate).toHaveBeenCalledWith(['/suppliers']);
    expect(snackBar.open).toHaveBeenCalledWith('Supplier deleted.', 'Close', { duration: 4000 });
  });

  it('keeps the supplier when only a linked ingredient was removed meanwhile', async () => {
    const { fixture, page, el, snackBar, suppliers } = setup({ unlinkIngredient: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))) });
    await settle(fixture);
    await page['unlinkIngredient']({ id: 3, name: 'Gelatin' });
    fixture.detectChanges();
    expect(suppliers.get).toHaveBeenCalledTimes(2);
    expect(el.textContent).not.toContain('Supplier not found');
    expect(snackBar.open).toHaveBeenCalledWith('Someone else changed this just now. The page is up to date again.', 'Close', { duration: 6000 });
  });

  it('says which requested ingredients got no certificate and asks only for those (Bilal, 25 Dec 2026)', async () => {
    const partial = (status: 'open' | 'closed'): UploadRequestItem => ({ ...REQUESTS[0], status, closed_reason: status === 'closed' ? 'finished' : null, ingredients: [{ id: 3, name: 'Beef extract', received: true }, { id: 4, name: 'Chilli powder', received: false }] });
    const { fixture, el } = setup({}, { list: vi.fn(() => of([partial('closed'), REQUESTS[1]])) });
    await settle(fixture);
    (el.querySelector('[data-test="expand-requests"]') as HTMLButtonElement).click();
    await settle(fixture);
    const messages = [...el.querySelectorAll('[data-test="ingredients-received"]')].map((e) => e.textContent);
    expect(messages).toEqual(['Certificates received for 1 of 2 ingredients. Still missing: Chilli powder.']); // nothing about a request without uploads
    (el.querySelector('[data-test="ask-missing"]') as HTMLButtonElement).click();
    const dialog = TestBed.inject(MatDialog) as unknown as { open: ReturnType<typeof vi.fn> };
    expect((dialog.open.mock.calls.at(-1) as [unknown, { data: { ingredientIds: number[] } }])[1].data.ingredientIds).toEqual([4]);

    TestBed.resetTestingModule();
    const open = setup({}, { list: vi.fn(() => of([partial('open')])) });
    await settle(open.fixture);
    expect(open.el.textContent).toContain('Still missing: Chilli powder.');
    expect(open.el.querySelector('[data-test="ask-missing"]')).toBeNull(); // the supplier can still add it
  });

  it('builds a mailto link that cannot add hidden recipients', async () => {
    const { fixture, el } = setup({ get: vi.fn(() => of({ ...ACME, contact_email: 'a?bcc=x@evil.test&z=@acme.test' })) });
    await settle(fixture);
    expect((el.querySelector('[data-test="mailto"]') as HTMLAnchorElement).getAttribute('href'))
      .toBe('mailto:' + encodeURIComponent('a?bcc=x@evil.test&z=@acme.test'));
  });

  it('shows not found', async () => {
    const { fixture, el } = setup({ get: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))) });
    await settle(fixture);
    expect(el.textContent).toContain('Supplier not found');
  });

  it('lists the supplier certificates and adds one with the supplier pre-filled', async () => {
    const { fixture, page, el } = setup();
    const dialog = TestBed.inject(MatDialog) as unknown as { open: ReturnType<typeof vi.fn> };
    await settle(fixture);
    const card = el.querySelector('[data-test="supplier-certificates"]') as HTMLElement;
    expect(card.textContent).toContain('Midlands Halal Board');
    expect(card.textContent).toContain('Added 2 Oct 2026 · Expires 12 Mar 2027');
    expect((card.querySelector('a') as HTMLAnchorElement).getAttribute('href')).toContain('/certificates/11');
    await page['addCertificate']();
    const options = (dialog.open.mock.calls.at(-1) as unknown[])[1] as { data: { supplier: { id: number } } };
    expect(options.data.supplier).toEqual({ id: 5, name: 'Acme Gelatin' });
  });

  it('refreshes the supplier and its requests by itself when the company data changes, without a skeleton', async () => {
    const { fixture, suppliers, uploads, el } = setup();
    await settle(fixture);
    expect(suppliers.get).toHaveBeenCalledTimes(1);

    // 5 Nov 2026: e.g. the supplier uploaded a certificate in another window.
    (TestBed.inject(LiveChanges) as unknown as { changes: { next(): void } }).changes.next();
    fixture.detectChanges();
    expect(el.querySelector('hs-skeleton')).toBeNull(); // the page stays on screen
    await settle(fixture);

    expect(suppliers.get).toHaveBeenCalledTimes(2);
    expect(uploads.list).toHaveBeenCalledTimes(2);
  });

  it('lists upload links with their state and cancels an open one', async () => {
    const { fixture, page, uploads, snackBar, el } = setup();
    await settle(fixture);
    expect(el.querySelector('[data-test="upload-links"]')).toBeNull(); // 4 Nov 2026: no separate card
    const card = el.querySelector('[data-test="supplier-certificates"] [data-test="upload-requests"]') as HTMLElement;
    // 27 Dec 2026 (Bilal): only the newest; Expand shows the earlier ones.
    const expand = el.querySelector('[data-test="expand-requests"]') as HTMLButtonElement;
    expect(card.querySelectorAll('.link-row')).toHaveLength(1);
    expect([expand.textContent?.trim(), expand.getAttribute('aria-expanded')]).toEqual(['Expand (1 earlier)', 'false']);
    expand.click();
    await settle(fixture);
    expect([expand.textContent?.trim(), expand.getAttribute('aria-expanded')]).toEqual(['Collapse', 'true']);
    expect(card.querySelectorAll('.link-row')).toHaveLength(2);
    expect(card.textContent).toContain('Link active: waiting for the supplier');
    expect(card.querySelector('[data-test="email-2"]')?.textContent).toContain('Emailed to q@acme.test · 29 Sep 2026');
    expect(card.querySelector('[data-test="email-1"]')?.textContent).toContain('Email to q@acme.test failed');
    expect(card.textContent).toContain('Requested 29 Sep 2026 by Aisha');
    expect(card.textContent).toContain('1 of 5 uploaded');
    expect(card.textContent).toContain('Replaced by a newer link');
    expect(card.textContent).toContain('13 Oct 2026');
    expect(card.querySelector('[data-test="copy-2"]')).not.toBeNull(); // open + copyable
    expect(card.querySelector('[data-test="copy-1"]')).toBeNull(); // closed
    await page['copyLink'](REQUESTS[0]);
    expect(uploads.link).toHaveBeenCalledWith(2);
    expect(snackBar.open).toHaveBeenCalledWith('Link copied. Share it only with the supplier.', 'Close', { duration: 4000 });
    await page['cancelLink'](REQUESTS[0]);
    expect(uploads.cancel).toHaveBeenCalledWith(2);
    expect(snackBar.open).toHaveBeenCalledWith('Upload link cancelled.', 'Close', { duration: 4000 });
    expect(uploads.list).toHaveBeenCalledTimes(2);
  });

  it('opens the request dialog for the supplier and reloads the links afterwards', async () => {
    const { fixture, page, uploads } = setup();
    const dialog = TestBed.inject(MatDialog) as unknown as { open: ReturnType<typeof vi.fn> };
    await settle(fixture);
    await page['requestCertificates']();
    const options = (dialog.open.mock.calls.at(-1) as unknown[])[1] as { data: { supplier: { id: number } } };
    expect(options.data.supplier.id).toBe(5);
    expect((options.data as unknown as { hasOpenLink: boolean }).hasOpenLink).toBe(true);
    expect(uploads.list).toHaveBeenCalledTimes(2);
  });

  it('always names one next step: review, wait for the supplier or ask (27 Dec 2026)', async () => {
    const step = async (api: Record<string, unknown>, uploads: Record<string, unknown> = {}): Promise<HTMLElement | null> => {
      TestBed.resetTestingModule();
      const { fixture, el } = setup(api, uploads);
      await settle(fixture);
      return el.querySelector('[data-test="next-step"]');
    };
    const none = { list: vi.fn(() => of([])) };
    const counts = (missing: number) => ({ scorecard: vi.fn(() => of({ ...SCORECARD, certificates: { valid: 1, expiring: 0, expired: 0, missing, waiting: 0 } })) });

    const review = await step({ get: vi.fn(() => of({ ...ACME, certificates: [{ ...ACME.certificates![0], status: 'pending' }] })) });
    expect(review?.querySelector('[data-test="next-review"]')?.getAttribute('href')).toBe('/certificates/11');
    expect((await step({}))?.textContent).toContain('Waiting for the supplier');
    expect((await step(counts(1), none))?.querySelector('[data-test="next-request"]')).not.toBeNull();
    expect(await step(counts(0), none)).toBeNull();
    // 27 Dec 2026 (Bilal): an approved IFS Food certificate, so say why something is still asked for.
    const only = { scorecard: vi.fn(() => of({ ...SCORECARD, certificates: { valid: 0, expiring: 0, expired: 0, missing: 1, waiting: 0 } })) };
    const ifs = await step({ ...only, get: vi.fn(() => of({ ...ACME, certificates: [{ ...ACME.certificates![0], type: 'ifs_food', type_label: 'IFS Food' }] })) }, none);
    expect(ifs?.textContent).toContain('You approved the IFS Food certificate, but it does not prove halal. Acme Gelatin still needs to send a halal certificate.');
  });

  it('asks to link ingredients before requesting certificates', async () => {
    const { fixture, el } = setup({ get: vi.fn(() => of({ ...ACME, ingredients: [] })) });
    await settle(fixture);
    const button = document.querySelector('[data-test="request-certificates"]') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(el.querySelector('[data-test="request-hint"]')?.textContent).toContain('first add an ingredient');
    expect(el.querySelector('[data-test="next-step"]')?.textContent).toContain('Add the ingredients Acme Gelatin sells you');
    expect((document.querySelector('[data-test="add-manually"]') as HTMLButtonElement).disabled).toBe(false);
  });
});
