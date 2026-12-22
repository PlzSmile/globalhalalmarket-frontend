import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors, withXsrfConfiguration } from '@angular/common/http';
import { NavigationEnd, PreloadAllModules, provideRouter, Router, withComponentInputBinding, withPreloading } from '@angular/router';
import { filter } from 'rxjs';
import { registerIcons } from './core/icons/icons';
import { ButtonWait, buttonWaitInterceptor } from './core/http/button-wait';
import { apiInterceptor } from './core/http/api.interceptor';
import { AuthService } from './core/auth/auth.service';
import { routes } from './app.routes';

/**
 * A new page starts at the top, but a change of only the query (a dashboard count filtering the table, a tab, a page
 * of results) keeps the scroll position, so the page can glide to what changed (Bilal, 3 Nov 2026).
 */
function scrollToTopOnNewPage(): void {
  let lastPath = '';
  inject(Router).events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => {
    const path = e.urlAfterRedirects.split(/[?#]/)[0];
    if (path !== lastPath) {
      lastPath = path;
      globalThis.scrollTo?.({ top: 0 });
    }
  });
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // 15 Nov 2026 (Bilal: "the sidebar takes time to move"): every page's code is fetched quietly after the first
    // page shows, so a click opens the next page at once instead of waiting for its file to download. No View
    // Transitions: they froze the whole screen until the new page's API calls finished (the slide is CSS now, shell.scss).
    provideRouter(routes, withComponentInputBinding(), withPreloading(PreloadAllModules)),
    provideAppInitializer(scrollToTopOnNewPage),
    // Laravel Sanctum SPA auth: send the XSRF-TOKEN cookie back as X-XSRF-TOKEN.
    provideHttpClient(withFetch(), withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }), withInterceptors([buttonWaitInterceptor, apiInterceptor])),
    provideAppInitializer(() => inject(ButtonWait).start()), // dots on the pressed button while the server works
    provideAppInitializer(registerIcons),
    // Know who is logged in before the first route renders (a failure just means "logged out").
    provideAppInitializer(() => inject(AuthService).ensureLoaded().then(() => undefined, () => undefined)),
  ],
};
