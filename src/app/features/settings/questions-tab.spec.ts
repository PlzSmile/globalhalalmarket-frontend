import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { MatIconRegistry } from '@angular/material/icon';
import { FakeMatIconRegistry } from '@angular/material/icon/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { QuestionsTab } from './questions-tab';
import { UploadRequestsApi } from '../../core/api/upload-requests-api';
import { QuestionDraft } from '../../core/models/questionnaires';
import { settle } from '../../../testing/settle';

const OPTIONS = [{ label: 'Yes', check: false }, { label: 'No', check: true }];
const STANDARD: QuestionDraft[] = [{ key: 'dedicated_line', text: 'Is this line only for halal?', ask: true, options: OPTIONS }];

async function setup(save = vi.fn((questions: readonly QuestionDraft[]) => of({ questions, standard: STANDARD })), load = () => of({ questions: STANDARD, standard: STANDARD })) {
  const snackBar = { open: vi.fn() };
  TestBed.configureTestingModule({ providers: [
    { provide: UploadRequestsApi, useValue: { halalQuestions: load, saveHalalQuestions: save } },
    { provide: MatSnackBar, useValue: snackBar }, { provide: MatIconRegistry, useClass: FakeMatIconRegistry },
  ] });
  const fixture = TestBed.createComponent(QuestionsTab);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  const click = async (name: string): Promise<void> => {
    el.querySelector<HTMLButtonElement>(`[data-test="${name}"]`)?.click();
    await settle(fixture);
  };
  const type = async (box: HTMLInputElement, text: string): Promise<void> => {
    box.value = text;
    box.dispatchEvent(new Event('input'));
    await settle(fixture);
  };
  return { el, save, snackBar, click, type, answers: () => [...el.querySelectorAll<HTMLInputElement>('.answers__text input')] };
}

describe('QuestionsTab', () => {
  it('starts with the standard questions and answers', async () => {
    const { el } = await setup();
    expect(el.textContent).toContain('Answers: Yes, No (Check)');
    expect(el.querySelector('[data-test="standard-questions"]')).toBeNull();
  });

  it('changes, adds and removes answers and saves them', async () => {
    const { el, save, snackBar, click, type, answers } = await setup();
    await click('edit-answers-0');
    expect(el.querySelector('[data-test="remove-answer-0"]')).toBeNull(); // two answers always stay
    await type(answers()[0], 'Only halal');
    await click('add-answer');
    await click('save-questions');
    expect(el.textContent).toContain('Question 1: write the answer, or remove it.');
    await type(answers()[2], 'only HALAL');
    await click('save-questions');
    expect(el.textContent).toContain('Question 1: two answers are the same.');
    expect(save).not.toHaveBeenCalled();

    await type(answers()[2], 'Shared');
    await click('remove-answer-1');
    await click('save-questions');
    expect(save).toHaveBeenCalledWith([{ ...STANDARD[0], options: [{ label: 'Only halal', check: false }, { label: 'Shared', check: false }] }]);
    expect(snackBar.open).toHaveBeenCalledWith('Questions saved.', 'Close', expect.anything());

    await click('standard-questions');
    expect(el.textContent).toContain('Answers: Yes, No (Check)');
  });

  it('says why saving or loading failed', async () => {
    const failed = await setup(vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))) as never);
    await failed.click('save-questions');
    expect(failed.el.querySelector('[role="alert"]')).not.toBeNull();
    TestBed.resetTestingModule();
    const { el } = await setup(undefined, () => throwError(() => new Error('x')));
    expect(el.textContent).toContain('The questions could not be loaded.');
  });
});
