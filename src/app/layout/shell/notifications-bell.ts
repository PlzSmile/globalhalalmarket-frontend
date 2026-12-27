import { ChangeDetectionStrategy, Component, DestroyRef, DOCUMENT, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { NotificationsApi } from '../../core/api/notifications-api';
import { AppNotification, NotificationPage } from '../../core/models/notifications';
import { ukDateTime } from '../../shared/format/uk-date';
import { onLiveChange } from '../../core/live/live-changes';

const EMPTY: NotificationPage = { data: [], meta: { current_page: 1, last_page: 1, total: 0, unread: 0 } };

/** Phase 6b: the bell in the toolbar — reminders and alerts, with an unread count. */
@Component({
  selector: 'hs-notifications-bell',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  template: `
    <!-- 27 Nov 2026 (Bilal): an official list change that turned products red is shown as a blinking red tag in the header
         until it is opened. -->
    @if (listAlerts().length > 0) {
      <a href="/app/dashboard" class="bell__alert" role="alert" data-test="list-alert" (click)="openListAlerts($event)">
        <span class="bell__alert-dot" aria-hidden="true"></span>
        <span class="bell__alert-long">List change: {{ redProducts() }} {{ redProducts() === 1 ? 'product' : 'products' }} red</span>
        <span class="bell__alert-short" aria-hidden="true">{{ redProducts() }} red</span>
      </a>
    }
    <button mat-icon-button type="button" class="bell__button" data-no-dots [matMenuTriggerFor]="menu" (menuOpened)="load()" matTooltip="Notifications"
            [attr.aria-label]="unread() > 0 ? 'Notifications, ' + unread() + ' unread' : 'Notifications'">
      <mat-icon svgIcon="bell" />
      @if (unread() > 0) { <span class="bell__badge" aria-hidden="true">{{ unread() > 9 ? '9+' : unread() }}</span> }
    </button>
    <mat-menu #menu="matMenu" xPosition="before" class="bell-menu">
      <div class="bell" (click)="$event.stopPropagation()" (keydown)="$event.stopPropagation()">
        <div class="bell__head">
          <strong>Notifications</strong>
          @if (unread() > 0) {
            <button mat-button type="button" class="bell__all" (click)="markAllRead()" data-test="read-all">Mark all as read</button>
          }
        </div>
        @for (n of page().data; track n.id) {
          <button type="button" class="bell__item" [class.bell__item--unread]="!n.read" (click)="visit(n)" [attr.data-test]="'notification-' + n.id">
            <span class="bell__title">{{ n.title }}</span>
            @for (line of summary(n); track $index) { <span class="bell__line">{{ line }}</span> }
            @if (n.created_at) { <span class="bell__time"><mat-icon svgIcon="clock" aria-hidden="true" />{{ time(n.created_at) }}</span> }
          </button>
        } @empty {
          <p class="bell__empty">No notifications yet. You see here when a supplier uploads a certificate, and 60, 30 and 7 days before something expires.</p>
        }
      </div>
    </mat-menu>
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: var(--space-2); }
    .bell__alert { display: inline-flex; align-items: center; gap: var(--space-2); min-height: 36px; padding: 0 var(--space-3);
      border-radius: var(--radius-pill); background: var(--color-danger-fg); color: var(--color-surface); text-decoration: none;
      font-size: var(--text-sm); font-weight: var(--weight-semibold); white-space: nowrap; animation: bell-alert 1.6s ease-in-out infinite; }
    .bell__alert:focus-visible { outline: 2px solid var(--color-danger-fg); outline-offset: 2px; }
    .bell__alert-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--color-surface); animation: bell-blink 1s steps(2, start) infinite; }
    .bell__alert-short { display: none; }
    @media (max-width: 767px) { .bell__alert-long { display: none; } .bell__alert-short { display: inline; } }
    @keyframes bell-alert { 0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-danger-fg) 55%, transparent); }
      50% { box-shadow: 0 0 0 6px color-mix(in srgb, var(--color-danger-fg) 0%, transparent); } }
    @keyframes bell-blink { to { visibility: hidden; } }
    @media (prefers-reduced-motion: reduce) { .bell__alert, .bell__alert-dot { animation: none; } }
    .bell__button { position: relative; }
    .bell__badge { position: absolute; top: 2px; right: 0; min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box;
      border-radius: var(--radius-pill); background: var(--color-danger-fg); color: var(--color-surface); font-size: 10px;
      font-weight: var(--weight-bold); line-height: 16px; text-align: center; pointer-events: none;
      box-shadow: 0 0 0 2px var(--color-app-bg); } /* a small dot beside the bell, never over it */
    /* 3 Nov 2026: the text wraps inside the panel (the menu panel is widened in styles.scss), never a sideways scroll. */
    .bell { width: 100%; max-height: 70vh; overflow-y: auto; overflow-x: hidden; padding: var(--space-1) 0; overflow-wrap: anywhere; }
    .bell__head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); padding: 0 var(--space-4) var(--space-2); min-height: var(--touch-target); }
    .bell__all { min-height: var(--touch-target); }
    .bell__item { display: grid; gap: var(--space-1); justify-items: start; width: 100%; text-align: left; padding: var(--space-3) var(--space-4); border: 0;
      border-top: 1px solid color-mix(in srgb, var(--color-border) 70%, transparent);
      background: transparent; color: inherit; font: inherit; cursor: pointer; min-height: var(--touch-target); transition: background-color var(--duration-base) var(--ease-standard); }
    .bell__item:hover, .bell__item:focus-visible { background: var(--color-surface-muted); }
    .bell__item--unread { box-shadow: inset 3px 0 0 var(--color-primary); }
    .bell__title { font-weight: var(--weight-semibold); }
    .bell__line { font-size: var(--text-sm); color: var(--color-text-muted); }
    .bell__title, .bell__line { max-width: 100%; }
    .bell__time { display: inline-flex; align-items: center; gap: var(--space-1); margin-top: var(--space-1); padding: var(--space-half) var(--space-2);
      border-radius: var(--radius-pill); background: var(--color-surface-muted); border: 1px solid color-mix(in srgb, var(--color-border) 70%, transparent);
      font-size: var(--text-xs); font-weight: var(--weight-medium); color: var(--color-text-muted); font-variant-numeric: tabular-nums; }
    .bell__time mat-icon { width: 12px; height: 12px; }
    .bell__empty { padding: var(--space-3) var(--space-4); color: var(--color-text-muted); font-size: var(--text-sm); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationsBell implements OnInit {
  private readonly api = inject(NotificationsApi);
  protected readonly liveRefresh = onLiveChange(() => void this.load()); // e.g. a supplier's upload arrived
  protected readonly page = signal<NotificationPage>(EMPTY);
  protected readonly unread = computed(() => this.page().meta.unread);
  protected readonly time = ukDateTime;
  /** Unread alerts that an official list change turned products red. */
  protected readonly listAlerts = computed(() => this.page().data.filter((n) => n.kind === 'recognition_lost' && !n.read));
  protected readonly redProducts = computed(() => this.listAlerts().reduce((sum, n) => sum + Math.max(1, n.products.length), 0));
  private readonly router = inject(Router);
  private readonly trigger = viewChild(MatMenuTrigger);

  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);

  ngOnInit(): void {
    void this.load();
    // New reminders arrive in the morning while a tab may stay open: refresh now and then, and when the user comes back.
    const timer = setInterval(() => void this.load(), 120_000);
    const onVisible = (): void => {
      if (this.document.visibilityState === 'visible') {
        void this.load();
      }
    };
    this.document.addEventListener('visibilitychange', onVisible);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      this.document.removeEventListener('visibilitychange', onVisible);
    });
  }

  async load(): Promise<void> {
    try {
      this.page.set(await firstValueFrom(this.api.list()));
    } catch {
      // The bell is a convenience: a failed load keeps what is shown.
    }
  }

  /** Up to three short lines under a notification's title. */
  protected summary(n: AppNotification): string[] {
    const lines = n.items.length > 0
      ? n.items.map((i) => `${i.title} (${i.date})`)
      : n.products.map((p) => `${p.name}: ${p.market}`);
    return lines.length > 3 ? [...lines.slice(0, 3), `and ${lines.length - 3} more`] : lines;
  }

  /** 27 Dec 2026: a notification opens the page it is about. */
  protected async visit(n: AppNotification): Promise<void> {
    if (n.url?.startsWith('/app/')) {
      this.trigger()?.closeMenu();
      void this.router.navigateByUrl(n.url.slice('/app'.length));
    }
    await this.open(n).catch(() => undefined); // still unread then: it opens all the same
  }

  protected async open(n: AppNotification): Promise<void> {
    if (n.read) {
      return;
    }
    await firstValueFrom(this.api.read(n.id));
    this.page.update((p) => ({
      data: p.data.map((x) => (x.id === n.id ? { ...x, read: true } : x)),
      meta: { ...p.meta, unread: Math.max(0, p.meta.unread - 1) },
    }));
  }

  /** Opens the dashboard (the red products and why) and clears the header tag. */
  protected async openListAlerts(event: Event): Promise<void> {
    event.preventDefault();
    const alerts = this.listAlerts();
    void this.router.navigateByUrl('/dashboard');
    for (const n of alerts) {
      try {
        await this.open(n);
      } catch {
        // The tag comes back on the next refresh; the dashboard already shows the red products.
      }
    }
  }

  protected async markAllRead(): Promise<void> {
    await firstValueFrom(this.api.readAll());
    this.page.update((p) => ({ data: p.data.map((x) => ({ ...x, read: true })), meta: { ...p.meta, unread: 0 } }));
  }
}
