import { DOCUMENT, Injectable, inject } from '@angular/core';

/** Wrapper so components can send the browser to a URL (e.g. a download) and tests can check it. */
@Injectable({ providedIn: 'root' })
export class BrowserNavigation {
  private readonly document = inject(DOCUMENT);

  assign(url: string): void {
    this.document.location.assign(url);
  }

  /** A new empty tab, opened during the click so pop-up blockers allow it; the caller sets its address (16 Dec 2026). */
  openTab(): Window | null {
    return this.document.defaultView?.open('', '_blank') ?? null;
  }
}
