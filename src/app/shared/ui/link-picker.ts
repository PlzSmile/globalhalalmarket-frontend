import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Observable, Subject, catchError, debounceTime, distinctUntilChanged, forkJoin, map, of, switchMap } from 'rxjs';
import { NgTemplateOutlet } from '@angular/common';
import { LinkTarget, NamedRef, PickerOption } from '../../core/models/catalogue';
import { collapseSpaces, nameKey } from '../forms/normalise';

type Choice = NamedRef | { readonly create: string };

/** Search-and-pick autocomplete: pick an existing record or create one by name. Built once, used for all links. */
@Component({
  selector: 'hs-link-picker',
  imports: [NgTemplateOutlet, ReactiveFormsModule, MatAutocompleteModule, MatFormFieldModule, MatInputModule, MatIconModule, MatProgressSpinnerModule],
  template: `
    <mat-form-field appearance="outline" class="picker" subscriptSizing="dynamic">
      <mat-label>{{ label() }}</mat-label>
      <input #box matInput [formControl]="text" [matAutocomplete]="auto" (focus)="onFocus()" [attr.data-test]="testId()" autocomplete="off" />
      <mat-autocomplete #auto="matAutocomplete" [class]="editable() ? 'picker-panel' : ''" [autoActiveFirstOption]="true" [displayWith]="display" (optionSelected)="select($event.option.value)">
        @if (createLabel() && !typed().trim()) {
          <mat-option class="picker-create" [value]="{ create: '' }" data-test="picker-create"><mat-icon svgIcon="plus" />{{ createLabel() }}</mat-option>
        }
        @for (option of options(); track option.id) {
          <mat-option [value]="option"><ng-container [ngTemplateOutlet]="row" [ngTemplateOutletContext]="{ $implicit: option }" /></mat-option>
        }
        @if (createName(); as name) {
          @if (createLabel()) {
            <mat-option class="picker-create" [value]="{ create: name }" data-test="picker-create"><mat-icon svgIcon="plus" />{{ createLabel() }} "{{ name }}"</mat-option>
          } @else {
            <mat-option [value]="{ create: name }">Create "{{ name }}"</mat-option>
          }
        }
        @if (others().length) {
          <mat-optgroup [label]="othersLabel()" data-test="picker-others">
            @for (option of others(); track option.id) {
              <mat-option [value]="option"><ng-container [ngTemplateOutlet]="row" [ngTemplateOutletContext]="{ $implicit: option }" /></mat-option>
            }
          </mat-optgroup>
        }
      </mat-autocomplete>
      <ng-template #row let-option>
            @if (editable() || option.details?.length) {
              <span class="picker-option">
                <span class="picker-option__text">
                  <span class="picker-option__name">{{ option.name }}</span>
                  @for (line of option.details ?? []; track $index) { <span class="picker-option__detail">{{ line }}</span> }
                </span>
                @if (editable()) {
                  <!-- Mouse and touch shortcut; keyboard and screen readers use Edit details in the linked supplier's menu. -->
                  @if (editingId() === option.id) {
                    <span class="picker-option__wait" role="status"><mat-spinner diameter="20" [attr.aria-label]="'Opening ' + option.name" /></span>
                  } @else {
                  <button type="button" class="hs-edit-button" data-no-dots tabindex="-1" [title]="'Edit ' + option.name" [attr.aria-label]="'Edit ' + option.name"
                          (click)="requestEdit($event, option)" [attr.data-test]="'edit-option-' + option.id"><mat-icon svgIcon="edit" /></button>
                  }
                }
              </span>
            } @else { {{ option.name }} }
      </ng-template>
    </mat-form-field>
  `,
  styles: `.picker { width: 100%; }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkPicker {
  readonly label = input.required<string>();
  readonly search = input.required<(text: string) => Observable<readonly PickerOption[]>>();
  readonly excludeIds = input<readonly number[]>([]);
  readonly busy = input(false);
  readonly testId = input('link-picker');
  /** 22 Dec 2026 (Bilal): with a label, records that do not match the typed text stay listed under it, below the matches. */
  readonly othersLabel = input('');
  /** 26 Dec 2026 (Bilal): with a label, a new record can always be added from the list, also before typing (the name is then empty: the parent opens its form). */
  readonly createLabel = input('');
  readonly picked = output<LinkTarget>();
  /** 22 Dec 2026: an Edit button on every option. The parent loads the record, calls editReady(), then reopen() after the dialog. */
  readonly editable = input(false);
  readonly edit = output<NamedRef>();
  /** The option whose record is loading: a spinner replaces its Edit button and the list stays open. */
  protected readonly editingId = signal<number | null>(null);
  private readonly trigger = viewChild.required(MatAutocompleteTrigger);
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');

  protected readonly text = new FormControl<string>('', { nonNullable: true });
  protected readonly typed = signal('');
  private readonly results = signal<readonly PickerOption[]>([]);
  private readonly everything = signal<readonly PickerOption[]>([]);
  private readonly queries = new Subject<{ value: string; force: boolean }>();

  protected readonly options = computed(() => {
    const exclude = new Set(this.excludeIds());
    return this.results().filter((r) => !exclude.has(r.id));
  });

  protected readonly others = computed(() => {
    const shown = new Set([...this.excludeIds(), ...this.results().map((r) => r.id)]);
    return this.everything().filter((r) => !shown.has(r.id));
  });

  protected readonly createName = computed(() => {
    const name = collapseSpaces(this.typed());
    if (!name) {
      return null;
    }
    const key = nameKey(name);
    return this.results().some((r) => nameKey(r.name) === key) ? null : name;
  });

  protected readonly display = (): string => '';

  constructor() {
    this.text.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (typeof value === 'string') {
        this.typed.set(value);
        this.queries.next({ value, force: false });
      }
    });
    this.queries.pipe(
      debounceTime(250),
      map((query) => ({ value: collapseSpaces(query.value), force: query.force })),
      // Same text again is skipped while typing, but a focus always asks again (a record may have been created).
      distinctUntilChanged((a, b) => !b.force && a.value === b.value),
      switchMap((query) => forkJoin({
        results: this.fetch(query.value),
        everything: this.othersLabel() && query.value ? this.fetch('') : of([] as readonly PickerOption[]),
      })),
      takeUntilDestroyed(),
    ).subscribe(({ results, everything }) => {
      this.results.set(results);
      this.everything.set(everything);
    });

    effect(() => (this.busy() ? this.text.disable({ emitEvent: false }) : this.text.enable({ emitEvent: false })));
  }

  private fetch(text: string): Observable<readonly PickerOption[]> {
    return this.search()(text).pipe(catchError(() => of([] as readonly PickerOption[])));
  }

  protected onFocus(): void {
    this.queries.next({ value: this.text.value, force: true });
  }

  protected requestEdit(event: Event, option: PickerOption): void {
    event.stopPropagation(); // the option itself must not be picked
    if (this.editingId() !== null) {
      return;
    }
    this.editingId.set(option.id);
    this.edit.emit({ id: option.id, name: option.name });
  }

  /** The record is loaded and its dialog opens now (true: the list closes), or loading failed (false: it stays). */
  editReady(opened: boolean): void {
    this.editingId.set(null);
    if (opened) {
      this.trigger().closePanel();
    }
  }

  /** Shows the list again after an edit: the changed option at once, then fresh data from the server. */
  reopen(changed?: PickerOption): void {
    if (changed) {
      for (const list of [this.results, this.everything]) {
        list.update((all) => all.map((option) => (option.id === changed.id ? changed : option)));
      }
    }
    this.queries.next({ value: this.text.value, force: true });
    this.box().nativeElement.focus();
    this.trigger().openPanel();
  }

  protected select(choice: Choice): void {
    if (this.busy()) {
      return;
    }
    this.picked.emit('create' in choice ? { name: choice.create } : { id: choice.id });
    this.text.setValue('');
  }
}
