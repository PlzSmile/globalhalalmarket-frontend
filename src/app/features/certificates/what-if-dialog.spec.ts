import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { WhatIfDialog, turnsRedText } from './what-if-dialog';
import { ComplianceApi } from '../../core/api/compliance-api';
import { WhatIfResult } from '../../core/models/compliance';
import { settle } from '../../../testing/settle';

const ANSWER: WhatIfResult = {
  body: 'Halal Food Council',
  markets: [{ market: 'JAKIM', authority: 'JAKIM', turns_red: [{ id: 3, name: 'Chicken nuggets' }], stays_ok: [{ id: 4, name: 'Beef burger' }] }],
};

async function setup(answer: WhatIfResult) {
  const api = { whatIf: vi.fn(() => of(answer)) };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: MAT_DIALOG_DATA, useValue: { bodyId: 9, bodyName: 'Halal Food Council' } },
      { provide: MatDialogRef, useValue: { close: vi.fn() } },
      { provide: ComplianceApi, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(WhatIfDialog);
  await settle(fixture);
  await settle(fixture);
  return { api, el: fixture.nativeElement as HTMLElement };
}

describe('WhatIfDialog', () => {
  it('names the products that would turn red and the ones that stay fine', async () => {
    const { api, el } = await setup(ANSWER);

    expect(api.whatIf).toHaveBeenCalledWith(9);
    expect(el.textContent).toContain('This is only a what-if. Halal Food Council is still recognised by these lists today.');
    const market = el.querySelector('[data-test="whatif-market"]')?.textContent ?? '';
    expect(market).toContain('1 product would turn red');
    expect(market).toContain('Chicken nuggets');
    expect(el.querySelector('[data-test="whatif-ok"]')?.textContent).toContain('Beef burger');
  });

  it('says so when no product depends only on the certifier', async () => {
    const { el } = await setup({ body: 'Halal Food Council', markets: [] });

    expect(el.querySelector('[data-test="whatif-empty"]')?.textContent).toContain('None of your products depends only on Halal Food Council.');
  });

  it('counts in plain words', () => {
    expect(turnsRedText({ ...ANSWER.markets[0], turns_red: [] })).toBe('No product would turn red');
    expect(turnsRedText({ ...ANSWER.markets[0], turns_red: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }] })).toBe('2 products would turn red');
  });
});
