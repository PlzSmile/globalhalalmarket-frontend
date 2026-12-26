import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input, model, signal } from '@angular/core';
import { TextFieldModule } from '@angular/cdk/text-field';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { AnswerOption, MAX_ANSWERS, MAX_ANSWER_TEXT, MAX_ASKED_QUESTIONS, MAX_KEPT_QUESTIONS, MAX_QUESTION_TEXT, MIN_ANSWERS, QuestionDraft, isOwnQuestion } from '../../core/models/questionnaires';

/** 25 Dec 2026 (Bilal): the halal questions of a request. Every question can be reworded or unticked, and own ones added.
 * 26 Dec 2026: the answers of each question can be changed too. Used in the Send email window and in Settings. */
@Component({
  selector: 'hs-question-editor',
  imports: [TextFieldModule, MatButtonModule, MatCheckboxModule, MatIconModule],
  template: `
    <fieldset class="editor" data-test="questions">
      <legend class="editor__title">Questions for the supplier</legend>
      <p class="editor__hint">Change any text, untick what you do not need or add your own. Under each question you can change its answers. An answer marked Check gets a Check tag when a supplier chooses it.</p>
      <ul class="editor__list">
        @for (question of questions(); track $index; let i = $index) {
          <li class="editor__row" [class.editor__row--off]="!question.ask">
            <mat-checkbox [checked]="question.ask" (change)="change(i, { ask: $event.checked })" [aria-label]="'Ask question ' + (i + 1)" />
            <!-- the box has the padding, not the textarea: Material measures the lines without padding -->
            <label class="editor__text">
              <textarea #text rows="1" cdkTextareaAutosize cdkAutosizeMinRows="1" [value]="question.text" (input)="change(i, { text: text.value })"
              (keydown.enter)="$event.preventDefault()" [attr.maxlength]="maxText" [attr.aria-label]="'Question ' + (i + 1)" placeholder="Write your question"></textarea>
            </label>
            @if (isOwn(question)) {
              <button mat-icon-button type="button" (click)="remove(i)" [attr.aria-label]="'Remove question ' + (i + 1)" [attr.data-test]="'remove-question-' + i"><mat-icon svgIcon="close" /></button>
            }
            <div class="answers" [class.answers--open]="editing() === i">
              @if (editing() === i) {
                <ul class="answers__list">
                  @for (option of question.options; track $index; let n = $index) {
                    <li class="answers__row">
                      <label class="editor__text answers__text">
                        <input #label [value]="option.label" (input)="changeAnswer(i, n, { label: label.value })" (keydown.enter)="$event.preventDefault()" [attr.maxlength]="maxAnswerText"
                          [attr.aria-label]="'Question ' + (i + 1) + ', answer ' + (n + 1)" placeholder="Write an answer" />
                      </label>
                      <mat-checkbox [checked]="option.check" (change)="changeAnswer(i, n, { check: $event.checked })">Check</mat-checkbox>
                      @if (question.options.length > minAnswers) {
                        <button mat-icon-button type="button" (click)="removeAnswer(i, n)" [attr.aria-label]="'Remove answer ' + (n + 1)" [attr.data-test]="'remove-answer-' + n"><mat-icon svgIcon="close" /></button>
                      }
                    </li>
                  }
                </ul>
                <div class="answers__actions">
                  <button mat-stroked-button type="button" (click)="addAnswer(i)" [disabled]="question.options.length >= maxAnswers" data-test="add-answer"><mat-icon svgIcon="plus" /> Add an answer</button>
                  <button mat-button type="button" (click)="editing.set(null)" data-test="answers-done">Done</button>
                </div>
              } @else {
                <span class="answers__line">Answers: {{ labels(question) }}</span>
                <button mat-button type="button" (click)="editing.set(i)" [attr.aria-label]="'Change the answers of question ' + (i + 1)" [attr.data-test]="'edit-answers-' + i"><mat-icon svgIcon="edit" /> Change</button>
              }
            </div>
          </li>
        }
      </ul>
      <div class="editor__actions">
        <button mat-stroked-button type="button" (click)="add()" [disabled]="questions().length >= maxKept" data-test="add-question"><mat-icon svgIcon="plus" /> Add a question</button>
        @if (changed()) { <button mat-button type="button" (click)="reset()" data-test="standard-questions">Use the standard questions</button> }
        <span class="editor__count" [class.editor__count--over]="asked() > maxAsked">{{ asked() }} of {{ maxAsked }} chosen</span>
      </div>
    </fieldset>
  `,
  styles: `
    .editor { border: 0; margin: 0 0 var(--space-3); padding: 0; min-width: 0; }
    .editor__title { padding: 0; font-weight: var(--weight-semibold); }
    .editor__hint { margin: var(--space-1) 0 var(--space-2); font-size: var(--text-sm); color: var(--color-text-muted); }
    .editor__list { list-style: none; display: grid; gap: var(--space-2); margin: 0; padding: 0; }
    .editor__row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); min-height: var(--touch-target); padding-inline-end: var(--space-2);
      border: 1px solid var(--color-primary); border-radius: var(--radius-box); background: var(--color-primary-soft); }
    .editor__row--off { border-color: var(--color-border); background: var(--color-surface); }
    .editor__row--off .editor__text { color: var(--color-text-muted); }
    .editor__text { flex: 1; min-width: 0; padding: var(--space-2); border: 1px solid transparent; border-radius: var(--radius-box); cursor: text; }
    .editor__text textarea { display: block; overflow: hidden; box-sizing: content-box; width: 100%; margin: 0; padding: 0; border: 0; outline: none; background: transparent; color: inherit; font: inherit; line-height: 1.4; resize: none; }
    .editor__text:hover { border-color: var(--color-border-strong); }
    .editor__text:focus-within { border-color: var(--color-primary); background: var(--color-surface); }
    .editor__text input { width: 100%; padding: 0; border: 0; outline: none; background: transparent; color: inherit; font: inherit; }
    .answers { flex: 1 1 100%; min-width: 0; box-sizing: border-box; display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-2); padding-inline-start: var(--space-3); font-size: var(--text-sm); }
    /* the answers start under the question text, "Change" stays on the same line */
    .answers:not(.answers--open) { flex-wrap: nowrap; padding-inline-start: calc(40px + var(--space-1) + var(--space-2) + 1px); }
    .answers:not(.answers--open) button { flex: none; margin-inline-start: auto; }
    .answers__line { min-width: 0; overflow-wrap: anywhere; color: var(--color-text-muted); }
    .answers__list { flex: 1 1 100%; min-width: 0; list-style: none; display: grid; gap: var(--space-2); margin: 0; padding: 0; }
    .answers__row { display: flex; align-items: center; gap: var(--space-1); }
    .answers__text { max-width: 24rem; border-color: var(--color-border-strong); background: var(--color-surface); }
    .answers__actions { display: flex; flex-wrap: wrap; gap: var(--space-2); padding-block: var(--space-2); }
    @media (max-width: 767px) { .editor__text textarea, .editor__text input { font-size: var(--text-input); } .editor__row { padding-block: var(--space-1); } }
    .editor__actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin-top: var(--space-2); }
    .editor__count { margin-inline-start: auto; font-size: var(--text-sm); color: var(--color-text-muted); }
    .editor__count--over { color: var(--color-danger-fg); font-weight: var(--weight-semibold); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionEditor {
  readonly questions = model.required<readonly QuestionDraft[]>();
  readonly standard = input.required<readonly QuestionDraft[]>();
  protected readonly maxText = MAX_QUESTION_TEXT;
  protected readonly maxAsked = MAX_ASKED_QUESTIONS;
  protected readonly maxKept = MAX_KEPT_QUESTIONS;
  protected readonly minAnswers = MIN_ANSWERS;
  protected readonly maxAnswers = MAX_ANSWERS;
  protected readonly maxAnswerText = MAX_ANSWER_TEXT;
  /** The question whose answers are open for changing. */
  protected readonly editing = signal<number | null>(null);
  protected readonly isOwn = isOwnQuestion;
  protected readonly asked = computed(() => this.questions().filter((q) => q.ask).length);
  protected readonly changed = computed(() => JSON.stringify(this.questions()) !== JSON.stringify(this.standard()));
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected change(index: number, patch: Partial<QuestionDraft>): void {
    this.questions.update((all) => all.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  }

  protected labels(question: QuestionDraft): string {
    return question.options.map((o) => (o.check ? `${o.label} (Check)` : o.label)).join(', ');
  }

  protected changeAnswer(index: number, answer: number, patch: Partial<AnswerOption>): void {
    this.setAnswers(index, (options) => options.map((o, n) => (n === answer ? { ...o, ...patch } : o)));
  }

  protected addAnswer(index: number): void {
    this.setAnswers(index, (options) => [...options, { label: '', check: false }]);
    this.focusLast('.answers__text input');
  }

  protected removeAnswer(index: number, answer: number): void {
    this.setAnswers(index, (options) => options.filter((_, n) => n !== answer));
  }

  private setAnswers(index: number, next: (options: readonly AnswerOption[]) => readonly AnswerOption[]): void {
    this.questions.update((all) => all.map((q, i) => (i === index ? { ...q, options: next(q.options) } : q)));
  }

  private focusLast(selector: string): void {
    afterNextRender(() => [...this.host.nativeElement.querySelectorAll<HTMLElement>(selector)].at(-1)?.focus(), { injector: this.injector });
  }

  protected reset(): void {
    this.editing.set(null);
    this.questions.set(this.standard());
  }

  protected add(): void {
    this.questions.update((all) => [...all, { key: null, text: '', ask: true, options: this.standard()[0]?.options ?? [] }]);
    this.focusLast('textarea');
  }

  protected remove(index: number): void {
    this.editing.set(null);
    this.questions.update((all) => all.filter((_, i) => i !== index));
  }
}
