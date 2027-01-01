import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { SuppliersList } from './suppliers-list';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { Paginated, SupplierListItem } from '../../core/models/catalogue';
import { AuthService } from '../../core/auth/auth.service';
import { settle } from '../../../testing/settle';

let canManage = true;

const ACME: SupplierListItem = { id: 5, name: 'Acme Gelatin', country: { code: 'GB', name: 'United Kingdom' }, ingredients_count: 2, added_on: '2026-12-22' };
const page = (items: readonly SupplierListItem[]): Paginated<SupplierListItem> =>
  ({ data: items, meta: { current_page: 1, last_page: 1, per_page: 25, total: items.length } });

function setup(list: ReturnType<typeof vi.fn>, query: Record<string, string> = {}, dialogResult: unknown = undefined) {
  const get = vi.fn((id: number) => of({ id, name: 'Acme Gelatin' }));
  const dialog = { open: vi.fn(() => ({ afterClosed: () => of(dialogResult) })) };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SuppliersApi, useValue: { list, get } },
      { provide: AuthService, useValue: { canManageTeam: () => canManage } },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
      { provide: MatDialog, useValue: dialog },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SuppliersList);
  return { fixture, navigate, get, dialog, el: fixture.nativeElement as HTMLElement };
}

describe('SuppliersList', () => {
  beforeEach(() => {
    canManage = true;
  });

  it('lists suppliers with country and ingredient count, never an email', async () => {
    const list = vi.fn(() => of(page([ACME])));
    const { fixture, el } = setup(list, { search: 'acm' });
    await settle(fixture);
    expect(list).toHaveBeenCalledWith('acm', 1, null);
    expect((el.querySelector('[data-test="supplier-link"]') as HTMLAnchorElement).getAttribute('href')).toContain('/suppliers/5');
    expect(el.textContent).toContain('United Kingdom');
    expect(el.textContent).not.toContain('@');
    expect(el.querySelector('tbody td')?.textContent).toBe('22 Dec 2026'); // the date comes first
  });

  it('shows the scorecard label and filters by it (26 Dec 2026)', async () => {
    const rows = { ...page([{ ...ACME, ingredient_names: ['A', 'B', 'C', 'D'], ingredients_count: 4, standing: { status: 'at_risk', reason: 'Certificate expired on 1 Dec 2026' } }]), standings: { at_risk: 1, missing: 3, some_markets: 4, attention: 2 }, follow_ups: 4 };
    const list = vi.fn(() => of(rows));
    const { fixture, el, navigate } = setup(list, { search: 'acm', page: '2' });
    await settle(fixture);
    expect(el.querySelector('[data-test="standing-5"]')?.textContent).toContain('At risk');
    expect(el.querySelector('[data-test="standing-5"]')?.textContent).toContain('Certificate expired on 1 Dec 2026');
    expect(el.querySelector('[data-test="follow-ups-link"]')?.textContent).toBe('Follow-ups (4)');
    expect([...el.querySelectorAll('td.ingredients .hs-tag')].map((t) => t.textContent?.trim()), 'two names and the rest as a number').toEqual(['A', 'B', '+2']);
    const more = el.querySelector('[data-test="more-ingredients"]') as HTMLElement;
    more.dispatchEvent(new Event('mouseenter'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.querySelector('.mat-mdc-tooltip')?.textContent?.trim(), 'the mouse on +2 names the others').toBe('C, D');
    expect(el.querySelector('.standing__reason')?.getAttribute('title'), 'the whole reason on hover').toBe('Certificate expired on 1 Dec 2026');
    const chips = [...el.querySelectorAll<HTMLElement>('mat-chip-option')];
    expect(chips.map((c) => c.textContent?.trim())).toEqual(['All', 'At risk (1)', 'Certificate needed (3)', 'Some markets only (4)', 'Needs attention (2)']);
    chips[4].querySelector('button')!.click();
    await settle(fixture);
    expect(list).toHaveBeenLastCalledWith('acm', 1, 'attention');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { search: 'acm', page: null, standing: 'attention' } }));
  });

  it('says so when no supplier has the chosen label', async () => {
    const { fixture, el } = setup(vi.fn(() => of({ ...page([]), standings: { at_risk: 0, attention: 0 } })), { standing: 'at_risk' });
    await settle(fixture);
    expect(el.textContent).toContain('No suppliers with this label now.');
    expect(el.textContent).not.toContain('Add your first supplier');
  });

  it('shows the empty state and the error state', async () => {
    const empty = setup(vi.fn(() => of(page([]))));
    await settle(empty.fixture);
    expect(empty.el.textContent).toContain('Add your first supplier');
    TestBed.resetTestingModule();
    const failed = setup(vi.fn(() => throwError(() => new Error('down'))));
    await settle(failed.fixture);
    expect(failed.el.textContent).toContain("We couldn't load your suppliers.");
  });

  it('ignores a slow older reply that arrives after a newer one', async () => {
    const older = new Subject<Paginated<SupplierListItem>>();
    const newer = new Subject<Paginated<SupplierListItem>>();
    const list = vi.fn().mockReturnValueOnce(of(page([]))).mockReturnValueOnce(older.asObservable()).mockReturnValueOnce(newer.asObservable());
    const { fixture, el } = setup(list);
    await settle(fixture);
    fixture.componentInstance['onPage']({ pageIndex: 1, pageSize: 25, length: 60 });
    fixture.componentInstance['onPage']({ pageIndex: 2, pageSize: 25, length: 60 });
    newer.next(page([{ ...ACME, id: 9, name: 'Newer supplier' }]));
    newer.complete();
    older.next(page([{ ...ACME, id: 8, name: 'Older supplier' }]));
    older.complete();
    await settle(fixture);
    expect(el.textContent).toContain('Newer supplier');
    expect(el.textContent).not.toContain('Older supplier');
  });

  it('opens the new supplier after adding it', async () => {
    const { fixture, navigate } = setup(vi.fn(() => of(page([]))), {}, { id: 8, name: 'New', contact_email: null, country: null, ingredients: [] });
    await settle(fixture);
    await fixture.componentInstance['add']();
    expect(navigate).toHaveBeenLastCalledWith(['/suppliers', 8]);
  });

  it('edits a supplier from its row, stays on the list and refreshes it', async () => {
    const list = vi.fn(() => of(page([ACME])));
    const { fixture, el, get, dialog, navigate } = setup(list, {}, { id: 5, name: 'Acme Foods' });
    await settle(fixture);
    (el.querySelector('[data-test="edit-supplier-5"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(get).toHaveBeenCalledWith(5);
    expect(dialog.open).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows "Import CSV" to owners and admins only', async () => {
    const shown = setup(vi.fn(() => of(page([ACME]))));
    await settle(shown.fixture);
    expect(shown.el.querySelector('[data-test="import-csv"]')?.getAttribute('href')).toContain('/import');

    TestBed.resetTestingModule();
    canManage = false;
    const hidden = setup(vi.fn(() => of(page([ACME]))));
    await settle(hidden.fixture);
    expect(hidden.el.querySelector('[data-test="import-csv"]')).toBeNull();
  });
});
