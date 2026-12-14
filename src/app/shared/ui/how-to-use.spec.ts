import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { vi } from 'vitest';
import { HOW_TO_USE_VIDEO, HowToUseDialog, HowToUseTab } from './how-to-use';

describe('How to use', () => {
  it('the side tab opens the video dialog', () => {
    const open = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: MatDialog, useValue: { open } }] });
    const fixture = TestBed.createComponent(HowToUseTab);
    fixture.detectChanges();
    const tab: HTMLButtonElement = fixture.nativeElement.querySelector('[data-test="how-to-use-tab"]');
    expect(tab.textContent?.trim()).toBe('How to use?');
    tab.click();
    expect(open).toHaveBeenCalledWith(HowToUseDialog, expect.objectContaining({ maxWidth: 'calc(100vw - 32px)' }));
  });

  it('the dialog plays the overview video from our own site', () => {
    const fixture = TestBed.createComponent(HowToUseDialog);
    fixture.detectChanges();
    const source: HTMLSourceElement = fixture.nativeElement.querySelector('video source');
    expect(source.getAttribute('src')).toBe(HOW_TO_USE_VIDEO);
    expect(HOW_TO_USE_VIDEO.startsWith('/')).toBe(true); // same origin: the CSP needs no new host
    expect(fixture.nativeElement.querySelector('a[href="/help/how-to-use"]')).not.toBeNull();
  });
});
