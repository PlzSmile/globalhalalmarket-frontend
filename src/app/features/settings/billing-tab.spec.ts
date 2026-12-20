import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { BillingTab } from './billing-tab';
import { BillingApi } from '../../core/api/billing-api';
import { AccessService } from '../../core/billing/access.service';
import { Billing, OfferedPlan } from '../../core/models/billing';
import { settle } from '../../../testing/settle';

const STARTER: OfferedPlan = { plan: 'starter', name: 'Starter', description: null, extras: [], limits: { suppliers: 50, markets: 2, users: 2 }, monthly: 3900, yearly: 39000, can_buy_monthly: true, can_buy_yearly: true, offer_monthly: null, offer_yearly: null };
const PRO: OfferedPlan = { plan: 'pro', name: 'Pro', description: null, extras: ['Audit pack PDF for each product'], limits: { suppliers: null, markets: 3, users: 5 }, monthly: 7900, yearly: 79000, can_buy_monthly: true, can_buy_yearly: true, offer_monthly: null, offer_yearly: null };
const BASE: Billing = {
  state: 'trial', plan: 'pro', plan_label: 'Pro', interval: null, ends_on: '2026-11-01', next_payment: null, cancelled: false, past_due: false, can_manage: true,
  usage: { suppliers: 3, markets: 2, users: 1 }, limits: { suppliers: null, markets: 3, users: 5 }, plans: [STARTER, PRO],
  every_plan: [{ name: 'Certificate PDF reading', text: 'Upload a PDF and the body, number and dates are filled in for you to check.' }],
};

async function render(billing: Billing, query: Record<string, string> = {}, api: Partial<Record<keyof BillingApi, unknown>> = {}) {
  const billingApi = { show: vi.fn(() => of(billing)), invoices: vi.fn(() => of([])), checkoutUrl: vi.fn(() => '/billing/checkout/x/y'), ...api };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: BillingApi, useValue: billingApi },
      { provide: AccessService, useValue: { refresh: vi.fn() } },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
    ],
  });
  const fixture = TestBed.createComponent(BillingTab);
  await settle(fixture);
  return { fixture, billingApi, text: () => (fixture.nativeElement as HTMLElement).textContent ?? '' };
}

describe('BillingTab', () => {
  it('shows the trial end, usage and plan prices', async () => {
    const { text } = await render(BASE);
    expect(text()).toContain('Free trial with everything in Pro, until 1 November 2026');
    expect(text()).toContain('3 suppliers'); // unlimited on the trial
    expect(text()).toContain('2 of 3 markets');
    expect(text()).toContain('£39');
    expect(text()).toContain('Prices in pounds sterling (GBP)');
    expect(text()).toContain('Choose Starter');
  });

  it('shows the offer price, how long it lasts and the normal price, like /pricing (20 Dec 2026)', async () => {
    const { fixture, text } = await render({ ...BASE, plans: [{ ...STARTER, monthly: 1999, offer_monthly: { price: 999, lasts_for: 'for the first 3 months' } }, PRO] });
    const deal = (fixture.nativeElement as HTMLElement).querySelector('[data-test="deal"]');
    expect(deal?.textContent?.replace(/\s+/g, '')).toContain('£9.99permonthexcl.VAT');
    expect(text()).toContain('for the first 3 months');
    expect(text()).toContain('Then £19.99 per month');
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('[data-test="deal"]').length).toBe(1); // Pro has no offer
  });

  it('asks for the prices of a /pricing?promo= code', async () => {
    const { billingApi } = await render(BASE, { promo: 'LAUNCH20' });
    expect(billingApi.show).toHaveBeenCalledWith('LAUNCH20');
  });

  it('plan cards show the same extras and wording as the public Pricing page (5 Dec 2026)', async () => {
    const { text } = await render(BASE);
    expect(text()).toContain('2 export markets of your choice');
    expect(text()).toContain('Unlimited suppliers');
    expect(text()).toContain('Audit pack PDF for each product');
    expect(text()).toContain('Everything in “Every plan includes” below');
    expect(text()).toContain('Every plan includes');
    expect(text()).toContain('Certificate PDF reading');
    expect(text()).toContain('the body, number and dates are filled in');
    expect(text()).not.toContain('You save'); // only on the Yearly view
  });

  it('on the Yearly view a plan shows what paying yearly saves', async () => {
    const { text } = await render({ ...BASE, state: 'subscribed', interval: 'yearly', ends_on: null,
      plans: [{ ...STARTER, yearly: 39000 }] });
    expect(text()).toContain('You save £78 a year'); // 12 × £39 = £468, yearly £390
  });

  it('shows "of" and an over-the-limit line on Starter', async () => {
    const { text } = await render({ ...BASE, state: 'subscribed', plan: 'starter', plan_label: 'Starter', interval: 'monthly', ends_on: null,
      usage: { suppliers: 64, markets: 2, users: 1 }, limits: { suppliers: 50, markets: 2, users: 2 } });
    expect(text()).toContain('64 of 50 suppliers');
    expect(text()).toContain('You are over the Starter limit');
    expect(text()).toContain('Your plan');
    expect(text()).toContain('Switch to Pro');
    expect(text()).toContain('Cancel plan');
    expect(text()).toContain('Payment method & invoices');
  });

  it('on a cancelled plan offers Keep my plan instead of switching', async () => {
    const { text } = await render({ ...BASE, state: 'subscribed', plan: 'starter', plan_label: 'Starter', interval: 'monthly', cancelled: true, ends_on: '2026-11-18' });
    expect(text()).toContain('Keep my plan');
    expect(text()).toContain('stays active until 18 November 2026');
    expect(text()).not.toContain('Switch to Pro');
  });

  it('hides every management button when the user is not the owner', async () => {
    const { text } = await render({ ...BASE, can_manage: false });
    expect(text()).toContain('Only the account owner can change the plan');
    expect(text()).not.toContain('Choose Starter');
  });

  it('asks to update the payment method when a payment failed', async () => {
    const { text } = await render({ ...BASE, state: 'subscribed', interval: 'monthly', past_due: true, ends_on: null });
    expect(text()).toContain('Payment failed — please update your payment method');
  });

  it('after the checkout it checks until the subscription arrives', async () => {
    vi.useFakeTimers();
    try {
      const show = vi.fn().mockReturnValueOnce(of(BASE)).mockReturnValueOnce(of(BASE)).mockReturnValue(of({ ...BASE, state: 'subscribed', interval: 'monthly', ends_on: null }));
      const { fixture, text } = await renderWithTimers({ checkout: 'success' }, show);
      expect(text()).toContain('We are confirming your payment');
      await vi.advanceTimersByTimeAsync(3000);
      await vi.advanceTimersByTimeAsync(3000);
      fixture.detectChanges();
      expect(text()).not.toContain('We are confirming your payment');
      expect(text()).toContain('Pro, paid monthly');
      expect(show).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('BillingTab after a failed checkout start', () => {
  it('says the payment page did not open', async () => {
    const { fixture } = await render(BASE, { checkout: 'failed' });
    expect(document.body.textContent).toContain('the payment page did not open');
    fixture.destroy();
  });

  // 16 Dec 2026 (Bilal): the trial says what it includes and which plan card matches it.
  it('says what the trial includes and marks the plan it matches', async () => {
    const { fixture, text } = await render(BASE);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="trial-includes"]')?.textContent).toContain('Your trial includes audit pack PDF for each product.');
    expect(text()).toContain('When the trial ends nothing is deleted');
    const tags = el.querySelectorAll('[data-test="trial-plan"]');
    expect(tags.length).toBe(1);
    expect(tags[0].closest('section')?.querySelector('h3')?.textContent).toBe('Pro');
    expect(text()).not.toContain('—'); // no dashes in copy
  });

  it('shows no trial line once subscribed', async () => {
    const { fixture } = await render({ ...BASE, state: 'subscribed', interval: 'monthly' });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="trial-includes"]')).toBeNull();
    expect(el.querySelector('[data-test="trial-plan"]')).toBeNull();
  });
});

async function renderWithTimers(query: Record<string, string>, show: ReturnType<typeof vi.fn>) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: BillingApi, useValue: { show, invoices: vi.fn(() => of([])) } },
      { provide: AccessService, useValue: { refresh: vi.fn() } },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
    ],
  });
  const fixture = TestBed.createComponent(BillingTab);
  fixture.detectChanges();
  await vi.advanceTimersByTimeAsync(0);
  fixture.detectChanges();
  return { fixture, text: () => (fixture.nativeElement as HTMLElement).textContent ?? '' };
}
