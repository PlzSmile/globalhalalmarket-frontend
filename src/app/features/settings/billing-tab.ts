import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { BillingApi } from '../../core/api/billing-api';
import { AccessService } from '../../core/billing/access.service';
import { Billing, BillingInterval, Invoice, OfferedPlan, PlanLimits, PlanOffer } from '../../core/models/billing';
import { PlanKey } from '../../core/models/auth';
import { ConfirmDialog } from '../../shared/ui/confirm-dialog';
import { ButtonWait } from '../../core/http/button-wait';
import { Skeleton } from '../../shared/ui/skeleton';

const POLL_MS = 3000;
const POLL_TIMES = 20;
const USAGE: readonly { key: keyof PlanLimits; label: string }[] = [
  { key: 'suppliers', label: 'suppliers' }, { key: 'markets', label: 'markets' }, { key: 'users', label: 'users (incl. invitations)' },
];

/** Phase 7a: plan, usage, choose or change plan, card, invoices, cancel. Only the owner can manage; everyone can see. */
@Component({
  selector: 'hs-billing-tab',
  imports: [DatePipe, Skeleton, MatCardModule, MatButtonModule, MatButtonToggleModule, MatIconModule, MatProgressBarModule, MatListModule],
  template: `
    <div class="settings-grid">
      @if (billing(); as b) {
        <mat-card appearance="outlined" class="hs-card">
          <mat-card-header><mat-card-title>Your plan</mat-card-title></mat-card-header>
          <mat-card-content class="billing__summary">
            <p class="billing__line">
              @switch (b.state) {
                @case ('trial') { Free trial with everything in {{ b.plan_label }}, until {{ b.ends_on | date: 'd MMMM y' }} }
                @case ('free') { Free {{ b.plan_label }} plan@if (b.ends_on) { — ends on {{ b.ends_on | date: 'd MMMM y' }}} }
                @case ('subscribed') { {{ b.plan_label }}, {{ b.interval === 'yearly' ? 'paid yearly' : 'paid monthly' }} }
                @case ('read_only') { Read-only — choose a plan to keep editing. Nothing has been deleted. }
              }
            </p>
            @if (b.state === 'trial') {
              <!-- 16 Dec 2026 (Bilal): say what the trial includes, so choosing a plan is clear. -->
              <p class="billing__note" data-test="trial-includes">
                @if (trialExtras(b).length) { Your trial includes {{ trialExtras(b).join(', ') }}. }
                When the trial ends nothing is deleted: choose a plan to keep editing.
              </p>
            }
            @if (waiting()) { <p class="billing__note" role="status">Thank you! We are confirming your payment with Stripe…</p> }
            @if (waitedTooLong()) { <p class="billing__note" role="status">Your payment is still being confirmed (a Direct Debit can take a few days). Please refresh in a minute.</p> }
            @if (b.past_due) { <p class="billing__alert" role="alert">Payment failed — please update your payment method. Stripe will try again.</p> }
            @if (b.cancelled && b.ends_on) { <p class="billing__note">Cancelled: your plan stays active until {{ b.ends_on | date: 'd MMMM y' }}.</p> }
            @if (b.next_payment && !b.cancelled) { <p class="billing__note">Next payment {{ b.next_payment.date | date: 'd MMMM y' }}.</p> }

            <ul class="billing__usage">
              @for (u of usage(); track u.key) {
                <li>
                  <span>{{ u.text }}</span>
                  @if (u.percent !== null) { <mat-progress-bar mode="determinate" [value]="u.percent" [attr.aria-label]="u.text" /> }
                  @if (u.over) { <span class="billing__over">You are over the {{ b.plan_label }} limit. Nothing was removed; adding more is paused.</span> }
                </li>
              }
            </ul>

            @if (b.can_manage && b.state === 'subscribed') {
              <div class="billing__actions">
                <button mat-stroked-button type="button" (click)="updateCard()" [disabled]="busy()">Payment method &amp; invoices</button>
                @if (b.cancelled) {
                  <button mat-stroked-button type="button" (click)="resume()" [disabled]="busy()">Keep my plan</button>
                } @else {
                  <button mat-stroked-button type="button" (click)="cancel()" [disabled]="busy()">Cancel plan</button>
                }
              </div>
            }
            @if (!b.can_manage) { <p class="billing__note">Only the account owner can change the plan.</p> }
          </mat-card-content>
        </mat-card>

        <mat-card appearance="outlined" class="hs-card">
          <mat-card-header><mat-card-title>Plans</mat-card-title></mat-card-header>
          <mat-card-content>
            <mat-button-toggle-group [value]="interval()" (change)="interval.set($event.value)" aria-label="Billing period" class="billing__toggle">
              <mat-button-toggle value="monthly">Monthly</mat-button-toggle>
              <mat-button-toggle value="yearly">Yearly</mat-button-toggle>
            </mat-button-toggle-group>
            <p class="billing__note">Prices in pounds sterling (GBP), excluding VAT. You pay on Stripe's secure page by card or Direct Debit.
              <a href="/pricing#every-plan" target="_blank" rel="noopener">See what every plan includes</a>.</p>
            <div class="billing__plans">
              @for (p of b.plans; track p.plan) {
                <section class="billing__plan" [class.billing__plan--current]="isCurrent(b, p)" [class.billing__plan--recommended]="p.plan === 'pro'">
                  @if (p.plan === 'pro') { <span class="billing__ribbon" data-test="recommended"><mat-icon svgIcon="check" aria-hidden="true" />Recommended</span> }
                  <h3>{{ p.name }}</h3>
                  @if (b.state === 'trial' && p.plan === b.plan) { <span class="billing__trial-tag" data-test="trial-plan">Same as your trial</span> }
                  <!-- 20 Dec 2026 (Bilal): the same price cards as /pricing, with the offer price, how long it lasts, then the normal price. -->
                  @if (price(p); as cents) {
                    @let deal = offer(p);
                    @let shown = deal ? deal.price : cents;
                    <p class="billing__price" [attr.data-test]="deal ? 'deal' : null">
                      <span class="billing__currency">£</span><span class="billing__whole">{{ whole(shown) }}</span>@if (pence(shown); as pp) {<span class="billing__pence">.{{ pp }}</span>}
                      <span class="billing__per">per {{ interval() === 'yearly' ? 'year' : 'month' }} excl. VAT</span>
                    </p>
                    @if (deal) {
                      @if (deal.lasts_for) {
                        <p class="billing__for">{{ deal.lasts_for }}</p>
                        <p class="billing__then">Then {{ money(cents) }} per {{ interval() === 'yearly' ? 'year' : 'month' }}</p>
                      } @else {
                        <p class="billing__then">Normally {{ money(cents) }} per {{ interval() === 'yearly' ? 'year' : 'month' }}</p>
                      }
                    }
                  } @else {
                    <p class="billing__price billing__price--none">Not offered {{ interval() }}</p>
                  }
                  @if (yearlySaving(p); as saved) { <p class="billing__save">You save {{ money(saved) }} a year</p> }
                  @if (p.description) { <p class="billing__note">{{ p.description }}</p> }
                  <ul class="billing__limits">
                    <li><mat-icon svgIcon="check" aria-hidden="true" />{{ p.limits.suppliers === null ? 'Unlimited suppliers' : p.limits.suppliers + ' suppliers' }}</li>
                    <li><mat-icon svgIcon="check" aria-hidden="true" />{{ p.limits.markets === null ? 'Every export market we follow' : (p.limits.markets === 1 ? '1 export market of your choice' : p.limits.markets + ' export markets of your choice') }}</li>
                    <li><mat-icon svgIcon="check" aria-hidden="true" />{{ p.limits.users }} users</li>
                    @for (e of p.extras; track e) { <li class="billing__extra"><mat-icon svgIcon="check" aria-hidden="true" />{{ e }}</li> }
                    <li><mat-icon svgIcon="check" aria-hidden="true" />Everything in “Every plan includes” below</li>
                  </ul>
                  @if (b.can_manage) {
                    <!-- Buttons line up at the bottom of each card, like /pricing (Bilal, 20 Dec 2026). -->
                    @if (isCurrent(b, p)) {
                      <span class="billing__current">Your plan</span>
                    } @else if (canBuy(p) && !b.cancelled) {
                      <button mat-flat-button type="button" (click)="choose(b, p)" [disabled]="busy() || waiting()">{{ b.state === 'subscribed' ? 'Switch to ' + p.name : 'Choose ' + p.name }}</button>
                    }
                  }
                </section>
              }
            </div>
            @if (b.every_plan.length) {
              <!-- 20 Dec 2026 (Bilal): the list behind "Everything in Every plan includes", same as /pricing. -->
              <section class="billing__every" aria-labelledby="every-plan" data-test="every-plan">
                <h3 id="every-plan">Every plan includes</h3>
                <ul>
                  @for (f of b.every_plan; track f.name) {
                    <li><mat-icon svgIcon="check" aria-hidden="true" /><div><strong>{{ f.name }}</strong><span>{{ f.text }}</span></div></li>
                  }
                </ul>
              </section>
            }
          </mat-card-content>
        </mat-card>

        @if (b.can_manage && invoices().length > 0) {
          <mat-card appearance="outlined" class="hs-card">
            <mat-card-header><mat-card-title>Invoices</mat-card-title></mat-card-header>
            <mat-card-content>
              <mat-list>
                @for (i of invoices(); track i.id) {
                  <mat-list-item>
                    <span matListItemTitle>{{ i.date | date: 'd MMM y' }} — {{ money(i.total) }}</span>
                    <button mat-button matListItemMeta type="button" (click)="openInvoice(i)">View</button>
                  </mat-list-item>
                }
              </mat-list>
            </mat-card-content>
          </mat-card>
        }
      } @else if (failed()) {
        <p class="billing__alert" role="alert">Billing could not be loaded. Please refresh the page.</p>
      } @else {
        <hs-skeleton kind="detail" label="Loading billing" />
      }
    </div>
  `,
  styles: `
    .billing__line { margin: 0; font-weight: var(--weight-medium); }
    .billing__note { margin: var(--space-1) 0 0; font-size: var(--text-sm); color: var(--color-text-muted); }
    .billing__alert { margin: var(--space-2) 0 0; padding: var(--space-2) var(--space-3); border-radius: var(--radius-sm);
      background: var(--color-danger-bg); color: var(--color-danger-fg); border: 1px solid var(--color-danger-border); }
    .billing__usage { list-style: none; margin: var(--space-4) 0 0; padding: 0; display: grid; gap: var(--space-3); }
    .billing__usage li { display: grid; gap: var(--space-1); }
    .billing__over { font-size: var(--text-sm); color: var(--color-warning-fg); }
    .billing__actions { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-4); }
    .billing__toggle { margin-bottom: var(--space-2); --mat-button-toggle-height: var(--touch-target); }
    .billing__toggle ::ng-deep .mat-button-toggle-button { min-height: var(--touch-target); }
    .billing__plans { display: grid; gap: var(--space-5) var(--space-3); margin-top: var(--space-5); grid-template-columns: 1fr; }
    @media (min-width: 768px) { .billing__plans { grid-template-columns: repeat(3, 1fr); } }
    .billing__plan { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-4); border: 1px solid var(--color-border); border-radius: var(--radius-md); }
    .billing__plan--current { border-color: var(--color-primary); box-shadow: inset 0 0 0 1px var(--color-primary); }
    /* Pro is the plan we suggest (Bilal, 3 Nov 2026): a soft green card with a tag on its top edge. */
    .billing__plan { position: relative; }
    .billing__plan--recommended { border-color: var(--color-primary); background: linear-gradient(180deg, var(--color-primary-soft), var(--color-surface) 45%); box-shadow: var(--shadow-card); }
    .billing__ribbon { position: absolute; top: 0; right: var(--space-4); transform: translateY(-50%); display: inline-flex; align-items: center; gap: var(--space-1);
      padding: var(--space-1) var(--space-3); border-radius: var(--radius-pill); background: var(--color-primary); color: var(--color-primary-contrast);
      font-size: var(--text-xs); font-weight: var(--weight-semibold); letter-spacing: 0.02em; box-shadow: 0 4px 10px -4px var(--color-primary); }
    .billing__ribbon mat-icon { width: 14px; height: 14px; }
    .billing__plan h3 { margin: 0; font-size: var(--text-lg); }
    .billing__price { margin: 0; display: flex; align-items: baseline; flex-wrap: wrap; gap: 0 2px; line-height: 1; color: var(--color-text); }
    .billing__currency, .billing__pence { font-size: var(--text-xl); font-weight: var(--weight-bold); }
    .billing__whole { font-size: var(--text-4xl, 2.75rem); font-weight: var(--weight-bold); letter-spacing: var(--tracking-tight); }
    .billing__per { margin-inline-start: var(--space-2); font-size: var(--text-sm); font-weight: var(--weight-semibold); }
    .billing__price--none { font-size: var(--text-sm); color: var(--color-text-muted); }
    .billing__for { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); }
    .billing__then { margin: 0; font-size: var(--text-base); font-weight: var(--weight-bold); }
    .billing__plan > button, .billing__plan > .billing__current { margin-top: auto; }
    .billing__plan > button { width: 100%; }
    .billing__limits { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-1); font-size: var(--text-sm); }
    .billing__limits li { display: flex; align-items: flex-start; gap: var(--space-2); }
    .billing__limits mat-icon { flex: none; width: 16px; height: 16px; margin-top: 2px; color: var(--color-primary); }
    .billing__extra { font-weight: var(--weight-medium); }
    .billing__save { margin: 0; font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--color-success-fg); }
    .billing__trial-tag { justify-self: start; width: fit-content; padding: 2px var(--space-2); border-radius: var(--radius-pill); background: light-dark(var(--brand-100), var(--color-primary-soft)); color: var(--color-text); font-size: var(--text-sm); font-weight: var(--weight-semibold); }
.billing__every { margin-top: var(--space-6); }
    .billing__every h3 { margin: 0 0 var(--space-3); font-size: var(--text-lg); }
    .billing__every ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); grid-template-columns: 1fr; }
    @media (min-width: 768px) { .billing__every ul { grid-template-columns: repeat(2, 1fr); } }
    @media (min-width: 1200px) { .billing__every ul { grid-template-columns: repeat(3, 1fr); } }
    .billing__every li { display: flex; gap: var(--space-2); align-items: flex-start; }
    .billing__every mat-icon { flex: none; width: 18px; height: 18px; margin-top: 2px; color: var(--color-primary); }
    .billing__every div { display: grid; gap: 2px; }
    .billing__every strong { font-size: var(--text-sm); font-weight: var(--weight-semibold); }
    .billing__every span { font-size: var(--text-sm); color: var(--color-text-muted); }
    @media (max-width: 767px) { .billing__every strong, .billing__every span { font-size: var(--text-base); } }
        .billing__current { font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--color-primary); }
    button { min-height: var(--touch-target); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillingTab implements OnInit {
  private readonly buttonWait = inject(ButtonWait);
  private readonly api = inject(BillingApi);
  private readonly access = inject(AccessService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly billing = signal<Billing | null>(null);
  protected readonly invoices = signal<readonly Invoice[]>([]);
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);
  protected readonly waiting = signal(false);
  protected readonly waitedTooLong = signal(false);
  protected readonly interval = signal<BillingInterval>('monthly');

  protected readonly usage = computed(() => {
    const b = this.billing();
    if (b === null) {
      return [];
    }
    return USAGE.map(({ key, label }) => {
      const used = b.usage[key];
      const limit = b.limits[key];
      return {
        key,
        text: limit === null ? `${used} ${label}` : `${used} of ${limit} ${label}`,
        percent: limit === null ? null : Math.min(100, Math.round((used / Math.max(1, limit)) * 100)),
        over: limit !== null && used > limit,
      };
    });
  });

  async ngOnInit(): Promise<void> {
    await this.load();
    const checkout = this.route.snapshot.queryParamMap.get('checkout');
    if (checkout === 'success' && this.billing()?.state !== 'subscribed') {
      void this.poll();
    } else if (checkout === 'failed') {
      this.snackBar.open('Stripe could not be reached, so the payment page did not open. Please try again.', 'Close', { duration: 8000 });
    }
  }

  protected price(p: OfferedPlan): number | null {
    return this.interval() === 'yearly' ? p.yearly : p.monthly;
  }

  /** The offer price for the shown period, or null (no offer, or it does not cover this plan and period). */
  protected offer(p: OfferedPlan): PlanOffer | null {
    return (this.interval() === 'yearly' ? p.offer_yearly : p.offer_monthly) ?? null;
  }

  protected whole(pence: number): string {
    return Math.floor(pence / 100).toLocaleString('en-GB');
  }

  /** "99" for £14.99; null for a whole-pound price (shown as £15, like /pricing). */
  protected pence(pence: number): string | null {
    return pence % 100 === 0 ? null : String(pence % 100).padStart(2, '0');
  }

  /** Pence saved a year by paying yearly; shown only on the Yearly view, like the public Pricing page. */
  protected yearlySaving(p: OfferedPlan): number | null {
    if (this.interval() !== 'yearly' || p.monthly === null || p.yearly === null || p.monthly * 12 <= p.yearly) {
      return null;
    }
    return p.monthly * 12 - p.yearly;
  }

  protected canBuy(p: OfferedPlan): boolean {
    return this.interval() === 'yearly' ? p.can_buy_yearly : p.can_buy_monthly;
  }

  /** What the trial's plan adds on top of its limits (its extras on the plan cards). */
  protected trialExtras(b: Billing): readonly string[] {
    return (b.plans.find((p) => p.plan === b.plan)?.extras ?? []).map((e) => e.charAt(0).toLowerCase() + e.slice(1)); // mid-sentence
  }

  protected isCurrent(b: Billing, p: OfferedPlan): boolean {
    return b.state === 'subscribed' && b.plan === p.plan && b.interval === this.interval();
  }

  protected money(pence: number): string {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: pence % 100 === 0 ? 0 : 2 }).format(pence / 100);
  }

  protected async choose(b: Billing, p: OfferedPlan): Promise<void> {
    if (b.state !== 'subscribed') {
      const promo = this.route.snapshot.queryParamMap.get('promo'); // from a /pricing?promo=CODE link; the server applies it if it fits
      this.buttonWait.hold();
      window.location.assign(this.api.checkoutUrl(p.plan, this.interval()) + (promo ? `?promo=${encodeURIComponent(promo)}` : ''));
      return;
    }
    const ok = await this.confirm(`Switch to ${p.name}?`, `We charge or credit the difference for the rest of this period straight away.`, `Switch to ${p.name}`);
    if (ok) {
      await this.run(() => this.api.swap(p.plan as PlanKey, this.interval()), `Your plan is now ${p.name}.`);
    }
  }

  protected async cancel(): Promise<void> {
    const ok = await this.confirm('Cancel your plan?', 'Your plan stays active until the end of the period you have paid for. After that your account becomes read-only; nothing is deleted.', 'Cancel plan');
    if (ok) {
      await this.run(() => this.api.cancel(), 'Your plan is cancelled at the end of the period.');
    }
  }

  protected async resume(): Promise<void> {
    await this.run(() => this.api.resume(), 'Your plan continues.');
  }

  protected async updateCard(): Promise<void> {
    this.busy.set(true);
    try {
      const url = await firstValueFrom(this.api.paymentMethodUrl());
      this.buttonWait.hold();
      window.location.assign(url);
    } catch {
      this.snackBar.open('Stripe could not be reached. Please try again.', 'Close', { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }

  protected async openInvoice(i: Invoice): Promise<void> {
    try {
      window.open(await firstValueFrom(this.api.invoiceUrl(i.id)), '_blank', 'noopener');
    } catch {
      this.snackBar.open('The invoice could not be opened. Please try again.', 'Close', { duration: 6000 });
    }
  }

  private async load(): Promise<void> {
    try {
      const b = await firstValueFrom(this.api.show(this.route.snapshot.queryParamMap.get('promo')));
      this.billing.set(b);
      if (b.interval !== null) {
        this.interval.set(b.interval);
      }
      if (b.can_manage && b.state === 'subscribed') {
        this.invoices.set(await firstValueFrom(this.api.invoices()));
      }
    } catch {
      this.failed.set(true);
    }
  }

  /** After Stripe's checkout the webhook may arrive a few seconds later: check every 3 s for up to a minute. */
  private async poll(): Promise<void> {
    this.waiting.set(true);
    let stopped = false;
    this.destroyRef.onDestroy(() => (stopped = true));
    for (let i = 0; i < POLL_TIMES && !stopped; i++) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      try {
        const b = await firstValueFrom(this.api.show());
        this.billing.set(b);
        if (b.state === 'subscribed') {
          this.waiting.set(false);
          void this.access.refresh();
          return;
        }
      } catch {
        // keep trying
      }
    }
    this.waiting.set(false);
    this.waitedTooLong.set(!stopped);
  }

  private async run(action: () => ReturnType<BillingApi['cancel']>, done: string): Promise<void> {
    this.busy.set(true);
    try {
      this.billing.set(await firstValueFrom(action()));
      void this.access.refresh();
      this.snackBar.open(done, 'Close', { duration: 6000 });
    } catch {
      this.snackBar.open('That did not work. Please try again.', 'Close', { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }

  private async confirm(title: string, message: string, confirmLabel: string): Promise<boolean> {
    const ref = this.dialog.open(ConfirmDialog, { data: { title, message, confirmLabel }, maxWidth: '32rem' });
    return (await firstValueFrom(ref.afterClosed())) === true;
  }
}
