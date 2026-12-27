import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, viewChild } from '@angular/core';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';

/** The one minute overview video, served by the Laravel site (same origin, so the CSP stays 'self'). */
export const HOW_TO_USE_VIDEO = '/videos/how-to-use-tracker.mp4';
export const HOW_TO_USE_POSTER = '/videos/how-to-use-tracker.jpg';
export const HOW_TO_USE_PAGE = '/help/how-to-use';

/** 14 Dec 2026 (Bilal): "How to use?" opens the overview video in a dialog (a sheet on phones). */
@Component({
  selector: 'hs-how-to-use-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>How to use the tracker</h2>
    <mat-dialog-content>
      <video #player class="video" controls playsinline preload="auto" width="1920" height="1080"
             [poster]="poster" data-test="how-to-use-video">
        <source [src]="video" type="video/mp4" />
      </video>
      <p class="note">About one minute, music only. The <a [href]="page" target="_blank" rel="noopener">written guide<span class="visually-hidden"> (opens in a new tab)</span></a>
        lists every step with links to the help pages.</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button type="button" mat-dialog-close cdkFocusInitial>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    .video { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; background: var(--brand-900); border-radius: var(--radius-md); }
    .note { margin: var(--space-3) 0 0; color: var(--color-text-muted); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HowToUseDialog {
  protected readonly video = HOW_TO_USE_VIDEO;
  protected readonly poster = HOW_TO_USE_POSTER;
  protected readonly page = HOW_TO_USE_PAGE;
  private readonly player = viewChild<ElementRef<HTMLVideoElement>>('player');

  constructor() {
    // Start at once (the person just pressed the button); if the browser blocks it, the play button is there.
    afterNextRender(() => { this.player()?.nativeElement.play()?.catch(() => undefined); });
  }
}

/** Opens the video dialog; shared by the side tab and the menu item. */
export function openHowToUse(dialog: MatDialog): void {
  dialog.open(HowToUseDialog, { width: '960px', maxWidth: 'calc(100vw - 32px)', autoFocus: 'dialog', ariaLabel: 'How to use the tracker' });
}

/** The tab on the right edge of the screen (tablets and computers; phones use the menu item). */
@Component({
  selector: 'hs-how-to-use-tab',
  template: `<button type="button" class="tab" (click)="open()" data-test="how-to-use-tab">How to use?</button>`,
  styles: `
    :host { position: fixed; inset-inline-end: 0; top: 50%; transform: translateY(-50%); z-index: 20; }
    /* vertical text read bottom to top; after the 180 degree turn the physical left side touches the screen edge */
    .tab {
      position: relative; writing-mode: vertical-rl; transform: rotate(180deg); width: var(--space-6); padding: var(--space-4) 0;
      border: 1px solid var(--color-border); border-left: 0; border-radius: 0 var(--radius-md) var(--radius-md) 0;
      background: var(--color-surface); color: var(--color-text); font: inherit; font-size: var(--text-sm); font-weight: 600; line-height: 1;
      box-shadow: var(--shadow-sm); cursor: pointer;
    }
    /* 27 Dec 2026: slim enough for the empty edge beside the page (24px on tablets), so it never covers text;
       the tap area stays 44px (after the turn, the local right side points into the page). */
    .tab::before { content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 44px; }
    .tab:hover { background: var(--color-surface-muted); color: var(--color-link); }
    .tab:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; }
    @media (max-width: 767px) { :host { display: none; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HowToUseTab {
  private readonly dialog = inject(MatDialog);

  protected open(): void {
    openHowToUse(this.dialog);
  }
}
