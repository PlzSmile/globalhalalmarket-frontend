import { HttpInterceptorFn } from '@angular/common/http';
import { DOCUMENT, Injectable, inject } from '@angular/core';
import { finalize } from 'rxjs';

/** A quick answer shows no dots, so buttons do not flicker. */
export const SHOW_AFTER_MS = 150;
/** A request belongs to a click when it starts this soon after it (a dialog may need to close first)… */
const STARTS_WITHIN_MS = 500;
/** …or this soon after the click's previous request (save, then load again). */
const FOLLOWS_WITHIN_MS = 100;
/** A page that never opens (e.g. the visitor pressed Stop) must not leave a button waiting for ever. */
const HOLD_MAX_MS = 15_000;

/** One click and the requests it started. `chain`: the button on the page first, then the menu item or dialog button. */
interface Wait { readonly chain: readonly HTMLElement[]; until: number; pending: number; shown: HTMLElement | null; timer?: ReturnType<typeof setTimeout>; ticker?: ReturnType<typeof setInterval>; }

/**
 * 22 Dec 2026 (Bilal: "dots loader on action if it takes time, instead of nothing"): the button that was pressed shows
 * the three dots until the server has answered. It works for every button, new ones too, with nothing to add in the
 * templates. When a menu item or a dialog's button is gone by then, the button that opened it shows the dots.
 * Buttons with their own <hs-loader>, and anything inside [data-no-dots], are left alone. Look: .hs-waiting in styles.scss.
 */
@Injectable({ providedIn: 'root' })
export class ButtonWait {
  private readonly document = inject(DOCUMENT);
  private current: Wait | null = null;

  /** Called once when the app starts. Enter in a form counts too: the browser "clicks" its submit button. */
  start(): void {
    this.document.addEventListener('click', (event) => this.clicked(event), true);
    // Back from another page (e.g. Stripe): the browser may show this page exactly as it was left.
    this.document.defaultView?.addEventListener('pageshow', (event) => { if (event.persisted) { this.stop(this.current); } });
  }

  /** A request starts: the function to call when it ends, or null when no button asked for it. */
  begin(): (() => void) | null {
    const wait = this.current;
    if (!wait || (wait.pending === 0 && Date.now() > wait.until)) {
      return null;
    }
    wait.pending++;
    wait.timer ??= setTimeout(() => this.show(wait), SHOW_AFTER_MS);
    return () => {
      wait.pending--;
      wait.until = Date.now() + FOLLOWS_WITHIN_MS;
      if (wait.pending === 0) {
        setTimeout(() => { if (wait.pending === 0) { this.stop(wait); } }, FOLLOWS_WITHIN_MS);
      }
    };
  }

  /** The whole page is about to be replaced (Stripe, another company): keep the dots until it is. */
  hold(): void {
    const done = this.begin();
    if (done) {
      setTimeout(done, HOLD_MAX_MS);
    }
  }

  private clicked(event: Event): void {
    const button = event.target instanceof Element ? event.target.closest<HTMLElement>('button') : null;
    if (!button) {
      return;
    }
    if (button.closest('[data-no-dots]')) {
      this.current = null; // requests already counted still end on their own
      return;
    }
    const inOverlay = button.closest('.cdk-overlay-container') !== null;
    const chain = inOverlay && this.current ? [...this.current.chain.filter((b) => b.isConnected && b !== button), button] : [button];
    this.current = { chain, until: Date.now() + STARTS_WITHIN_MS, pending: 0, shown: null };
  }

  private show(wait: Wait): void {
    if (wait.pending === 0) { // answered just now: no flash
      wait.timer = undefined;
      return;
    }
    this.place(wait);
    wait.ticker = setInterval(() => this.place(wait), 100); // a dialog can close while its request still runs
  }

  private place(wait: Wait): void {
    // With a dialog open, only a button in it can wait: the one behind it has done its work.
    const dialog = [...this.document.querySelectorAll('.mat-mdc-dialog-container:not(.mdc-dialog--closing)')].at(-1);
    const target = [...wait.chain].reverse().find((b) => b.isConnected && !b.closest('.mdc-dialog--closing, .mat-mdc-menu-panel') && (!dialog || dialog.contains(b))) ?? null;
    if (target === wait.shown) {
      return;
    }
    this.unmark(wait);
    if (target && !target.querySelector('hs-loader')) {
      target.classList.add('hs-waiting');
      target.setAttribute('aria-busy', 'true');
      wait.shown = target;
    }
  }

  private unmark(wait: Wait): void {
    wait.shown?.classList.remove('hs-waiting');
    wait.shown?.removeAttribute('aria-busy');
    wait.shown = null;
  }

  private stop(wait: Wait | null): void {
    if (!wait) {
      return;
    }
    clearTimeout(wait.timer);
    clearInterval(wait.ticker);
    wait.timer = undefined;
    this.unmark(wait);
  }
}

export const buttonWaitInterceptor: HttpInterceptorFn = (req, next) => {
  const done = inject(ButtonWait).begin();
  return done ? next(req).pipe(finalize(done)) : next(req);
};
