import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { OnboardingCard } from './onboarding-card';
import { OnboardingStep } from '../../core/models/dashboard';

const STEPS: readonly OnboardingStep[] = [
  { key: 'markets', status: 'todo' },
  { key: 'team', status: 'todo' },
  { key: 'products', status: 'coming_soon' },
  { key: 'suppliers', status: 'coming_soon' },
  { key: 'certificates', status: 'coming_soon' },
];

function render(canManage: boolean, steps: readonly OnboardingStep[] = STEPS) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(OnboardingCard);
  fixture.componentRef.setInput('steps', steps);
  fixture.componentRef.setInput('canManage', canManage);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('OnboardingCard', () => {
  it('shows all five steps and how many are done', () => {
    const { el } = render(true, [{ key: 'markets', status: 'done' }, ...STEPS.slice(1)]);
    for (const title of ['Choose your export markets', 'Invite your team', 'Add your products', 'Add your suppliers', 'Get the halal certificates']) {
      expect(el.textContent).toContain(title);
    }
    expect(el.textContent).toContain('1 of 4 done');
    expect(el.querySelector('[data-test="step-markets"]')?.textContent).toContain('Done');
  });

  it('gives owners and admins actions, and emits chooseMarkets', () => {
    const { fixture, el } = render(true);
    const choose = vi.fn();
    fixture.componentInstance.chooseMarkets.subscribe(choose);
    (el.querySelector('[data-test="choose-markets"]') as HTMLButtonElement).click();
    expect(choose).toHaveBeenCalled();
    expect(el.querySelector('[data-test="invite-team"]')?.getAttribute('href')).toContain('/settings?tab=team');
  });

  it('tells members to ask an owner or admin, with no buttons', () => {
    const { el } = render(false);
    expect(el.querySelector('[data-test="choose-markets"]')).toBeNull();
    expect(el.querySelector('[data-test="invite-team"]')).toBeNull();
    expect(el.textContent).toContain('Ask an owner or admin to choose');
  });

  it('links the products and suppliers steps when they are to do, for every role', () => {
    const steps: readonly OnboardingStep[] = [
      { key: 'markets', status: 'done' }, { key: 'team', status: 'done' },
      { key: 'products', status: 'todo' }, { key: 'suppliers', status: 'todo' }, { key: 'certificates', status: 'coming_soon' },
    ];
    const { el } = render(false, steps);
    expect(el.querySelector('[data-test="add-products"]')?.getAttribute('href')).toContain('/products');
    expect(el.querySelector('[data-test="add-suppliers"]')?.getAttribute('href')).toContain('/suppliers');
  });

  it('marks later steps as Coming soon without actions', () => {
    const { el } = render(true);
    const products = el.querySelector('[data-test="step-products"]') as HTMLElement;
    expect(products.textContent).toContain('Coming soon');
    expect(products.querySelector('button, a')).toBeNull();
  });

  it('links the certificates step when it is to do', () => {
    const steps: readonly OnboardingStep[] = [
      { key: 'markets', status: 'done' }, { key: 'team', status: 'done' },
      { key: 'products', status: 'done' }, { key: 'suppliers', status: 'done' }, { key: 'certificates', status: 'todo' },
    ];
    const { el } = render(false, steps);
    expect(el.querySelector('[data-test="ask-supplier"]')?.getAttribute('href')).toBe('/suppliers');
    expect(el.querySelector('[data-test="add-certificates"]')?.getAttribute('href')).toBe('/certificates?add=1');
  });

  it('says that a certificate waits for a review instead of asking for one more (27 Dec 2026)', () => {
    const { fixture, el } = render(true, STEPS.map((s) => ({ ...s, status: s.key === 'certificates' ? 'todo' as const : 'done' as const })));
    fixture.componentRef.setInput('pending', 1);
    fixture.detectChanges();
    expect(el.textContent).toContain('1 certificate is waiting for your review');
    expect(el.querySelector('[data-test="review-certificates"]')?.getAttribute('href')).toBe('/certificates?status=pending');
    expect(el.querySelector('[data-test="add-certificates"]')).toBeNull();
  });

  it('marks one next step, keeps the optional team last and does not count it (27 Dec 2026)', () => {
    const { el } = render(true, STEPS.map((s) => ({ ...s, status: s.key === 'markets' ? 'done' as const : 'todo' as const })));
    expect(el.querySelectorAll('[data-test="next-tag"]').length).toBe(1);
    expect(el.querySelector('[data-test="step-products"]')?.textContent).toContain('Next step');
    expect([...el.querySelectorAll('li')].at(-1)?.textContent).toContain('Invite your team (optional)');
    expect(el.textContent).toContain('1 of 4 done');
  });

  it('offers a CSV import on the products step to owners and admins', () => {
    const steps: readonly OnboardingStep[] = [
      { key: 'markets', status: 'done' }, { key: 'team', status: 'done' },
      { key: 'products', status: 'todo' }, { key: 'suppliers', status: 'todo' }, { key: 'certificates', status: 'todo' },
    ];
    const owner = render(true, steps);
    expect(owner.el.querySelector('[data-test="import-products"]')?.getAttribute('href')).toContain('/import');

    TestBed.resetTestingModule();
    const member = render(false, steps);
    expect(member.el.querySelector('[data-test="import-products"]')).toBeNull();
  });
});
