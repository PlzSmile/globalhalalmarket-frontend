import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ActionDialog } from './action-dialog';
import { ActionsApi } from '../../core/api/actions-api';
import { ActionItem } from '../../core/models/actions';
import { settle } from '../../../testing/settle';

export const ACTION: ActionItem = {
  id: 7, product: { id: 3, name: 'Chicken nuggets' }, market: { code: 'JAKIM', short_name: 'JAKIM' },
  status_at_open: 'red', worst_status: 'red', current_status: 'red', reason: 'No approved certificate for Gelatin',
  owner: null, due_on: null, overdue: false, note: null, opened_at: '2026-12-21T10:00:00+00:00',
  closed_at: null, closed_reason: null, closed_label: null,
};

async function setup(action: ActionItem = ACTION) {
  const api = {
    owners: vi.fn(() => of([{ id: 1, name: 'Amina Rahman' }, { id: 2, name: 'Yusuf Malik' }])),
    update: vi.fn((_id: number, changes: object) => of({ ...action, ...changes })),
  };
  const ref = { close: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: { action } },
      { provide: MatDialogRef, useValue: ref },
      { provide: ActionsApi, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(ActionDialog);
  await settle(fixture);
  return { api, ref, fixture, el: fixture.nativeElement as HTMLElement, cmp: fixture.componentInstance as unknown as ActionDialogInternals };
}

interface ActionDialogInternals {
  form: { controls: { owner: { setValue(v: number | null): void }; due: { setValue(v: Date | null): void }; note: { setValue(v: string): void } } };
  save(): Promise<void>;
}

describe('ActionDialog', () => {
  it('shows the product, market and reason', async () => {
    const { el } = await setup();

    expect(el.textContent).toContain('Chicken nuggets');
    expect(el.textContent).toContain('JAKIM');
    expect(el.textContent).toContain('No approved certificate for Gelatin');
  });

  it('saves the owner, due date and a trimmed note', async () => {
    const { api, ref, cmp, fixture } = await setup();
    cmp.form.controls.owner.setValue(2);
    cmp.form.controls.due.setValue(new Date(2027, 0, 15));
    cmp.form.controls.note.setValue('  Asked   the supplier ');
    await cmp.save();
    await settle(fixture);

    expect(api.update).toHaveBeenCalledWith(7, { owner_user_id: 2, due_on: '2027-01-15', note: 'Asked the supplier' });
    expect(ref.close).toHaveBeenCalled();
  });

  it('sends no owner and no note as null', async () => {
    const { api, cmp } = await setup({ ...ACTION, owner: { id: 2, name: 'Yusuf Malik' }, note: 'Old' });
    cmp.form.controls.owner.setValue(null);
    cmp.form.controls.note.setValue('   ');
    await cmp.save();

    expect(api.update).toHaveBeenCalledWith(7, { owner_user_id: null, note: null });
  });

  it('lets an overdue action get an owner without a new date', async () => {
    const { api, cmp } = await setup({ ...ACTION, due_on: '2026-12-01', overdue: true });
    cmp.form.controls.owner.setValue(1);
    await cmp.save();

    expect(api.update).toHaveBeenCalledWith(7, { owner_user_id: 1 });
  });

  it('refuses a date in the past', async () => {
    const { api, cmp } = await setup();
    cmp.form.controls.due.setValue(new Date(2020, 0, 1));
    await cmp.save();

    expect(api.update).not.toHaveBeenCalled();
  });
});
