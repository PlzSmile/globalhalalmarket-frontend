import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ButtonWait, SHOW_AFTER_MS } from './button-wait';

function button(parent: HTMLElement = document.body, html = 'Save'): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.innerHTML = html;
  parent.append(b);
  return b;
}

function box(className: string): HTMLElement {
  const div = document.createElement('div');
  div.className = className;
  document.body.append(div);
  return div;
}

const waiting = (b: HTMLElement): boolean => b.classList.contains('hs-waiting') && b.getAttribute('aria-busy') === 'true';

describe('ButtonWait', () => {
  let service: ButtonWait;

  beforeEach(() => {
    vi.useFakeTimers();
    service = TestBed.inject(ButtonWait);
    service.start();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('shows dots on the pressed button only while a slow request runs', () => {
    const save = button();
    const other = button();
    save.click();
    const done = service.begin();
    expect(waiting(save)).toBe(false);
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(waiting(save)).toBe(true);
    expect(waiting(other)).toBe(false);
    done?.();
    vi.advanceTimersByTime(100);
    expect(waiting(save)).toBe(false);
    expect(save.hasAttribute('aria-busy')).toBe(false);
  });

  it('never shows dots for a quick answer or for a background request', () => {
    const save = button();
    expect(service.begin()).toBeNull(); // nothing was pressed
    save.click();
    service.begin()?.();
    vi.advanceTimersByTime(1000);
    expect(waiting(save)).toBe(false);
    expect(service.begin()).toBeNull(); // long after the click
  });

  it('keeps the dots from the save to the reload that follows it', () => {
    const save = button();
    save.click();
    const first = service.begin();
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    first?.();
    const second = service.begin();
    vi.advanceTimersByTime(1000);
    expect(waiting(save)).toBe(true);
    second?.();
    vi.advanceTimersByTime(100);
    expect(waiting(save)).toBe(false);
  });

  it('moves the dots to the button that opened the menu or dialog when that is gone', () => {
    const opener = button();
    opener.click();
    vi.advanceTimersByTime(5000); // reading the question takes time
    const overlay = box('cdk-overlay-container');
    const confirm = button(overlay, 'Delete');
    confirm.click();
    const done = service.begin();
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(waiting(confirm)).toBe(true);
    confirm.remove();
    vi.advanceTimersByTime(100);
    expect(waiting(opener)).toBe(true);
    done?.();
    vi.advanceTimersByTime(100);
    expect(waiting(opener)).toBe(false);
  });

  it('takes the dots off the button behind a dialog that has opened', () => {
    const edit = button();
    edit.click();
    service.begin();
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(waiting(edit)).toBe(true);
    const dialog = box('mat-mdc-dialog-container');
    vi.advanceTimersByTime(100);
    expect(waiting(edit)).toBe(false);
    dialog.classList.add('mdc-dialog--closing');
    vi.advanceTimersByTime(100);
    expect(waiting(edit)).toBe(true); // closed while its request still runs
  });

  it('leaves buttons with their own loader and [data-no-dots] alone', () => {
    const own = button(document.body, '<hs-loader></hs-loader>');
    own.click();
    service.begin();
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(waiting(own)).toBe(false);
    const quiet = box('');
    quiet.setAttribute('data-no-dots', '');
    button(quiet).click();
    expect(service.begin()).toBeNull();
  });

  it('holds the dots while another page opens', () => {
    const pay = button();
    pay.click();
    service.hold();
    vi.advanceTimersByTime(5000);
    expect(waiting(pay)).toBe(true);
    vi.advanceTimersByTime(11_000);
    expect(waiting(pay)).toBe(false);
  });
});
