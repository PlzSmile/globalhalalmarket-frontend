import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { CertSubnav, subActive } from './cert-subnav';
import { CertificatesApi } from '../../core/api/certificates-api';

describe('subActive', () => {
  it('matches the certificates list with that filter only', () => {
    expect(subActive({ status: 'pending' }, '/certificates?status=pending&page=2')).toBe(true);
    expect(subActive({ status: 'pending' }, '/certificates')).toBe(false);
    expect(subActive({ archived: '1' }, '/suppliers?archived=1')).toBe(false);
  });
});

describe('CertSubnav', () => {
  async function setup(url: string) {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CertificatesApi, useValue: { summary: () => of({ pending: 3, expiring: 0, archived: 12 }) } }],
    });
    const fixture = TestBed.createComponent(CertSubnav);
    fixture.componentRef.setInput('url', url);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the three sub-options with their counts, none for zero', async () => {
    const el = await setup('/dashboard');
    expect(el.textContent).toContain('Waiting for review');
    expect(el.querySelector('[data-test="cert-count-pending"]')?.textContent?.trim()).toBe('3');
    expect(el.querySelector('[data-test="cert-count-expiring"]')).toBeNull();
    expect(el.querySelector('[data-test="cert-count-archived"]')?.textContent?.trim()).toBe('12');
  });

  it('links to the filtered list and marks the one being shown', async () => {
    const el = await setup('/certificates?expiring=1');
    expect(el.querySelector('[data-test="cert-sub-pending"]')?.getAttribute('href')).toBe('/certificates?status=pending');
    expect(el.querySelector('[aria-current="page"]')?.textContent).toContain('Expiring soon');
  });
});
