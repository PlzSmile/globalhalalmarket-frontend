import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { MatTabsModule } from '@angular/material/tabs';
import { MarketsTab } from './markets-tab';
import { RemindersTab } from './reminders-tab';
import { ProfileTab } from './profile-tab';
import { TeamTab } from './team-tab';
import { BillingTab } from './billing-tab';
import { ActivityTab } from './activity-tab';
import { BrandingForm } from './branding-form';
import { EmailTemplatesTab } from './email-templates-tab';
import { QuestionsTab } from './questions-tab';
import { AuthService } from '../../core/auth/auth.service';

const TABS = ['profile', 'team', 'markets', 'reminders', 'billing', 'branding', 'emails', 'questions', 'activity'] as const;

@Component({
  selector: 'hs-settings',
  imports: [MatTabsModule, ProfileTab, TeamTab, MarketsTab, RemindersTab, BillingTab, BrandingForm, EmailTemplatesTab, QuestionsTab, ActivityTab],
  template: `
    <h1 class="page-title">Settings</h1>
    <mat-tab-group [selectedIndex]="tab()" (selectedIndexChange)="showTab($event)" mat-stretch-tabs="false" animationDuration="0ms">
      <mat-tab label="Profile"><hs-profile-tab /></mat-tab>
      <mat-tab label="Team"><hs-team-tab /></mat-tab>
      <mat-tab label="Markets"><hs-markets-tab /></mat-tab>
      <mat-tab label="Reminders"><hs-reminders-tab /></mat-tab>
      <mat-tab label="Billing"><ng-template matTabContent><hs-billing-tab /></ng-template></mat-tab>
      @if (auth.canManageTeam()) {
        <!-- 12 Nov 2026: the company's own logo and details that suppliers see. -->
        <mat-tab label="Branding"><ng-template matTabContent><div class="settings-grid"><hs-branding-form /></div></ng-template></mat-tab>
        <!-- 12 Nov 2026: the supplier emails in the customer's own words (like Xero's email templates). -->
        <mat-tab label="Email templates"><ng-template matTabContent><hs-email-templates-tab /></ng-template></mat-tab>
        <!-- 26 Dec 2026: the halal questions for suppliers and their answers. -->
        <mat-tab label="Supplier questions"><ng-template matTabContent><hs-questions-tab /></ng-template></mat-tab>
        <mat-tab label="Activity"><ng-template matTabContent><hs-activity-tab /></ng-template></mat-tab>
      }
    </mat-tab-group>
  `,
  styles: `
    .page-title { font-size: var(--text-2xl); margin: 0 0 var(--space-4); }
    :host ::ng-deep .settings-grid { display: grid; gap: var(--space-4); padding-top: var(--space-4); }
    :host ::ng-deep .settings-form { display: grid; gap: var(--space-2); justify-items: start; }
    :host ::ng-deep .settings-form mat-form-field { width: 100%; }
    @media (min-width: 1200px) { /* two fields in a row, so the page has no empty third */
      :host ::ng-deep .settings-form { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: var(--space-4); }
      :host ::ng-deep .settings-form > :not(mat-form-field) { grid-column: 1 / -1; }
    }
    :host ::ng-deep .team__invite { margin-inline-start: auto; min-height: var(--touch-target); }
    :host ::ng-deep .team__role { min-width: 8rem; }
    :host ::ng-deep .team__invites { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
    :host ::ng-deep .team__invite-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2);
      padding-block: var(--space-2); border-bottom: 1px solid var(--color-border); }
    :host ::ng-deep .team__invite-actions { display: flex; gap: var(--space-2); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings {
  protected readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  /** ?tab=profile|team|markets|reminders|billing|branding|emails|questions|activity opens that tab (links from the dashboard and,
   * since 22 Dec 2026, the sidebar, also while Settings is already open); anything else opens Profile. */
  protected readonly tab = toSignal(
    this.route.queryParamMap.pipe(map((p) => Math.max(0, TABS.indexOf(p.get('tab') as (typeof TABS)[number])))),
    { initialValue: 0 },
  );

  /** A tab chosen on the page goes into the address too, so the sidebar marks it and a reload keeps it. */
  protected showTab(index: number): void {
    if (index === this.tab()) return;
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: index === 0 ? null : TABS[index] }, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
