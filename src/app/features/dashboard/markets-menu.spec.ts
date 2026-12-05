import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { MarketsApi } from '../../core/api/markets-api';
import { MarketOption } from '../../core/models/markets';
import { settle } from '../../../testing/settle';
import { MarketsMenu } from './markets-menu';

const OPTIONS: MarketOption[] = [
  { code: 'BPJPH', market: 'Indonesia', market_slug: 'indonesia', authority: 'BPJPH', country_code: 'ID', data_note: null, selected: true },
  { code: 'JAKIM', market: 'Malaysia', market_slug: 'malaysia', authority: 'JAKIM', country_code: 'MY', data_note: null, selected: false },
];

function setup(markets: { code: string; market: string; authority: string }[], canManage = true) {
  const api = { choices: vi.fn(() => of({ markets: OPTIONS, allowed: null, plan: '' })), update: vi.fn(() => of(OPTIONS.map((o) => ({ ...o, selected: true })))) };
  TestBed.configureTestingModule({ providers: [{ provide: MarketsApi, useValue: api }] });
  const fixture = TestBed.createComponent(MarketsMenu);
  fixture.componentRef.setInput('markets', markets);
  fixture.componentRef.setInput('canManage', canManage);
  return { fixture, api, button: () => fixture.nativeElement.querySelector('[data-test="markets-menu"]') as HTMLButtonElement };
}

describe('MarketsMenu', () => {
  it('names one or two markets and counts more', async () => {
    const one = setup([{ code: 'BPJPH', market: 'Indonesia', authority: 'BPJPH' }]);
    await settle(one.fixture);
    expect(one.button().textContent).toContain('Indonesia');
    TestBed.resetTestingModule();

    const three = setup(['Indonesia', 'Malaysia', 'Qatar'].map((m) => ({ code: m, market: m, authority: m })));
    await settle(three.fixture);
    expect(three.button().textContent).toContain('3 markets');
  });

  it('opens a list of every market with checkboxes, then saves and tells the dashboard', async () => {
    const { fixture, api, button } = setup([{ code: 'BPJPH', market: 'Indonesia', authority: 'BPJPH' }]);
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    await settle(fixture);
    button().click();
    await settle(fixture);
    expect(api.choices).toHaveBeenCalled();
    const panel = document.querySelector('.markets-menu__body') as HTMLElement;
    expect(panel.textContent).toContain('Malaysia · JAKIM');
    expect(panel.querySelectorAll('mat-checkbox').length).toBe(2);
    (panel.querySelector('[data-test="save-markets"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(api.update).toHaveBeenCalledWith(['BPJPH']);
    expect(changed).toHaveBeenCalled();
  });

  it('is read-only for members', async () => {
    const { fixture, button } = setup([{ code: 'BPJPH', market: 'Indonesia', authority: 'BPJPH' }], false);
    await settle(fixture);
    button().click();
    await settle(fixture);
    const panel = document.querySelector('.markets-menu__body') as HTMLElement;
    expect(panel.querySelector('[data-test="save-markets"]')).toBeNull();
    expect(panel.textContent).toContain('Only owners and admins can change markets.');
  });
});
