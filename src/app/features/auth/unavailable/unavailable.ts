import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { safeReturnUrl } from '../../../core/auth/return-url';

/**
 * 27 Dec 2026: shown when we could not ask the server who is logged in (too many requests, a deploy, no internet).
 * Before, the login page opened and it looked like the person was logged out. The address in the browser stays the
 * page they wanted (see guards.ts), so a refresh works too.
 */
@Component({
  selector: 'hs-unavailable',
  imports: [MatButtonModule],
  template: `
    <h1 class="auth-title">{{ busy() ? 'Please wait a minute' : 'We cannot open this page right now' }}</h1>
    <p class="auth-subtitle">
      @if (busy()) { Many pages were opened in a short time, so the tracker paused for a moment. Wait a minute, then try again. }
      @else { The tracker did not answer. Check your internet connection, then try again in a minute. }
    </p>
    <div role="status">
      @if (failedAgain()) { <p class="notice notice--info">Still not working. Please wait a little longer, then try again.</p> }
    </div>
    <button mat-flat-button class="auth-submit" type="button" [disabled]="trying()" (click)="tryAgain()" data-test="try-again">Try again</button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Unavailable {
  /** Both come from the guard as query parameters (withComponentInputBinding). */
  readonly reason = input<string>();
  readonly returnUrl = input<string>();

  private readonly router = inject(Router);
  protected readonly busy = computed(() => this.reason() === 'busy');
  protected readonly trying = signal(false);
  protected readonly failedAgain = signal(false);
  private left = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.left = true));
  }

  protected async tryAgain(): Promise<void> {
    this.trying.set(true);
    this.failedAgain.set(false);
    try {
      await this.router.navigateByUrl(safeReturnUrl(this.returnUrl() ?? null)); // the guard asks the server again
    } finally {
      if (!this.left) {
        this.trying.set(false);
        this.failedAgain.set(true);
      }
    }
  }
}
