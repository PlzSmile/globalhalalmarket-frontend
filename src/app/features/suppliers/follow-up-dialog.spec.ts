import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { SupplierQuestionnaire } from '../../core/models/questionnaires';
import { settle } from '../../../testing/settle';
import { FollowUpDialog, FollowUpDialogData } from './follow-up-dialog';

const SET: SupplierQuestionnaire = { id: 21, status: 'answered', asked_at: '2026-12-19T10:00:00Z', answered_at: '2026-12-20T10:00:00Z', questions: [
  { key: 'a', text: 'Is the line only for halal?', answer: 'yes', answer_label: 'Yes', check: false, comment: null },
  { key: 'b', text: 'Do you keep cleaning records?', answer: 'no', answer_label: 'No', check: true, comment: 'From February' },
], requested_by: null, ingredients: [], type: 'halal', other_types: [], certificates: [] };

function setup(data: Partial<FollowUpDialogData> = {}, api: Record<string, unknown> = {}) {
  const suppliers = { followUp: vi.fn(() => of({})), saveFollowUpNote: vi.fn(() => of(undefined)), ...api };
  const ref = { close: vi.fn() };
  TestBed.configureTestingModule({ providers: [
    { provide: MAT_DIALOG_DATA, useValue: { supplier: { id: 5, name: 'Acme Stocks' }, sets: [SET], mark: { requestIds: [21], until: '2026-12-20T10:00:00Z' }, ...data } },
    { provide: MatDialogRef, useValue: ref }, { provide: SuppliersApi, useValue: suppliers },
  ] });
  const fixture = TestBed.createComponent(FollowUpDialog);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const note = el.querySelector('[data-test="follow-up-note"]') as HTMLTextAreaElement;
  const save = async (text: string): Promise<void> => {
    note.value = text;
    note.dispatchEvent(new Event('input'));
    (el.querySelector('[data-test="save-follow-up"]') as HTMLButtonElement).click();
    await settle(fixture);
  };
  return { el, note, save, suppliers, ref };
}

describe('FollowUpDialog', () => {
  it('shows only the points to check and saves them with the comment', async () => {
    const { el, save, suppliers, ref } = setup();
    const points = [...el.querySelectorAll('[data-test="follow-up-points"] li')].map((li) => li.textContent);
    expect(points).toHaveLength(1);
    expect(points[0]).toContain('Do you keep cleaning records?');
    expect(points[0]).toContain('From February');
    expect(el.textContent).toContain('Only your team sees this');
    await save('  Agreed by phone ');
    expect(suppliers.followUp).toHaveBeenCalledWith(5, [21], '2026-12-20T10:00:00Z', 'Agreed by phone');
    expect(ref.close).toHaveBeenCalledWith(true);
  });

  it('needs no comment, and keeps the typed one when saving fails', async () => {
    const first = setup();
    await first.save('   ');
    expect(first.suppliers.followUp).toHaveBeenCalledWith(5, [21], '2026-12-20T10:00:00Z', null);
    TestBed.resetTestingModule();
    const failed = setup({}, { followUp: vi.fn(() => throwError(() => new Error('down'))) });
    await failed.save('Agreed');
    expect(failed.ref.close).not.toHaveBeenCalled();
    expect(failed.el.querySelector('[role="alert"]')).not.toBeNull();
    expect(failed.note.value).toBe('Agreed');
  });

  it('changes only the comment afterwards', async () => {
    const { note, save, suppliers } = setup({ mark: null, sets: [{ ...SET, followed_up: { at: '2026-12-21T10:00:00Z', by: 'Amina Khan', note: 'Old' } }] });
    expect(note.value).toBe('Old');
    await save('New');
    expect(suppliers.saveFollowUpNote).toHaveBeenCalledWith(5, 21, 'New');
    expect(suppliers.followUp).not.toHaveBeenCalled();
  });
});
