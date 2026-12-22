import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { CertificatesApi } from '../../core/api/certificates-api';
import { CertificateCounts } from '../../core/models/certificates';
import { LiveChanges } from '../../core/live/live-changes';

interface SubLink { readonly label: string; readonly query: Readonly<Record<string, string>>; readonly count: keyof CertificateCounts; readonly tone: 'warning' | 'danger' | 'neutral'; }

const LINKS: readonly SubLink[] = [
  { label: 'Waiting for review', query: { status: 'pending' }, count: 'pending', tone: 'warning' },
  { label: 'Expiring soon', query: { expiring: '1' }, count: 'expiring', tone: 'danger' },
  { label: 'Archived', query: { archived: '1' }, count: 'archived', tone: 'neutral' },
];

/** Is `url` the certificates list with this link's filter? */
export function subActive(query: Readonly<Record<string, string>>, url: string): boolean {
  const [path, search = ''] = url.split('#')[0].split('?');
  if (path !== '/certificates') return false;
  const params = new URLSearchParams(search);
  return Object.entries(query).every(([k, v]) => params.get(k) === v);
}

/**
 * 22 Dec 2026 (Bilal): sub-options under Certificates only, each with its count. Plain links (not list items) so the
 * shell's green pill keeps working; the shell moves the pill down by --cert-sub-h for the items below.
 */
@Component({
  selector: 'hs-cert-subnav',
  imports: [RouterLink],
  template: `
    @for (link of links; track link.label) {
      @let on = active(link);
      <a class="sub" [class.sub--on]="on" routerLink="/certificates" [queryParams]="link.query" [attr.aria-current]="on ? 'page' : null"
         (click)="navigated.emit()" [attr.data-test]="'cert-sub-' + link.count">
        <span class="sub__label">{{ link.label }}</span>
        @if (counts(); as c) {
          @if (c[link.count] > 0) {
            <span [class]="'sub__count sub__count--' + link.tone" [attr.data-test]="'cert-count-' + link.count">{{ c[link.count] }}</span>
          }
        }
      </a>
    }
  `,
  styles: `
    /* The line runs straight down from the middle of the Certificates icon; the names start under its label (shell.scss:
       12px item padding + 15px icon space + 18px icon + 12px gap). */
    :host { display: grid; gap: 2px; margin: 0 0 var(--space-2) calc(var(--space-3) + 23px); border-left: 1px solid var(--color-border); }
    .sub {
      position: relative; display: flex; align-items: center; gap: var(--space-2); height: var(--touch-target); padding: 0 var(--space-3) 0 calc(var(--space-5) + 1px);
      color: var(--color-text-muted); font-size: var(--text-sm); text-decoration: none; white-space: nowrap;
      transition: background-color var(--duration-base) var(--ease-standard), color var(--duration-base) var(--ease-standard);
    }
    .sub:hover { background: var(--color-app-hover); color: var(--color-text); }
    .sub:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
    .sub--on, .sub--on:hover { color: var(--color-primary); font-weight: var(--weight-semibold); background: color-mix(in srgb, var(--color-primary) 10%, transparent); }
    /* 22 Dec 2026 (Bilal): the green line touches the selected option, at its full height. */
    .sub--on::before { content: ''; position: absolute; left: -1px; top: 0; bottom: 0; width: 2px; background: var(--color-primary); }
    .sub__label { flex: 1; overflow: hidden; text-overflow: ellipsis; }
    /* 22 Dec 2026 (Bilal): perfect circles; Waiting for review in the same amber as the Pending review tag. */
    .sub__count {
      box-sizing: border-box; display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 5px; border-radius: var(--radius-pill);
      border: 1px solid transparent; font-size: var(--text-xs); font-weight: var(--weight-semibold); line-height: 1;
    }
    .sub__count--warning { background: var(--color-warning-bg); color: var(--color-warning-fg); border-color: var(--color-warning-border); }
    .sub__count--danger { background: var(--color-danger-fg); color: var(--color-text-inverse); }
    .sub__count--neutral { background: color-mix(in srgb, var(--color-text) 12%, transparent); color: var(--color-text); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CertSubnav {
  /** The page being opened (from the shell). */
  readonly url = input.required<string>();
  readonly navigated = output<void>();
  protected readonly links = LINKS;
  protected readonly counts = signal<CertificateCounts | null>(null);
  private readonly api = inject(CertificatesApi);

  constructor() {
    void this.refresh();
    const nav = inject(Router).events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => void this.refresh());
    const live = inject(LiveChanges).changed.subscribe(() => void this.refresh());
    inject(DestroyRef).onDestroy(() => { nav.unsubscribe(); live.unsubscribe(); });
  }

  protected active(link: SubLink): boolean { return subActive(link.query, this.url()); }

  private async refresh(): Promise<void> {
    try { this.counts.set(await firstValueFrom(this.api.summary())); } catch { /* counts are a convenience: keep the last ones */ }
  }
}
