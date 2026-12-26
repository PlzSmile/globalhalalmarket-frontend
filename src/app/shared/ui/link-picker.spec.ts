import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { LinkPicker } from './link-picker';
import { LinkTarget, NamedRef } from '../../core/models/catalogue';

const RESULTS: readonly NamedRef[] = [{ id: 1, name: 'Gelatin' }, { id: 2, name: 'Gelatin powder' }];

function render(excludeIds: readonly number[] = [], busy = false) {
  const search = vi.fn(() => of(RESULTS));
  const fixture = TestBed.createComponent(LinkPicker);
  fixture.componentRef.setInput('label', 'Add ingredient');
  fixture.componentRef.setInput('search', search);
  fixture.componentRef.setInput('excludeIds', excludeIds);
  fixture.componentRef.setInput('busy', busy);
  fixture.detectChanges();
  const picked: LinkTarget[] = [];
  fixture.componentInstance.picked.subscribe((p) => picked.push(p));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { fixture, search, picked, picker: fixture.componentInstance as unknown as Record<string, any> };
}

describe('LinkPicker', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('searches 250 ms after typing and hides already linked results', () => {
    const { search, picker } = render([2]);
    picker['text'].setValue('gel');
    vi.advanceTimersByTime(249);
    expect(search).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(search).toHaveBeenCalledWith('gel');
    expect(picker['options']()).toEqual([{ id: 1, name: 'Gelatin' }]);
  });

  it('offers "Create" only when no result matches the typed name', () => {
    const { picker } = render();
    picker['text'].setValue(' GELATIN ');
    vi.advanceTimersByTime(250);
    expect(picker['createName']()).toBeNull();
    picker['text'].setValue('Cocoa  butter');
    vi.advanceTimersByTime(250);
    expect(picker['createName']()).toBe('Cocoa butter');
  });

  it('emits the picked id or the new name, then clears', () => {
    const { picker, picked } = render();
    picker['select']({ id: 1, name: 'Gelatin' });
    picker['text'].setValue('Cocoa butter');
    picker['select']({ create: 'Cocoa butter' });
    expect(picked).toEqual([{ id: 1 }, { name: 'Cocoa butter' }]);
    expect(picker['text'].value).toBe('');
  });

  it('with a label, offers to add a new record before typing too, and never instead of an exact match', () => {
    const { fixture, picker, picked } = render();
    fixture.componentRef.setInput('createLabel', 'Add new supplier');
    fixture.detectChanges();
    const options = () => {
      vi.advanceTimersByTime(250);
      picker['trigger']().openPanel();
      fixture.detectChanges();
      return [...document.querySelectorAll('mat-option')].map((o) => o.textContent?.trim());
    };
    expect(options()[0]).toBe('Add new supplier');
    picker['text'].setValue('Cardiff');
    expect(options()).toContain('Add new supplier "Cardiff"');
    picker['text'].setValue('Gelatin');
    expect(options().join()).not.toContain('Add new supplier');
    picker['select']({ create: '' });
    expect(picked).toEqual([{ name: '' }]);
  });

  it('keeps the records that do not match below the matches when asked to', () => {
    const { fixture, picker, search } = render([4]);
    fixture.componentRef.setInput('othersLabel', 'Other suppliers');
    fixture.detectChanges();
    const all: readonly NamedRef[] = [...RESULTS, { id: 3, name: 'Beef stock' }, { id: 4, name: 'Linked already' }];
    (search as unknown as ReturnType<typeof vi.fn>).mockImplementation((text: string) => of(text ? RESULTS : all));
    picker['text'].setValue('gel');
    vi.advanceTimersByTime(250);
    expect(picker['options']()).toEqual(RESULTS);
    expect(picker['others']()).toEqual([{ id: 3, name: 'Beef stock' }]);
    picker['text'].setValue('');
    vi.advanceTimersByTime(250);
    expect(picker['options']()).toHaveLength(3);
    expect(picker['others']()).toEqual([]);
  });

  it('edits an option without picking it', () => {
    const { fixture, picker, picked } = render();
    fixture.componentRef.setInput('editable', true);
    fixture.detectChanges();
    const edited: NamedRef[] = [];
    fixture.componentInstance.edit.subscribe((e) => edited.push(e));
    const event = { stopPropagation: vi.fn() };
    picker['requestEdit'](event, { id: 1, name: 'Gelatin', details: ['UK'] });
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(edited).toEqual([{ id: 1, name: 'Gelatin' }]);
    expect(picked).toEqual([]);

    // A spinner on this option until the parent says the record is loaded; a second click does nothing.
    expect(picker['editingId']()).toBe(1);
    picker['requestEdit'](event, { id: 2, name: 'Gelatin powder' });
    expect(edited).toHaveLength(1);
    fixture.componentInstance.editReady(true);
    expect(picker['editingId']()).toBeNull();

    // The saved change shows at once, before the server answers.
    picker['results'].set(RESULTS);
    fixture.componentInstance.reopen({ id: 1, name: 'Gelatin', details: ['Leeds'] });
    expect(picker['options']()[0]).toEqual({ id: 1, name: 'Gelatin', details: ['Leeds'] });
  });

  it('ignores picks while busy', () => {
    const { picker, picked } = render([], true);
    picker['select']({ id: 1, name: 'Gelatin' });
    expect(picked).toEqual([]);
    expect(picker['text'].disabled).toBe(true);
  });

  it('searches again on focus, so a record created a moment ago shows without typing', () => {
    const { search, picker } = render();
    picker['onFocus']();
    vi.advanceTimersByTime(250);
    picker['onFocus']();
    vi.advanceTimersByTime(250);
    expect(search).toHaveBeenCalledTimes(2);
  });
});
