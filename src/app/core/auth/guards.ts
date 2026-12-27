import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { CurrentUser } from '../models/auth';
import { returnUrlParams } from './return-url';

/**
 * The logged-in user, null for a visitor (the server said 401), or, when the server could not answer (too many
 * requests, a deploy, no internet), a redirect to the "try again" page. That is not the same as being logged out
 * (27 Dec 2026). The browser keeps the wanted address. Call at the very start of a guard: inject() must run before
 * the first await.
 */
function currentUser(url: string): Promise<CurrentUser | null | RedirectCommand> {
  const router = inject(Router);
  return inject(AuthService).ensureLoaded().catch((error: unknown) => {
    const busy = error instanceof HttpErrorResponse && error.status === 429;
    const queryParams = { ...(busy ? { reason: 'busy' } : {}), ...returnUrlParams(url) };
    return new RedirectCommand(router.createUrlTree(['/unavailable'], { queryParams }), { skipLocationChange: true });
  });
}

/** Tracker pages: logged in AND email verified. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const router = inject(Router);
  const user = await currentUser(state.url);
  if (user instanceof RedirectCommand) {
    return user;
  }
  if (!user) {
    return router.createUrlTree(['/login'], { queryParams: returnUrlParams(state.url) });
  }
  if (!user.email_verified) {
    return router.createUrlTree(['/verify-email']);
  }
  // 12 Nov 2026: the owner of a new sign-up sets up the account first (authenticator app, company details, logo).
  return user.setup_required ? router.createUrlTree(['/setup']) : true;
};

/** The first-run setup wizard: only for a verified owner whose company still needs it. */
export const setupGuard: CanActivateFn = async (_route, state) => {
  const router = inject(Router);
  const user = await currentUser(state.url);
  if (user instanceof RedirectCommand) {
    return user;
  }
  if (!user) {
    return router.createUrlTree(['/login']);
  }
  if (!user.email_verified) {
    return router.createUrlTree(['/verify-email']);
  }
  return user.setup_required ? true : router.createUrlTree(['/dashboard']);
};

/** Login, sign-up and password pages: only for people who are not logged in. */
export const guestGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const user = await inject(AuthService).ensureLoaded().catch(() => null); // no answer: the form still opens
  return user ? router.createUrlTree(['/dashboard']) : true;
};

/** The "check your email" page. */
export const unverifiedGuard: CanActivateFn = async (_route, state) => {
  const router = inject(Router);
  const user = await currentUser(state.url);
  if (user instanceof RedirectCommand) {
    return user;
  }
  if (!user) {
    return router.createUrlTree(['/login']);
  }
  if (!user.email_verified) {
    return true;
  }
  return router.createUrlTree([user.setup_required ? '/setup' : '/dashboard']);
};
