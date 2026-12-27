import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ProductActionsCard } from './product-actions-card';
import { ActionsApi } from '../../core/api/actions-api';
import { ActionItem } from '../../core/models/actions';
import { settle } from '../../../testing/settle';
import { ACTION } from '../../../testing/action';

async function setup(actions: readonly ActionItem[]) {
  const api = { forProduct: vi.fn(() => of(actions)) };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: ActionsApi, useValue: api }, { provide: MatDialog, useValue: { open: vi.fn() } }],
  });
  const fixture = TestBed.createComponent(ProductActionsCard);
  fixture.componentRef.setInput('productId', 3);
  await settle(fixture);
  await settle(fixture);
  return { api, el: fixture.nativeElement as HTMLElement };
}

describe('ProductActionsCard', () => {
  it('shows the open action with owner, due date and note, and the closed count', async () => {
    const open = { ...ACTION, owner: { id: 2, name: 'Yusuf Malik' }, due_on: '2027-01-15', note: 'Asked the supplier' };
    const closed = { ...ACTION, id: 8, closed_at: '2026-12-01T09:00:00+00:00', closed_reason: 'fixed' as const, closed_label: 'Fixed' };
    const { api, el } = await setup([open, closed]);

    expect(api.forProduct).toHaveBeenCalledWith(3);
    const row = el.querySelector('[data-test="product-action-7"]')?.textContent ?? '';
    expect(row).toContain('JAKIM');
    expect(row).toContain('Yusuf Malik');
    expect(row).toContain('due 15 Jan 2027');
    expect(row).toContain('Asked the supplier');
    expect(el.textContent).toContain('Closed actions: 1');
  });

  it('says a shared reason once and offers Assign while nobody owns it (27 Dec 2026)', async () => {
    const a = { ...ACTION, reason: 'Gelatin · Acme: no approved certificate', owner: null };
    const { el } = await setup([a, { ...a, id: 9 }]);
    expect(el.textContent?.split('no approved certificate').length).toBe(2);
    expect(el.querySelector('[data-test="edit-product-action-9"]')?.textContent).toContain('Assign');
  });

  it('is hidden when the product never needed an action', async () => {
    const { el } = await setup([]);

    expect(el.querySelector('[data-test="product-actions"]')).toBeNull();
  });
});
