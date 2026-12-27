import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SupplierQuestionnaire } from '../../core/models/questionnaires';
import { SupplierQuestionsCard } from './supplier-questions-card';

const ANSWERED: SupplierQuestionnaire = { id: 1, status: 'answered', asked_at: '2027-01-01T10:00:00Z', answered_at: '2027-01-04T10:00:00Z', questions: [
  { key: 'dedicated_line', text: 'Is this production line used only for halal products?', answer: 'yes', answer_label: 'Yes', check: false, comment: null },
  { key: 'cleaning_records', text: 'Do you keep written cleaning records?', answer: 'no', answer_label: 'No', check: true, comment: 'We start in February' },
  { key: 'cleaned_between', text: 'If the line is shared, is it fully cleaned before each halal run?', answer: 'na', answer_label: 'Does not apply', check: false, comment: null },
], requested_by: 'Aisha', ingredients: [{ id: 3, name: 'Chicken stock', received: true }, { id: 4, name: 'Chilli powder', received: false }],
  type: 'halal', other_types: [], certificates: [{ id: 50, name: 'Midlands Halal Board', type_label: 'Halal', status: 'pending', expires_on: '2027-03-12', created_at: '2027-01-04T10:00:00Z' }] };
const FOLLOWED: SupplierQuestionnaire = { ...ANSWERED, followed_up: { at: '2027-01-06T10:00:00Z', by: 'Amina Khan' } };
const open = (status: 'waiting' | 'not_answered'): SupplierQuestionnaire => ({ id: 2, status, asked_at: '2027-02-01T10:00:00Z', answered_at: null, questions: [], requested_by: null, ingredients: [], type: 'halal', other_types: [], certificates: [] });

function render(questionnaires: readonly SupplierQuestionnaire[]): HTMLElement {
  TestBed.resetTestingModule().configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(SupplierQuestionsCard);
  fixture.componentRef.setInput('supplierName', 'Acme Stocks');
  fixture.componentRef.setInput('questionnaires', questionnaires);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('SupplierQuestionsCard', () => {
  it('shows each answer and marks only No to check', () => {
    const rows = [...render([ANSWERED]).querySelectorAll('.answers li')].map((li) => li.textContent?.replace(/\s+/g, ' ').trim());
    expect(rows[0]).toContain('Yes');
    expect(rows[0]).not.toContain('Check');
    expect(rows[1]).toContain('No');
    expect(rows[1]).toContain('Check');
    expect(rows[1]).toContain('We start in February');
    expect(rows[2]).toContain('Does not apply');
    expect(rows[2]).not.toContain('Check');
  });

  it('shows the answers the customer wrote and marks the ones they want to check (26 Dec 2026)', () => {
    const row = render([{ ...ANSWERED, questions: [{ key: 'own_1', text: 'How is the line used?', answer: 'o2', answer_label: 'Shared with other goods', check: true, comment: null }] }]).querySelector('.answers li');
    expect(row?.textContent).toContain('Shared with other goods');
    expect(row?.textContent).toContain('Check');
  });

  it('says whose answers they are, for what, and links the certificate that came with them (Bilal, 25 Dec 2026)', () => {
    const el = render([ANSWERED]);
    const about = el.querySelector('[data-test="answers-about"]')?.textContent?.replace(/\s+/g, ' ');
    expect(el.textContent).toContain('Received from Supplier');
    expect(el.textContent).toContain('Acme Stocks');
    expect(el.textContent).not.toMatch(/question|answer/i); // Bilal: no such words on this card
    expect(about).toContain('1 Jan 2027 by Aisha');
    expect(about).toContain('Chicken stock');
    expect(about).toContain('Chilli powder');
    expect(about).toContain('received 4 Jan 2027, expires 12 Mar 2027');
    expect(about).toContain('Certificates received for 1 of 2 ingredients. Still missing: Chilli powder.');
    expect(about).toContain('Pending review');
    expect(el.querySelector('[data-test="answers-certificate"]')?.getAttribute('href')).toBe('/certificates/50');
    expect(render([{ ...ANSWERED, certificates: [] }]).textContent).toContain('None with this link yet');
  });

  it('says that another certificate type came than was asked for (Bilal, 26 Dec 2026)', () => {
    const el = render([{ ...ANSWERED, ingredients: [{ id: 3, name: 'Green chilli', received: false }], other_types: ['IFS Food'],
      certificates: [{ ...ANSWERED.certificates[0], type_label: 'IFS Food' }] }]);
    const about = el.querySelector('[data-test="answers-about"]')?.textContent?.replace(/\s+/g, ' ');
    expect(about).toContain('No halal certificate yet for: Green chilli. You asked for: halal. The supplier sent: IFS Food.');
    expect(about).toContain('IFS Food certificate');
  });

  it('opens the latest answers and folds earlier ones', () => {
    const sets = [...render([{ ...ANSWERED, id: 3, answered_at: '2027-03-01T10:00:00Z' }, ANSWERED]).querySelectorAll('details')];
    expect(sets.map((d) => d.open)).toEqual([true, false]);
    expect(sets[0].textContent).toContain('Received 1 Mar 2027');
  });

  it('says when the newest request still waits, above the earlier answers', () => {
    const el = render([open('waiting'), ANSWERED]);
    expect(el.querySelector('[data-test="questions-state"]')?.textContent).toContain('Waiting for the supplier to reply.');
    expect(el.querySelectorAll('details')).toHaveLength(1);
    expect(render([open('not_answered')]).textContent).toContain('The link closed without a reply.');
    expect(render([ANSWERED, open('not_answered')]).querySelector('[data-test="questions-state"]')).toBeNull();
  });

  it('says who followed up the answers', () => {
    expect(render([FOLLOWED]).querySelector('[data-test="followed-up"]')?.textContent).toContain('Followed up 6 Jan 2027 by Amina Khan');
    expect(render([FOLLOWED]).querySelector('[data-test="edit-note"]')?.textContent).toContain('Add comment');
    const noted = render([{ ...FOLLOWED, followed_up: { ...FOLLOWED.followed_up!, note: 'Records start in February' } }]);
    expect(noted.querySelector('[data-test="followed-up"]')?.textContent).toContain('Records start in February');
    expect(noted.querySelector('[data-test="edit-note"]')?.textContent).toContain('Edit comment');
    const waiting = render([ANSWERED]);
    expect(waiting.querySelector('[data-test="followed-up"]')).toBeNull();
    expect(waiting.querySelector('[data-test="to-follow-up"]')?.textContent).toContain('1 point to check with the supplier');
    expect(render([{ ...ANSWERED, questions: [ANSWERED.questions[0]] }]).querySelector('[data-test="to-follow-up"]')).toBeNull();
  });
});
