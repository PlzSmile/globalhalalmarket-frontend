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
  styleUrl: './subnav.scss',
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
