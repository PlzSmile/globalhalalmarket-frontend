import { Component } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Location } from '@angular/common';
import { vi } from 'vitest';
import { authGuard } from '../../../core/auth/guards';
import { AuthService } from '../../../core/auth/auth.service';
import { Unavailable } from './unavailable';

@Component({ template: 'the supplier page' })
class SupplierPage {}

@Component({ template: 'the login page' })
class LoginPage {}

const user = { id: 1, name: 'A', email: 'a@x.com', role: 'member', email_verified: true, company: { id: 1, name: 'C' } };

/** 27 Dec 2026: a busy or unreachable server must not look like "you were logged out". */
describe('Unavailable', () => {
  const ensureLoaded = vi.fn();

  beforeEach(() => {
    ensureLoaded.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'suppliers/:id', canActivate: [authGuard], component: SupplierPage },
          { path: 'login', component: LoginPage },
          { path: 'unavailable', component: Unavailable },
        ], withComponentInputBinding()),
        { provide: AuthService, useValue: { ensureLoaded } },
      ],
    });
  });

  const text = (h: RouterTestingHarness): string => h.routeNativeElement?.textContent ?? '';
  const retry = async (h: RouterTestingHarness): Promise<void> => {
    h.routeNativeElement?.querySelector<HTMLButtonElement>('[data-test="try-again"]')?.click();
    await h.fixture.whenStable();
  };

  it('says to wait a minute after too many requests, and opens the wanted page on Try again', async () => {
    ensureLoaded.mockRejectedValueOnce(new HttpErrorResponse({ status: 429 })).mockResolvedValue(user);
    const h = await RouterTestingHarness.create('/suppliers/7');
    expect(text(h)).toContain('Please wait a minute');
    expect(text(h)).not.toContain('the login page');

    await retry(h);
    await vi.waitFor(() => expect(text(h)).toContain('the supplier page'));
    expect(TestBed.inject(Location).path()).toBe('/suppliers/7');
  });

  it('says so when Try again does not help yet', async () => {
    ensureLoaded.mockRejectedValue(new HttpErrorResponse({ status: 503 }));
    const h = await RouterTestingHarness.create('/suppliers/7');
    expect(text(h)).toContain('We cannot open this page right now');
    expect(text(h)).not.toContain('Still not working');

    await retry(h);
    await vi.waitFor(() => { h.detectChanges(); expect(text(h)).toContain('Still not working'); });
  });

  it('opened directly, Try again goes to the dashboard and never to another site', async () => {
    const h = await RouterTestingHarness.create('/unavailable?returnUrl=//evil.example');
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await retry(h);
    expect(go).toHaveBeenCalledWith('/dashboard');
  });
});
