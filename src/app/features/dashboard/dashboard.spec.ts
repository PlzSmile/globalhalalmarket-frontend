import { ActionsApi } from '../../core/api/actions-api';
import { DashboardLayoutApi } from '../../core/api/dashboard-layout-api';
import { SectionPlace } from './layout';
import { ActionSummary } from '../../core/models/actions';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { Dashboard } from './dashboard';
import { DashboardApi } from '../../core/api/dashboard-api';
import { ComplianceApi } from '../../core/api/compliance-api';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { AuthService } from '../../core/auth/auth.service';
import { DashboardData } from '../../core/models/dashboard';
import { settle } from '../../../testing/settle';
import { By } from '@angular/platform-browser';
import { ComplianceMatrix } from '../compliance/compliance-matrix';

const NEW_COMPANY: DashboardData = {
  markets: [],
  onboarding: { steps: [
    { key: 'markets', status: 'todo' }, { key: 'team', status: 'todo' },
    { key: 'products', status: 'coming_soon' }, { key: 'suppliers', status: 'coming_soon' }, { key: 'certificates', status: 'coming_soon' },
  ] },
  product_count: 0,
  compliance: { computed_at: null, summary: { overall: { green: 0, amber: 0, red: 0 }, markets: [] }, upcoming_expiries: [] },
  trends: { weeks: [], products: [], overall: { green: [], amber: [], red: [] } },
  certificates: { valid: 0, expiring: 0, expired: 0, pending: 0 },
  latest_changes: [],
};

const WITH_MARKETS: DashboardData = {
  ...NEW_COMPANY,
  markets: [{ code: 'JAKIM', market: 'Malaysia', authority: 'JAKIM', country_code: 'MY' }],
  onboarding: { steps: NEW_COMPANY.onboarding.steps.map((s) => (s.key === 'markets' ? { ...s, status: 'done' as const } : s)) },
};

const WITH_RESULTS: DashboardData = {
  ...WITH_MARKETS,
  product_count: 2,
  compliance: {
    computed_at: '2026-09-30T10:12:00',
    summary: { overall: { green: 1, amber: 0, red: 1 }, markets: [{ code: 'JAKIM', green: 1, amber: 0, red: 1 }] },
    upcoming_expiries: [
      { kind: 'certificate', date: '2026-10-13', days_left: 13, certificate_id: 9, supplier: 'Acme Gelatin', body: 'Halal Food Council', products: 2 },
      { kind: 'recognition', date: '2026-11-02', days_left: 33, body: 'Halal Food Council', authority: 'MoIAT', products: 1 },
    ],
  },
  trends: {
    weeks: ['2026-07-15', '2026-07-22', '2026-07-29', '2026-08-05', '2026-08-12', '2026-08-19', '2026-08-26', '2026-09-02', '2026-09-09', '2026-09-16', '2026-09-23', '2026-09-30'],
    products: [0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2],
    overall: { green: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1], amber: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], red: [0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 1, 1] },
  },
  certificates: { valid: 3, expiring: 1, expired: 0, pending: 2 },
  latest_changes: [
    { id: 5, product_id: 1, product: 'Beef sausage', market: 'JAKIM', status: 'green', reason: null, changed_at: '2026-09-29T09:15:00' },
    { id: 4, product_id: 2, product: 'Chicken pie', market: 'JAKIM', status: 'red', reason: 'No certificate for Gelatin', changed_at: '2026-09-20T08:00:00' },
  ],
};

function setup(get: ReturnType<typeof vi.fn>, afterClosed: unknown = undefined, canManage = true) {
  const snackBar = { open: vi.fn() };
  const dialog = { open: vi.fn(() => ({ afterClosed: () => of(afterClosed) })) };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: DashboardApi, useValue: { get } },
      { provide: ActionsApi, useValue: { summary: vi.fn(() => of(actionSummary)) } },
      { provide: DashboardLayoutApi, useValue: layoutApi },
      { provide: ComplianceApi, useValue: { products: vi.fn(() => of({ data: [], meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 } })) } },
      { provide: SuppliersApi, useValue: { search: vi.fn(() => of([])), get: vi.fn() } },
      { provide: AuthService, useValue: { canManageTeam: () => canManage } },
      { provide: MatDialog, useValue: dialog },
      { provide: MatSnackBar, useValue: snackBar },
    ],
  });
  const fixture = TestBed.createComponent(Dashboard);
  return { fixture, dialog, snackBar, el: fixture.nativeElement as HTMLElement };
}

let actionSummary: ActionSummary = { open: 0, overdue: 0, mine: 0 };
let savedLayout: SectionPlace[] | null = null;
const layoutApi = {
  get: vi.fn(() => of(savedLayout)),
  save: vi.fn((l: SectionPlace[]) => of(l)),
  reset: vi.fn(() => of(undefined)),
};
const sectionOrder = (el: HTMLElement) => [...el.querySelectorAll('.board__item')].map((x) => x.getAttribute('data-test'));

describe('Dashboard', () => {
  beforeEach(() => {
    actionSummary = { open: 0, overdue: 0, mine: 0 };
    savedLayout = null;
    vi.clearAllMocks();
  });

  describe('editing the layout (22 Dec 2026)', () => {
    it('shows the person\'s saved order and leaves hidden sections out', async () => {
      savedLayout = [{ id: 'matrix', size: 'full', hidden: false }, { id: 'kpis', size: 'half', hidden: false }, { id: 'changes', size: 'half', hidden: true }];
      const { fixture, el } = setup(vi.fn(() => of(WITH_RESULTS)));
      await settle(fixture);
      expect(sectionOrder(el).slice(0, 2)).toEqual(['section-matrix', 'section-kpis']);
      expect(el.querySelector('[data-test="section-changes"]')).toBeNull();
      expect(el.querySelector('[data-test="latest-changes"]')).toBeNull();
    });

    it('the pencil opens edit mode; arrows, width and remove save the new layout', async () => {
      const { fixture, el } = setup(vi.fn(() => of(WITH_RESULTS)));
      await settle(fixture);
      expect(el.querySelector('[data-test="edit-bar"]')).toBeNull();
      (el.querySelector('[data-test="edit-dashboard"]') as HTMLButtonElement).click();
      await settle(fixture);
      expect(el.querySelector('[data-test="edit-bar"]')).not.toBeNull();

      (el.querySelector('[data-test="down-kpis"]') as HTMLButtonElement).click();
      await settle(fixture);
      expect(sectionOrder(el).slice(0, 2)).toEqual(['section-actions', 'section-kpis']);
      expect(layoutApi.save).toHaveBeenLastCalledWith(expect.arrayContaining([{ id: 'kpis', size: 'full', hidden: false }]));

      (el.querySelector('[data-test="width-matrix"]') as HTMLButtonElement).click();
      await settle(fixture);
      expect(el.querySelector('[data-test="section-matrix"]')?.classList).not.toContain('board__item--full');

      (el.querySelector('[data-test="hide-expiring"]') as HTMLButtonElement).click();
      await settle(fixture);
      expect(el.querySelector('[data-test="section-expiring"]')).toBeNull();
      const last = layoutApi.save.mock.calls.at(-1)![0] as SectionPlace[];
      expect(last.find((x) => x.id === 'expiring')?.hidden).toBe(true);
    });

    it('Reset brings back the standard layout', async () => {
      savedLayout = [{ id: 'matrix', size: 'half', hidden: false }];
      const { fixture, el } = setup(vi.fn(() => of(WITH_RESULTS)));
      await settle(fixture);
      (el.querySelector('[data-test="edit-dashboard"]') as HTMLButtonElement).click();
      await settle(fixture);
      (el.querySelector('[data-test="reset-layout"]') as HTMLButtonElement).click();
      await settle(fixture);
      expect(layoutApi.reset).toHaveBeenCalled();
      expect(sectionOrder(el)[0]).toBe('section-kpis');
    });

    it('says so when the layout cannot be saved', async () => {
      layoutApi.save.mockReturnValueOnce(throwError(() => new Error('offline')) as never);
      const { fixture, el, snackBar } = setup(vi.fn(() => of(WITH_RESULTS)));
      await settle(fixture);
      (el.querySelector('[data-test="edit-dashboard"]') as HTMLButtonElement).click();
      await settle(fixture);
      (el.querySelector('[data-test="down-kpis"]') as HTMLButtonElement).click();
      await settle(fixture);
      expect(snackBar.open).toHaveBeenCalledWith(expect.stringContaining("couldn't save your dashboard layout"), 'Close', expect.anything());
    });
  });

  it('shows the open actions tile with the overdue count', async () => {
    actionSummary = { open: 4, overdue: 1, mine: 2 };
    const { fixture, el } = setup(vi.fn(() => of(WITH_RESULTS)));
    await settle(fixture);
    expect(el.querySelector('[data-test="actions-tile"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Open actions: 4 (1 overdue)');
  });

  it('hides the actions tile when nothing is open', async () => {
    const { fixture, el } = setup(vi.fn(() => of(WITH_RESULTS)));
    await settle(fixture);
    expect(el.querySelector('[data-test="actions-tile"]')).toBeNull();
  });

  it('shows a progress bar while loading, then the data', async () => {
    const response = new Subject<DashboardData>();
    const { fixture, el } = setup(vi.fn(() => response.asObservable()));
    fixture.detectChanges();
    expect(el.querySelector('hs-skeleton')).not.toBeNull();
    response.next(NEW_COMPANY);
    response.complete();
    await settle(fixture);
    expect(el.querySelector('hs-skeleton')).toBeNull();
    expect(el.textContent).toContain('Getting started');
  });

  it('shows an error with Try again, which reloads', async () => {
    const get = vi.fn().mockReturnValueOnce(throwError(() => new Error('down'))).mockReturnValue(of(NEW_COMPANY));
    const { fixture, el } = setup(get);
    await settle(fixture);
    expect(el.textContent).toContain("We couldn't load your dashboard.");
    (el.querySelector('[data-test="retry"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(get).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('Getting started');
  });

  it('shows no sample data: chosen markets in the header dropdown and the empty state', async () => {
    const { fixture, el } = setup(vi.fn(() => of(WITH_MARKETS)));
    await settle(fixture);
    expect(el.textContent).not.toContain('Chicken sausage');
    expect(el.querySelector('[data-test="markets-menu"]')?.textContent).toContain('Malaysia');
    expect(el.querySelector('hs-onboarding-card')?.textContent).toContain('Add your products');
  });

  it('says so when no markets are chosen yet', async () => {
    const { fixture, el } = setup(vi.fn(() => of(NEW_COMPANY)));
    await settle(fixture);
    expect(el.querySelector('[data-test="markets-menu"]')?.textContent).toContain('Choose markets');
  });

  it('hides Getting started once every step is done', async () => {
    const allDone: DashboardData = { ...WITH_MARKETS, onboarding: { steps: NEW_COMPANY.onboarding.steps.map((s) => ({ ...s, status: 'done' as const })) } };
    const { fixture, el } = setup(vi.fn(() => of(allDone)));
    await settle(fixture);
    expect(el.textContent).not.toContain('Getting started');
  });

  it('reloads and confirms after markets are saved in the dialog', async () => {
    const get = vi.fn(() => of(NEW_COMPANY));
    const { fixture, dialog, snackBar } = setup(get, [{ code: 'JAKIM' }]);
    await settle(fixture);
    await fixture.componentInstance.chooseMarkets();
    expect(dialog.open).toHaveBeenCalled();
    expect(snackBar.open).toHaveBeenCalledWith('Markets saved.', 'Close', { duration: 4000 });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('does nothing when the dialog is cancelled', async () => {
    const get = vi.fn(() => of(NEW_COMPANY));
    const { fixture, snackBar } = setup(get, undefined);
    await settle(fixture);
    await fixture.componentInstance.chooseMarkets();
    expect(snackBar.open).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('members see their markets in the dropdown but cannot change them', async () => {
    const { fixture, el } = setup(vi.fn(() => of(WITH_MARKETS)), undefined, false);
    await settle(fixture);
    expect(el.querySelector('[data-test="markets-menu"]')?.getAttribute('aria-label')).toContain('See markets');
  });

  it('shows the summary, the expiries and the updated time', async () => {
    const { fixture, el } = setup(vi.fn(() => of(WITH_RESULTS)));
    await settle(fixture);
    expect(el.querySelector('[data-test="updated"]')?.textContent).toContain('Updated 30 Sep 2026, 10:12');
    expect(el.querySelector('[data-test="count-all-red"]')?.textContent).toContain('1');
    // 13 Nov 2026: the totals count each product once; the table says it counts per market.
    expect(el.querySelector('[data-test="count-all-red"]')?.textContent).not.toContain('worst market');
    expect(el.querySelector('[data-test="per-market-note"]')?.textContent).toContain('Counted for each market');
    expect(el.textContent).toContain('13 Oct 2026 · 13 days');
    expect(el.textContent).toContain('Acme Gelatin: Halal Food Council certificate');
    expect(el.textContent).toContain('Halal Food Council: MoIAT recognition');
    expect(el.querySelector('hs-compliance-matrix')).not.toBeNull();
  });

  it('a summary number filters the matrix through the URL', async () => {
    const { fixture, el } = setup(vi.fn(() => of(WITH_RESULTS)));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await settle(fixture);
    (el.querySelector('[data-test="count-JAKIM-red"]') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { market: 'JAKIM', status: 'red', page: null }, queryParamsHandling: 'merge' }));
  });

  it('keeps the data and says so when the refresh after saving markets fails', async () => {
    const get = vi.fn().mockReturnValueOnce(of(NEW_COMPANY)).mockReturnValueOnce(throwError(() => new Error('offline')));
    const { fixture, snackBar, el } = setup(get, [{ code: 'JAKIM' }]);
    await settle(fixture);

    await fixture.componentInstance.chooseMarkets();
    await settle(fixture);

    expect(el.querySelector('[data-test="retry"]')).toBeNull();
    expect(snackBar.open).toHaveBeenCalledWith('Saved, but the dashboard could not be refreshed. Reload the page to see the latest numbers.', 'Close', { duration: 6000 });
  });

  it('refreshes the summary when a decision in the matrix changed the results', async () => {
    const get = vi.fn(() => of(WITH_RESULTS));
    const { fixture } = setup(get);
    await settle(fixture);

    fixture.debugElement.query(By.directive(ComplianceMatrix)).componentInstance.changed.emit();
    await settle(fixture);

    expect(get).toHaveBeenCalledTimes(2);
  });

  it('shows the four numbers with 12-week lines, certificates by state and the latest changes', async () => {
    const { fixture, el } = setup(vi.fn(() => of(WITH_RESULTS)));
    fixture.detectChanges();
    await settle(fixture);
    expect(el.querySelector('[data-test="kpi-products"]')?.textContent?.trim()).toBe('2');
    expect(el.querySelectorAll('.kpis hs-sparkline').length).toBe(4);
    expect(el.querySelector('[data-test="count-all-green"]')?.textContent).toContain('▲ 1 more in 12 weeks');
    expect(el.querySelector('[data-test="count-all-amber"]')?.textContent).toContain('No change in 12 weeks');
    const bars = Array.from(el.querySelectorAll('[data-test="certificate-bars"] li')).map((li) => `${li.querySelector('.bar__label')?.textContent?.trim()} ${li.querySelector('.bar__value')?.textContent?.trim()}`);
    expect(bars).toEqual(['Valid 3', 'Expiring in 60 days 1', 'Expired 0', 'Waiting for review 2']);
    expect(el.querySelector('hs-area-chart [role="img"]')?.getAttribute('aria-label')).toContain('0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1');
    const changes = el.querySelectorAll('[data-test="latest-changes"] li');
    expect(changes.length).toBe(2);
    expect(changes[0].textContent).toContain('Now compliant');
    expect(changes[1].textContent).toContain('No certificate for Gelatin');
    expect(changes[1].textContent).toContain('Chicken pie · Malaysia');
  });
});
