import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SideNav, isActive, NavLink } from './side-nav';
import { settle } from '../../../testing/settle';

const all: NavLink = { label: 'All certificates', path: 'certificates' };
const pending: NavLink = { label: 'Waiting for review', path: 'certificates', query: { status: 'pending' } };
const archived: NavLink = { label: 'Archived', path: 'certificates', query: { archived: '1' } };
const siblings = [all, pending, archived];

describe('isActive', () => {
  it('matches the path and its detail pages', () => {
    expect(isActive({ label: 'Suppliers', path: 'suppliers' }, '/suppliers')).toBe(true);
    expect(isActive({ label: 'Suppliers', path: 'suppliers' }, '/suppliers/12?tab=x')).toBe(true);
    expect(isActive({ label: 'Suppliers', path: 'suppliers' }, '/products')).toBe(false);
  });

  it('needs every query value of a filtered link', () => {
    expect(isActive(pending, '/certificates?status=pending&page=2', siblings)).toBe(true);
    expect(isActive(pending, '/certificates?status=approved', siblings)).toBe(false);
  });

  it('leaves "All" off while a filtered sibling is on', () => {
    expect(isActive(all, '/certificates', siblings)).toBe(true);
    expect(isActive(all, '/certificates?search=acme', siblings)).toBe(true);
    expect(isActive(all, '/certificates?archived=1', siblings)).toBe(false);
  });
});

describe('SideNav', () => {
  async function setup(url = '/dashboard') {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(SideNav);
    fixture.componentRef.setInput('actionsMine', 2);
    await settle(fixture);
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('shows sections and every group open, with its sub-options', async () => {
    const { el } = await setup();
    expect(el.textContent).toContain('Your catalogue');
    expect(el.querySelector('[data-test="nav-group-certificates"]')?.getAttribute('aria-expanded')).toBe('true');
    expect(el.textContent).toContain('Waiting for review');
    expect(el.textContent).toContain('Import from a file');
    expect(el.querySelector('[data-test="actions-badge"]')?.textContent?.trim()).toBe('2');
  });

  it('closes and opens a group', async () => {
    const { el, fixture } = await setup();
    (el.querySelector('[data-test="nav-group-settings"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(el.querySelector('[data-test="nav-group-settings"]')?.getAttribute('aria-expanded')).toBe('false');
    expect(el.textContent).not.toContain('Billing');
    (el.querySelector('[data-test="nav-group-settings"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(el.textContent).toContain('Billing');
  });

  it('marks the sub-option of the page being shown', async () => {
    const { el } = await setup('/certificates?expiring=1');
    expect(el.querySelector('a[aria-current="page"]')?.textContent).toContain('Expiring soon');
  });

  it('shows only icons when slim', async () => {
    const { el, fixture } = await setup();
    fixture.componentRef.setInput('slim', true);
    await settle(fixture);
    expect(el.querySelector('[data-test="nav-group-products"]')).toBeNull();
    expect(el.textContent).not.toContain('Waiting for review');
  });
});
