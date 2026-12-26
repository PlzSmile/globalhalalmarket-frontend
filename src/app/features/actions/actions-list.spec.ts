import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, of } from 'rxjs';
import { vi } from 'vitest';
import { ActionsList } from './actions-list';
import { ActionsApi } from '../../core/api/actions-api';
import { MarketsApi } from '../../core/api/markets-api';
import { ActionItem } from '../../core/models/actions';
import { settle } from '../../../testing/settle';
import { ACTION } from '../../../testing/action';

const page = (data: readonly ActionItem[]) => ({ data, meta: { current_page: 1, last_page: 1, per_page: 25, total: data.length } });

async function setup(params: Record<string, string> = {}, data: readonly ActionItem[] = [ACTION]) {
  const api = {
    list: vi.fn(() => of(page(data))),
    get: vi.fn(() => of(ACTION)),
  };
  const dialog = { open: vi.fn(() => ({ afterClosed: () => of(undefined) })) };
  const query = new BehaviorSubject(convertToParamMap(params));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActionsApi, useValue: api },
      { provide: MarketsApi, useValue: { list: () => of([
        { code: 'JAKIM', market: 'Malaysia', market_slug: 'malaysia', authority: 'JAKIM', country_code: 'MY', data_note: null, selected: true },
        { code: 'MOIAT', market: 'UAE', market_slug: 'uae', authority: 'MoIAT', country_code: 'AE', data_note: null, selected: false },
      ]) } },
      { provide: MatDialog, useValue: dialog },
      { provide: ActivatedRoute, useValue: { queryParamMap: query.asObservable(), snapshot: { queryParamMap: convertToParamMap(params) } } },
    ],
  });
  const fixture = TestBed.createComponent(ActionsList);
  await settle(fixture);
  await settle(fixture);
  return { api, dialog, fixture, el: fixture.nativeElement as HTMLElement };
}

const click = (el: HTMLElement, test: string) => {
  const chip = el.querySelector(`[data-test="${test}"]`) as HTMLElement;
  ((chip.querySelector('button') as HTMLElement | null) ?? chip).click();
};

describe('ActionsList', () => {
  it('lists open actions with product, market, reason and owner', async () => {
    const { api, el } = await setup();

    expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ state: 'open' }));
    const row = el.querySelector('[data-test="action-row"]')?.textContent ?? '';
    expect(row).toContain('Chicken nuggets');
    expect(row).toContain('JAKIM');
    expect(row).toContain('No approved certificate for Gelatin');
    expect(row).toContain('No owner');
  });

  it('filters mine, no owner and overdue', async () => {
    const { api, el, fixture } = await setup();

    click(el, 'filter-mine'); await settle(fixture);
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ owner: 'me' }));
    click(el, 'filter-none'); await settle(fixture);
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ owner: 'none' }));
    click(el, 'filter-overdue'); await settle(fixture);
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ overdue: true }));
  });

  it('filters by one of the company markets', async () => {
    const { api, fixture } = await setup();
    const cmp = fixture.componentInstance as unknown as { markets(): readonly { code: string }[]; setMarket(code: string | null): void };

    expect(cmp.markets().map((m) => m.code)).toEqual(['JAKIM']);
    cmp.setMarket('JAKIM'); await settle(fixture);
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ market: 'JAKIM' }));
  });

  it('shows closed actions with the date they were fixed', async () => {
    const closed = { ...ACTION, closed_at: '2026-12-22T09:00:00+00:00', closed_reason: 'fixed' as const, closed_label: 'Fixed', current_status: null };
    const { api, el, fixture } = await setup({}, [closed]);

    click(el, 'tab-closed'); await settle(fixture);
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'closed' }));
    expect(el.querySelector('[data-test="action-row"]')?.textContent).toContain('Fixed on 22 Dec 2026');
  });

  it('opens the dialog for ?action=7', async () => {
    const { api, dialog } = await setup({ action: '7' });

    expect(api.get).toHaveBeenCalledWith(7);
    expect(dialog.open).toHaveBeenCalled();
  });

  it('says so when there are no open actions', async () => {
    const { el } = await setup({}, []);

    expect(el.textContent).toContain('No open actions. Every product is green in every market.');
  });
});
