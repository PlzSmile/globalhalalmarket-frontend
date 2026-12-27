import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { FollowUpRow, SupplierQuestionnaire } from '../../core/models/questionnaires';
import { settle } from '../../../testing/settle';
import { FollowUps } from './follow-ups';

const set = (id: number, answered: string, points: number): SupplierQuestionnaire => ({ id, status: 'answered', asked_at: null, answered_at: answered, requested_by: null, ingredients: [], type: 'halal', other_types: [], certificates: [],
  questions: [{ key: 'ok', text: 'Trained staff?', answer: 'yes', answer_label: 'Yes', check: false, comment: null },
    ...Array.from({ length: points }, (_, i) => ({ key: `q${i}`, text: `Point ${id}.${i}?`, answer: 'no', answer_label: 'No', check: true, comment: null }))] });
const TODO: FollowUpRow = { supplier: { id: 5, name: 'Acme Stocks', archived: false }, sets: [set(22, '2026-12-20T10:00:00+00:00', 2), set(21, '2026-12-10T10:00:00+00:00', 1)] };
const DONE: FollowUpRow = { supplier: TODO.supplier, sets: [{ ...set(20, '2026-12-01T10:00:00+00:00', 1), followed_up: { at: '2026-12-05T10:00:00Z', by: 'Amina Khan', note: 'Records start in February' } }] };
const page = (data: readonly FollowUpRow[]) => ({ data, meta: { current_page: 1, last_page: 1, per_page: 25, total: data.length } });

function setup(list: (state: string, page: number) => unknown, query: Record<string, string> = {}) {
  const followUps = vi.fn(list);
  const dialog = { open: vi.fn(() => ({ afterClosed: () => of(true) })) };
  const snackBar = { open: vi.fn() };
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SuppliersApi, useValue: { followUps } }, { provide: MatDialog, useValue: dialog },
    { provide: MatSnackBar, useValue: snackBar }, { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } }] });
  const fixture = TestBed.createComponent(FollowUps);
  const el = fixture.nativeElement as HTMLElement;
  const data = () => (dialog.open.mock.calls.at(-1) as unknown as [unknown, { data: unknown }])[1].data;
  return { fixture, el, followUps, dialog, data, snackBar };
}

describe('FollowUps', () => {
  it('lists what to check per supplier and follows up everything of the row', async () => {
    const { fixture, el, followUps, data } = setup(() => of(page([TODO])));
    await settle(fixture);
    expect(followUps).toHaveBeenCalledWith('todo', 1);
    const row = el.querySelector('[data-test="follow-up-row"]') as HTMLElement;
    expect(row.querySelector('[data-test="supplier-link"]')?.getAttribute('href')).toBe('/suppliers/5');
    expect(row.textContent).toContain('Point 22.0?');
    expect(row.textContent).toContain('and 1 more');
    expect(row.textContent).not.toContain('Trained staff?');
    expect(row.textContent).toContain('20 Dec 2026');
    (el.querySelector('[data-test="follow-up-5"]') as HTMLButtonElement).click();
    expect(data()).toEqual({ supplier: TODO.supplier, sets: TODO.sets, mark: { requestIds: [22, 21], until: '2026-12-20T10:00:00+00:00' } });
    await settle(fixture);
    expect(followUps).toHaveBeenCalledTimes(2); // saved: read again
  });

  it('shows who did it, when and the comment under Done, and edits the comment', async () => {
    const { fixture, el, followUps, data } = setup(() => of(page([DONE])), { tab: 'done' });
    await settle(fixture);
    expect(followUps).toHaveBeenCalledWith('done', 1);
    const text = el.querySelector('[data-test="follow-up-row"]')?.textContent;
    expect(text).toContain('Records start in February');
    expect(text).toContain('5 Dec 2026 by Amina Khan');
    (el.querySelector('[data-test="edit-note-20"]') as HTMLButtonElement).click();
    expect(data()).toEqual({ supplier: DONE.supplier, sets: DONE.sets, mark: null });
  });

  it('has no link or button for an archived supplier', async () => {
    const { fixture, el } = setup(() => of(page([{ ...DONE, supplier: { ...DONE.supplier, archived: true } }])), { tab: 'done' });
    await settle(fixture);
    expect(el.querySelector('[data-test="supplier-link"], [data-test="edit-note-20"]')).toBeNull();
    expect(el.textContent).toContain('(archived)');
  });

  it('says when there is nothing, and offers to try again after an error', async () => {
    const empty = setup(() => of(page([])));
    await settle(empty.fixture);
    expect(empty.el.textContent).toContain('Nothing to follow up');
    TestBed.resetTestingModule();
    const failed = setup(() => throwError(() => new Error('down')));
    await settle(failed.fixture);
    expect(failed.el.querySelector('[data-test="retry"]')).not.toBeNull();
  });
});
