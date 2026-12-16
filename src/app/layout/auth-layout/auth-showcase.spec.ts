import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatIconRegistry } from '@angular/material/icon';
import { FakeMatIconRegistry } from '@angular/material/icon/testing';
import { AuthShowcase } from './auth-showcase';

describe('AuthShowcase', () => {
  function setup(compact: boolean) {
    TestBed.configureTestingModule({
      imports: [AuthShowcase],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: MatIconRegistry, useClass: FakeMatIconRegistry }],
    });
    const fixture = TestBed.createComponent(AuthShowcase);
    fixture.componentRef.setInput('compact', compact);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController).expectOne('/api/v1/highlights').flush({ data: {
      bodies: 3,
      markets: [{ name: 'BPJPH', country: 'Indonesia', recognised: 12 }, { name: 'JAKIM', country: 'Malaysia', recognised: 8 },
        { name: 'MoIAT', country: 'UAE', recognised: 5 }, { name: 'GAC', country: 'Gulf', recognised: 7 }, { name: 'HAK', country: 'Türkiye', recognised: 4 }],
      changes: [{ body: 'Test Halal Board', country: 'Spain', market: 'MoIAT', label: 'Renewed', tone: 'success', date: '2026-11-10', url: 'https://globalhalalmarket.com/bodies/test' }],
    } });
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows every official list with its count, and the latest list changes', () => {
    const el = setup(false);
    expect([...el.querySelectorAll('.market__num')].map((n) => n.textContent?.trim())).toEqual(['12', '8', '5', '7', '4']);
    expect(el.querySelector('.markets')?.textContent).toContain('Türkiye');
    expect(el.textContent).toContain('Test Halal Board');
    expect(el.querySelector('.change__tag--success')?.textContent).toContain('Renewed');
    expect(el.querySelector('.markets')?.getAttribute('aria-label')).toBe('Recognised certification bodies per official list');
    expect(el.querySelectorAll('.card').length).toBe(0); // the three fixed market cards are gone
  });

  it('compact strip shows the number of lists and certification bodies', () => {
    const el = setup(true);
    expect(el.querySelectorAll('.strip li').length).toBe(2);
    expect([...el.querySelectorAll('.strip li')].map((li) => [...li.children].map((c) => c.textContent?.trim()).join(' ')))
      .toEqual(['5 official lists', '3 certification bodies']);
    expect(el.textContent).not.toContain('Test Halal Board');
  });
});
