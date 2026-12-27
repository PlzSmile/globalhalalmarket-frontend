import { Routes } from '@angular/router';
import { authGuard, guestGuard, setupGuard, unverifiedGuard } from './core/auth/guards';

export const routes: Routes = [
  // The bare address (/app/) must go to the dashboard (or, logged out, on to the login form). Without this the empty
  // path matched the auth layout below, which has no page for it: an empty card.
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    // Login, sign-up, password and invitation screens (matched before the Shell's catch-all).
    path: '',
    // Both layouts are lazy: keeps the first download small (the Shell brings sidenav, lists, menus and forms).
    loadComponent: () => import('./layout/auth-layout/auth-layout').then((m) => m.AuthLayout),
    children: [
      { path: 'login', title: 'Log in · Global Halal Market', canActivate: [guestGuard], loadComponent: () => import('./features/auth/login/login').then((m) => m.Login) },
      { path: 'register', title: 'Create account · Global Halal Market', canActivate: [guestGuard], loadComponent: () => import('./features/auth/register/register').then((m) => m.Register) },
      { path: 'forgot-password', title: 'Forgot password · Global Halal Market', canActivate: [guestGuard], loadComponent: () => import('./features/auth/forgot-password/forgot-password').then((m) => m.ForgotPassword) },
      { path: 'reset-password', title: 'New password · Global Halal Market', canActivate: [guestGuard], loadComponent: () => import('./features/auth/reset-password/reset-password').then((m) => m.ResetPassword) },
      { path: 'verify-email', title: 'Verify your email · Global Halal Market', canActivate: [unverifiedGuard], loadComponent: () => import('./features/auth/verify-email/verify-email').then((m) => m.VerifyEmail) },
      // 27 Dec 2026: the guards open this one when the server cannot answer (the address stays the wanted page).
      { path: 'unavailable', title: 'Please try again · Global Halal Market', loadComponent: () => import('./features/auth/unavailable/unavailable').then((m) => m.Unavailable) },
      { path: 'invitation/:token', title: 'Accept invitation · Global Halal Market', loadComponent: () => import('./features/auth/accept-invitation/accept-invitation').then((m) => m.AcceptInvitation) },
    ],
  },
  // 12 Nov 2026: first-run setup for a new sign-up (its own simple page: no menu until the account is set up).
  { path: 'setup', title: 'Set up your account · Global Halal Market', canActivate: [setupGuard], loadComponent: () => import('./features/setup/setup-wizard').then((m) => m.SetupWizard) },
  {
    path: '',
    loadComponent: () => import('./layout/shell/shell').then((m) => m.Shell),
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Dashboard · Global Halal Market', loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard) },
      { path: 'settings', title: 'Settings · Global Halal Market', loadComponent: () => import('./features/settings/settings').then((m) => m.Settings) },
      { path: 'products', title: 'Products · Global Halal Market', loadComponent: () => import('./features/products/products-list').then((m) => m.ProductsList) },
      { path: 'products/:id', title: 'Product · Global Halal Market', loadComponent: () => import('./features/products/product-detail').then((m) => m.ProductDetailPage) },
      { path: 'suppliers', title: 'Suppliers · Global Halal Market', loadComponent: () => import('./features/suppliers/suppliers-list').then((m) => m.SuppliersList) },
      { path: 'suppliers/follow-ups', title: 'Follow-ups · Global Halal Market', loadComponent: () => import('./features/suppliers/follow-ups').then((m) => m.FollowUps) },
      { path: 'suppliers/:id', title: 'Supplier · Global Halal Market', loadComponent: () => import('./features/suppliers/supplier-detail').then((m) => m.SupplierDetailPage) },
      { path: 'import', title: 'Import · Global Halal Market', loadComponent: () => import('./features/import/catalogue-import').then((m) => m.CatalogueImport) },
      { path: 'certificates', title: 'Certificates · Global Halal Market', loadComponent: () => import('./features/certificates/certificates-list').then((m) => m.CertificatesList) },
      { path: 'certificates/:id', title: 'Certificate · Global Halal Market', loadComponent: () => import('./features/certificates/certificate-detail').then((m) => m.CertificateDetailPage) },
      { path: 'actions', title: 'Actions · Global Halal Market', loadComponent: () => import('./features/actions/actions-list').then((m) => m.ActionsList) },
      { path: '**', redirectTo: 'dashboard' },
    ],
  },
];
