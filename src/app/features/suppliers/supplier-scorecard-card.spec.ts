import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SupplierScorecardCard } from './supplier-scorecard-card';
import { SupplierScorecard } from '../../core/models/scorecard';
import { SCORECARD } from '../../../testing/scorecard';

function render(scorecard: SupplierScorecard) {
  const fixture = TestBed.createComponent(SupplierScorecardCard);
  fixture.componentRef.setInput('scorecard', scorecard);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('SupplierScorecardCard', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  it('shows the label, why, the certificates and the usual reply time', () => {
    const { el } = render(SCORECARD);
    expect(el.textContent).toContain('Needs attention');
    expect(el.textContent).toContain('No reply to your request for 9 days');
    expect([...el.querySelectorAll('.count')].map((c) => c.textContent?.trim())).toEqual(['Valid3', 'Expiring1', 'Expired0', 'Missing0']);
    expect(el.querySelectorAll('.count--success, .count--warning, .count--danger')).toHaveLength(2); // no colour for a zero
    expect(el.textContent).not.toContain('waiting for your review');
    expect(el.querySelector('[data-test="scorecard-reasons"]')?.textContent).not.toContain('to check'); // it has its own line
    expect(el.textContent).toContain('1 answer to check with the supplier');
    expect(el.textContent).toContain('4 days (5 replies)');
  });

  it('has the follow up button only when there are answers to check', () => {
    const { fixture, el } = render(SCORECARD);
    let pressed = 0;
    fixture.componentInstance.followUp.subscribe(() => pressed++);
    (el.querySelector('[data-test="follow-up"]') as HTMLButtonElement).click();
    expect(pressed).toBe(1);
    expect(render({ ...SCORECARD, answers_to_check: 0, check_request_ids: [] }).el.querySelector('[data-test="follow-up"]')).toBeNull();
  });

  it('names three reasons and counts the rest', () => {
    const { el } = render({ ...SCORECARD, standing: 'at_risk', reasons: ['a1', 'b2', 'c3', 'd4', 'e5'] });
    expect([...el.querySelectorAll('[data-test="scorecard-reasons"] li')].map((li) => li.textContent?.trim())).toEqual(['a1', 'b2', 'c3', 'and 2 more']);
  });

  it('says which products are sold in a market that does not accept the certifier (28 Dec 2026)', () => {
    const { fixture, el } = render({ ...SCORECARD, standing: 'some_markets', reasons: ['Halal Certifier not accepted in Malaysia and UAE'], refused_products: [{ id: 3, name: 'Beef Burgers' }, { id: 4, name: 'Stock Cubes' }], refused_products_count: 6 });
    expect(el.textContent).toContain('Not accepted in some markets');
    expect(el.textContent, 'only on the icon').not.toContain('Halal Certifier not accepted in');
    expect(el.querySelector('[data-test="refused-products"]')).toBeNull();
    const icon = el.querySelector('[data-test="markets-info"]') as HTMLButtonElement;
    expect(icon.getAttribute('aria-label')).toContain('Halal Certifier not accepted in Malaysia and UAE');
    icon.click();
    fixture.detectChanges();
    const box = el.querySelector('[data-test="refused-products"]');
    expect(box?.textContent).toContain('Sold there: Beef Burgers, Stock Cubes and 4 more.');
    expect(box?.querySelector('a')?.getAttribute('href')).toBe('/products/3');
  });

  it('points to the company markets when the ingredient is in no product', () => {
    const { fixture, el } = render({ ...SCORECARD, standing: 'some_markets', reasons: ['Halal Certifier not accepted in UAE'], refused_products: [], refused_products_count: 0 });
    (el.querySelector('[data-test="markets-info"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-test="refused-products"] a')?.getAttribute('href')).toBe('/settings?tab=markets');
  });

  it('keeps every other reason in view, also beside the icon', () => {
    const { el } = render({ ...SCORECARD, standing: 'some_markets', reasons: ['Halal Certifier not accepted in UAE', 'Certificate expires on 3 Feb 2027'] });
    expect([...el.querySelectorAll('[data-test="scorecard-reasons"] li')].map((li) => li.textContent?.trim())).toEqual(['Certificate expires on 3 Feb 2027']);
    const red = render({ ...SCORECARD, standing: 'at_risk', reasons: ['Certificate expired', 'Halal Certifier not accepted in UAE'] }).el;
    expect([...red.querySelectorAll('[data-test="scorecard-reasons"] li')].map((li) => li.textContent?.trim()), 'the same for every label').toEqual(['Certificate expired']);
    expect(red.querySelector('[data-test="markets-info"]')?.getAttribute('aria-label')).toContain('Halal Certifier not accepted in UAE');
  });

  it('does not judge a new supplier and shows no reply time yet', () => {
    const { el } = render({ ...SCORECARD, standing: 'unknown', reasons: [], reply_days: null, replies: 0, answers_to_check: 0, check_request_ids: [] });
    expect(el.textContent).toContain('Not enough information');
    expect(el.querySelector('hs-status-badge')).toBeNull();
    expect(el.textContent).not.toContain('Usually replies in');
    expect(render({ ...SCORECARD, reply_days: 0 }).el.textContent).toContain('less than a day');
  });
});
