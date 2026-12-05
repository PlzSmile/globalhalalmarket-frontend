import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { Observable, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ComplianceMatrix } from './compliance-matrix';
import { ComplianceApi } from '../../core/api/compliance-api';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { DashboardMarket } from '../../core/models/dashboard';
import { settle } from '../../../testing/settle';

const MARKETS: readonly DashboardMarket[] = [
  { code: 'JAKIM', market: 'Malaysia', authority: 'JAKIM', country_code: 'MY' },
  { code: 'MOIAT', market: 'UAE', authority: 'MoIAT', country_code: 'AE' },
];
const PAGE = { data: [
  { id: 3, name: 'Beef sausage', sku: 'BS-1', status: 'red', cells: [
    { market: 'JAKIM', status: 'amber', reason: 'Spice mix — Acme Spices: valid, certificate expires on 13 Oct 2026', reasons_count: 1, next_expiry_on: '2026-10-13' },
    { market: 'MOIAT', status: 'red', reason: 'Spice mix — Halal Food Council: not listed by MoIAT', reasons_count: 1, next_expiry_on: null },
  ] },
  { id: 4, name: 'Apple juice', sku: null, status: null, cells: [
    { market: 'JAKIM', status: null, reason: 'Not calculated yet', reasons_count: 0, next_expiry_on: null },
    { market: 'MOIAT', status: null, reason: 'Not calculated yet', reasons_count: 0, next_expiry_on: null },
  ] },
], meta: { current_page: 1, last_page: 1, per_page: 25, total: 2 } };

/** Uses the real router: the URL is the matrix's only source of filters. */
async function setup(url = '/', products = vi.fn(() => of(PAGE)), changedInDialog = false) {
  // Like Material: the component is cleared as soon as the dialog has closed (before afterClosed's subscribers resume).
  const dialog = { open: vi.fn(() => {
    const ref: { componentInstance: { changed: () => boolean } | null; afterClosed: () => unknown } = {
      componentInstance: { changed: () => changedInDialog },
      afterClosed: () => new Observable((sub) => { ref.componentInstance = null; sub.next(undefined); sub.complete(); }),
    };
    return ref;
  }) };
  const suppliers = { search: vi.fn(() => of([{ id: 7, name: 'Acme Spices' }])), get: vi.fn(() => of({ id: 7, name: 'Acme Spices' })) };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ComplianceApi, useValue: { products } },
      { provide: SuppliersApi, useValue: suppliers },
      { provide: MatDialog, useValue: dialog },
    ],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const fixture = TestBed.createComponent(ComplianceMatrix);
  fixture.componentRef.setInput('markets', MARKETS);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const matrix = fixture.componentInstance as unknown as Record<string, any>;
  return { fixture, matrix, products, dialog, suppliers, router, el: fixture.nativeElement as HTMLElement };
}

describe('ComplianceMatrix', () => {
  it('5 Nov 2026: a market the product is not exported to shows "Not sold here" with no reasons button', async () => {
    const page = { ...PAGE, data: [{ id: 5, name: 'Chicken Masala', sku: null, status: 'green', cells: [
      { market: 'JAKIM', status: null, reason: 'Not sold in this market', reasons_count: 0, next_expiry_on: null, not_sold: true },
      { market: 'MOIAT', status: 'green', reason: null, reasons_count: 0, next_expiry_on: '2027-11-05', not_sold: false },
    ] }], meta: { ...PAGE.meta, total: 1 } };
    const { fixture, el } = await setup('/', vi.fn(() => of(page)) as unknown as Parameters<typeof setup>[1]);
    await settle(fixture);
    expect(el.querySelector('[data-test="not-sold"]')?.textContent).toContain('Not sold here');
    expect(el.querySelectorAll('[data-test="cell"]').length).toBe(1); // only the market it is sold in
  });

  it('loads the filters from the URL and shows a badge per market', async () => {
    const { fixture, products, suppliers, el } = await setup('/?market=MOIAT&status=red&supplier=7&q=beef&page=2');
    await settle(fixture);
    expect(products).toHaveBeenCalledWith({ market: 'MOIAT', status: 'red', supplier: 7, search: 'beef', page: 2 });
    expect(suppliers.get).toHaveBeenCalledWith(7);
    expect(el.textContent).toContain('Supplier: Acme Spices');
    expect(el.textContent).toContain('Valid · expires soon');
    expect(el.textContent).toContain('Expires 13 Oct 2026');
    expect(el.textContent).toContain('Not calculated yet');
    expect(el.querySelectorAll('[data-test="cell"]').length).toBe(4);
  });

  it('ignores unknown values in the URL', async () => {
    const { fixture, products } = await setup('/?market=BPJPH&status=purple&supplier=x&page=-1');
    await settle(fixture);
    expect(products).toHaveBeenCalledWith({ market: null, status: null, supplier: null, search: '', page: 1 });
  });

  it('writes filter changes to the URL (page back to 1)', async () => {
    const { fixture, matrix, router } = await setup('/?page=3');
    await settle(fixture);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    matrix['go']({ status: 'amber', page: 1 });
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({
      queryParams: { market: null, status: 'amber', supplier: null, q: null, page: null }, queryParamsHandling: 'merge', replaceUrl: true,
    }));
  });

  it('reloads when the URL changes and opens the reasons for a tapped cell', async () => {
    const { fixture, products, router, dialog, el } = await setup();
    await settle(fixture);
    await router.navigateByUrl('/?status=green');
    await settle(fixture);
    expect(products).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'green' }));

    (el.querySelectorAll('[data-test="cell"]')[1] as HTMLButtonElement).click();
    await settle(fixture);
    const data = (dialog.open.mock.calls[0] as unknown[])[1] as { data: unknown };
    expect(data.data).toEqual({ productId: 3, productName: 'Beef sausage', market: 'MOIAT' });
  });

  it('shows an empty state and an error state', async () => {
    const empty = await setup('/', vi.fn(() => of({ data: [], meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 } })));
    await settle(empty.fixture);
    expect(empty.el.textContent).toContain('No products match these filters.');
    TestBed.resetTestingModule();

    const failing = await setup('/', vi.fn(() => throwError(() => new Error('offline'))));
    await settle(failing.fixture);
    expect(failing.el.textContent).toContain("We couldn't load the products.");
  });

  it('reads each cell to screen readers with its status, reason and expiry', async () => {
    const { fixture, el } = await setup();
    await settle(fixture);
    const cells = el.querySelectorAll('[data-test="cell"]');
    expect(cells[0].getAttribute('aria-label')).toBe('Beef sausage in Malaysia: Valid · expires soon. Expires 13 Oct 2026. Spice mix — Acme Spices: valid, certificate expires on 13 Oct 2026. Show why');
    expect(cells[1].getAttribute('aria-label')).toBe('Beef sausage in UAE: Action needed. Spice mix — Halal Food Council: not listed by MoIAT. Show why');
    expect(cells[2].getAttribute('aria-label')).toBe('Apple juice in Malaysia: Not calculated yet. Show why');
  });

  it('closing the reasons without a decision keeps the table as it is', async () => {
    const { fixture, matrix, products } = await setup();
    await settle(fixture);

    await matrix['openReasons'](PAGE.data[0], 'MOIAT');

    expect(products).toHaveBeenCalledTimes(1); // no reload: focus and scroll stay where they were
  });

  it('after a decision it refreshes quietly and tells the page the results changed', async () => {
    const { fixture, matrix, products, el } = await setup('/', vi.fn(() => of(PAGE)), true);
    await settle(fixture);
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    const states: string[] = [];
    const original = matrix['state'].set.bind(matrix['state']);
    matrix['state'].set = (s: { kind: string }) => { states.push(s.kind); original(s); };

    await matrix['openReasons'](PAGE.data[0], 'MOIAT');
    await settle(fixture);

    expect(products).toHaveBeenCalledTimes(2);
    expect(states).not.toContain('loading'); // the table stays on screen while refreshing
    expect(changed).toHaveBeenCalled();
    expect(el.querySelectorAll('[data-test="cell"]').length).toBe(4);
  });

  it("5 Dec 2026: headers show the authority in bold and a short market name, with the full name as the tooltip", async () => {
    const { fixture, el } = await setup();
    fixture.componentRef.setInput("markets", [...MARKETS, { code: "GAC", market: "Gulf (GAC accreditation)", authority: "GAC", country_code: "SA" }]);
    await settle(fixture);
    const heads = Array.from(el.querySelectorAll("th.market-col"));
    expect(heads.map((h) => h.querySelector(".mh__authority")?.textContent)).toEqual(["JAKIM", "MoIAT", "GAC"]);
    expect(heads[2].querySelector(".mh__market")?.textContent).toBe("Gulf");
    expect(heads[2].getAttribute("title")).toBe("Gulf (GAC accreditation) · GAC");
    expect(el.querySelector(".sku")?.textContent).toBe("BS-1");
  });

  it('5 Dec 2026: numbers each row at the start', async () => {
    const { fixture, el } = await setup();
    await settle(fixture);
    expect(Array.from(el.querySelectorAll('[data-test="row-no"]')).map((n) => n.textContent?.trim())).toEqual(['1', '2']);
  });
});
