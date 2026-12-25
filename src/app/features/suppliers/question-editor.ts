import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input, model } from '@angular/core';
import { TextFieldModule } from '@angular/cdk/text-field';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MAX_ASKED_QUESTIONS, MAX_KEPT_QUESTIONS, MAX_QUESTION_TEXT, QuestionDraft, isOwnQuestion } from '../../core/models/questionnaires';

/** 25 Dec 2026 (Bilal): the halal questions of a request. Every question can be reworded or unticked, and own ones added. */
@Component({
  selector: 'hs-question-editor',
  imports: [TextFieldModule, MatButtonModule, MatCheckboxModule, MatIconModule],
  template: `
    <fieldset class="editor" data-test="questions">
      <legend class="editor__title">Questions for the supplier</legend>
      <p class="editor__hint">Change any text, untick what you do not need or add your own. The supplier answers Yes, No or Does not apply, so ask so that Yes is the good answer. Your list is kept for next time.</p>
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
          </li>
        }
      </ul>
      <div class="editor__actions">
        <button mat-stroked-button type="button" (click)="add()" [disabled]="questions().length >= maxKept" data-test="add-question"><mat-icon svgIcon="plus" /> Add a question</button>
        @if (changed()) { <button mat-button type="button" (click)="questions.set(standard())" data-test="standard-questions">Use the standard questions</button> }
        <span class="editor__count" [class.editor__count--over]="asked() > maxAsked">{{ asked() }} of {{ maxAsked }} chosen</span>
      </div>
    </fieldset>
  `,
  styles: `
    .editor { border: 0; margin: 0 0 var(--space-3); padding: 0; min-width: 0; }
    .editor__title { padding: 0; font-weight: var(--weight-semibold); }
    .editor__hint { margin: var(--space-1) 0 var(--space-2); font-size: var(--text-sm); color: var(--color-text-muted); }
    .editor__list { list-style: none; display: grid; gap: var(--space-2); margin: 0; padding: 0; }
    .editor__row { display: flex; align-items: center; gap: var(--space-1); min-height: var(--touch-target); padding-inline-end: var(--space-2);
      border: 1px solid var(--color-primary); border-radius: var(--radius-box); background: var(--color-primary-soft); }
    .editor__row--off { border-color: var(--color-border); background: var(--color-surface); }
    .editor__row--off .editor__text { color: var(--color-text-muted); }
    .editor__text { flex: 1; min-width: 0; padding: var(--space-2); border: 1px solid transparent; border-radius: var(--radius-box); cursor: text; }
    .editor__text textarea { display: block; overflow: hidden; box-sizing: content-box; width: 100%; margin: 0; padding: 0; border: 0; outline: none; background: transparent; color: inherit; font: inherit; line-height: 1.4; resize: none; }
    .editor__text:hover { border-color: var(--color-border-strong); }
    .editor__text:focus-within { border-color: var(--color-primary); background: var(--color-surface); }
    @media (max-width: 767px) { .editor__text textarea { font-size: var(--text-base); } }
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
  protected readonly isOwn = isOwnQuestion;
  protected readonly asked = computed(() => this.questions().filter((q) => q.ask).length);
  protected readonly changed = computed(() => JSON.stringify(this.questions()) !== JSON.stringify(this.standard()));
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected change(index: number, patch: Partial<QuestionDraft>): void {
    this.questions.update((all) => all.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  }

  protected add(): void {
    this.questions.update((all) => [...all, { key: null, text: '', ask: true }]);
    afterNextRender(() => [...this.host.nativeElement.querySelectorAll('textarea')].at(-1)?.focus(), { injector: this.injector });
  }

  protected remove(index: number): void {
    this.questions.update((all) => all.filter((_, i) => i !== index));
  }
}
