import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRouteSnapshot, RedirectCommand, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { authGuard, guestGuard, setupGuard, unverifiedGuard } from './guards';
import { AuthService } from './auth.service';
import { CurrentUser } from '../models/auth';

const verified: CurrentUser = { id: 1, name: 'A', email: 'a@x.com', role: 'member', email_verified: true, company: { id: 1, name: 'C' } };
const unverified: CurrentUser = { ...verified, email_verified: false };
const newOwner: CurrentUser = { ...verified, role: 'owner', setup_required: true };

function setup(user: CurrentUser | null): Router {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: AuthService, useValue: { ensureLoaded: vi.fn().mockResolvedValue(user) } }],
  });
  return TestBed.inject(Router);
}

const run = (guard: typeof authGuard, url = '/settings') =>
  TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot)) as Promise<boolean | UrlTree>;

function setupFailing(error: unknown): Router {
  const router = setup(null);
  TestBed.inject(AuthService).ensureLoaded = vi.fn().mockRejectedValue(error);
  return router;
}

describe('guards', () => {
  // 27 Dec 2026: only a real "not logged in" (401, a null user) may lead to the login page.
  it('a busy or unreachable server shows the unavailable page and keeps the address, never the login page', async () => {
    for (const [status, address] of [[429, '/unavailable?reason=busy&returnUrl=%2Fsuppliers%2F7'], [503, '/unavailable?returnUrl=%2Fsuppliers%2F7'], [0, '/unavailable?returnUrl=%2Fsuppliers%2F7']] as const) {
      for (const guard of [authGuard, setupGuard, unverifiedGuard]) {
        const router = setupFailing(new HttpErrorResponse({ status }));
        const answer = (await run(guard, '/suppliers/7')) as unknown as RedirectCommand;
        expect(answer).toBeInstanceOf(RedirectCommand);
        expect(router.serializeUrl(answer.redirectTo)).toBe(address);
        expect(answer.navigationBehaviorOptions?.skipLocationChange).toBe(true);
      }
    }
  });

  it('the login page still opens when the server cannot answer', async () => {
    setupFailing(new HttpErrorResponse({ status: 503 }));
    expect(await run(guestGuard, '/login')).toBe(true);
  });

  it('authGuard sends guests to login with a return URL', async () => {
    const router = setup(null);
    expect(router.serializeUrl((await run(authGuard)) as UrlTree)).toBe('/login?returnUrl=%2Fsettings');
  });

  it('authGuard keeps the login address clean when the guest was going to the dashboard', async () => {
    const router = setup(null);
    expect(router.serializeUrl((await run(authGuard, '/dashboard')) as UrlTree)).toBe('/login');
  });

  it('authGuard sends unverified users to verify-email and lets verified users in', async () => {
    const router = setup(unverified);
    expect(router.serializeUrl((await run(authGuard)) as UrlTree)).toBe('/verify-email');

    setup(verified);
    expect(await run(authGuard)).toBe(true);
  });

  it('guestGuard sends logged-in users to the dashboard', async () => {
    const router = setup(verified);
    expect(router.serializeUrl((await run(guestGuard)) as UrlTree)).toBe('/dashboard');
  });

  it('unverifiedGuard only lets logged-in, unverified users in', async () => {
    let router = setup(null);
    expect(router.serializeUrl((await run(unverifiedGuard)) as UrlTree)).toBe('/login');
    router = setup(verified);
    expect(router.serializeUrl((await run(unverifiedGuard)) as UrlTree)).toBe('/dashboard');
    setup(unverified);
    expect(await run(unverifiedGuard)).toBe(true);
  });

  it('a new owner goes to the setup wizard before any tracker page', async () => {
    const router = setup(newOwner);
    expect(router.serializeUrl((await run(authGuard, '/dashboard')) as UrlTree)).toBe('/setup');
    expect(await run(setupGuard)).toBe(true);
    expect(router.serializeUrl((await run(unverifiedGuard)) as UrlTree)).toBe('/setup');
  });

  it('setupGuard sends everyone else on', async () => {
    let router = setup(verified);
    expect(router.serializeUrl((await run(setupGuard)) as UrlTree)).toBe('/dashboard');
    router = setup(unverified);
    expect(router.serializeUrl((await run(setupGuard)) as UrlTree)).toBe('/verify-email');
    router = setup(null);
    expect(router.serializeUrl((await run(setupGuard)) as UrlTree)).toBe('/login');
  });
});
