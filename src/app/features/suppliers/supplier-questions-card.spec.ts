import { TestBed } from '@angular/core/testing';
import { SupplierQuestionnaire } from '../../core/models/questionnaires';
import { SupplierQuestionsCard } from './supplier-questions-card';

const ANSWERED: SupplierQuestionnaire = { id: 1, status: 'answered', asked_at: '2027-01-01T10:00:00Z', answered_at: '2027-01-04T10:00:00Z', questions: [
  { key: 'dedicated_line', text: 'Is this production line used only for halal products?', answer: 'yes', comment: null },
  { key: 'cleaning_records', text: 'Do you keep written cleaning records?', answer: 'no', comment: 'We start in February' },
  { key: 'cleaned_between', text: 'If the line is shared, is it fully cleaned before each halal run?', answer: 'na', comment: null },
] };
const open = (status: 'waiting' | 'not_answered'): SupplierQuestionnaire => ({ id: 2, status, asked_at: '2027-02-01T10:00:00Z', answered_at: null, questions: [] });

function render(questionnaires: readonly SupplierQuestionnaire[]): HTMLElement {
  const fixture = TestBed.createComponent(SupplierQuestionsCard);
  fixture.componentRef.setInput('questionnaires', questionnaires);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('SupplierQuestionsCard', () => {
  it('shows each answer and marks only No to check', () => {
    const rows = [...render([ANSWERED]).querySelectorAll('li')].map((li) => li.textContent?.replace(/\s+/g, ' ').trim());
    expect(rows[0]).toContain('Yes');
    expect(rows[0]).not.toContain('Check');
    expect(rows[1]).toContain('No');
    expect(rows[1]).toContain('Check');
    expect(rows[1]).toContain('We start in February');
    expect(rows[2]).toContain('Does not apply');
    expect(rows[2]).not.toContain('Check');
  });

  it('opens the latest answers and folds earlier ones', () => {
    const sets = [...render([{ ...ANSWERED, id: 3, answered_at: '2027-03-01T10:00:00Z' }, ANSWERED]).querySelectorAll('details')];
    expect(sets.map((d) => d.open)).toEqual([true, false]);
    expect(sets[0].textContent).toContain('Answered 1 Mar 2027');
  });

  it('says when the newest request still waits, above the earlier answers', () => {
    const el = render([open('waiting'), ANSWERED]);
    expect(el.querySelector('[data-test="questions-state"]')?.textContent).toContain('Waiting for the supplier to answer.');
    expect(el.querySelectorAll('details')).toHaveLength(1);
    expect(render([open('not_answered')]).textContent).toContain('The link closed without answers.');
    expect(render([ANSWERED, open('not_answered')]).querySelector('[data-test="questions-state"]')).toBeNull();
  });
});
