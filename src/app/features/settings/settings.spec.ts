import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { Settings } from './settings';
import { AuthService } from '../../core/auth/auth.service';

let query = new BehaviorSubject(convertToParamMap({}));

function initialTab(tab: string | null): number {
  query = new BehaviorSubject(convertToParamMap(tab ? { tab } : {}));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { queryParamMap: query } },
      { provide: AuthService, useValue: { canManageTeam: signal(true) } },
    ],
  });
  TestBed.overrideComponent(Settings, { set: { template: '', imports: [] } });
  return TestBed.createComponent(Settings).componentInstance['tab']();
}

describe('Settings', () => {
  it('opens the tab named in ?tab=', () => {
    expect(initialTab('markets')).toBe(2);
  });

  it('opens Team for ?tab=team and Profile otherwise', () => {
    expect(initialTab('team')).toBe(1);
    TestBed.resetTestingModule();
    expect(initialTab('nonsense')).toBe(0);
  });

  it('opens Activity for ?tab=activity (Phase 7)', () => {
    expect(initialTab('activity')).toBe(8); // after Branding, Email templates and Supplier questions
    TestBed.resetTestingModule();
    expect(initialTab('branding')).toBe(5);
    TestBed.resetTestingModule();
    expect(initialTab('emails')).toBe(6);
    TestBed.resetTestingModule();
    expect(initialTab('questions')).toBe(7);
  });

  it('follows ?tab= while Settings is open (sidebar sub-options, 22 Dec 2026)', () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { queryParamMap: query } }, { provide: AuthService, useValue: { canManageTeam: signal(true) } }],
    });
    query = new BehaviorSubject(convertToParamMap({}));
    TestBed.overrideProvider(ActivatedRoute, { useValue: { queryParamMap: query } });
    TestBed.overrideComponent(Settings, { set: { template: '', imports: [] } });
    const settings = TestBed.createComponent(Settings).componentInstance as unknown as { tab(): number };
    expect(settings.tab()).toBe(0);
    query.next(convertToParamMap({ tab: 'billing' }));
    expect(settings.tab()).toBe(4);
  });
});
