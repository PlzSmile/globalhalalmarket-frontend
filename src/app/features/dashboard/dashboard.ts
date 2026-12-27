import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { DashboardLayoutApi } from '../../core/api/dashboard-layout-api';
import { DEFAULT_LAYOUT, SECTION_TITLES, SectionId, SectionPlace, isDefault, mergeLayout, moveSection, reorderShown, updateSection } from './layout';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DashboardApi } from '../../core/api/dashboard-api';
import { AuthService } from '../../core/auth/auth.service';
import { ComplianceStatus } from '../../core/models/compliance';
import { DashboardCertificates, DashboardChange, DashboardData } from '../../core/models/dashboard';
import { MarketOption } from '../../core/models/markets';
import { ukDate, ukDateTime } from '../../shared/format/uk-date';
import { NextStep } from '../../shared/ui/next-step';
import { ComplianceMatrix } from '../compliance/compliance-matrix';
import { MarketsDialog } from '../markets/markets-dialog';
import { OnboardingCard } from './onboarding-card';
import { MarketsMenu } from './markets-menu';

import { Skeleton } from '../../shared/ui/skeleton';
import { AreaChart, Sparkline } from '../../shared/ui/charts';
import { shortReason } from '../../shared/text/short-reason';
import { onLiveChange } from '../../core/live/live-changes';
type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: DashboardData };

import { ActionsApi } from '../../core/api/actions-api';
import { ActionSummary } from '../../core/models/actions';
@Component({
  selector: 'hs-dashboard',
  imports: [Skeleton, Sparkline, AreaChart,
    MatButtonModule, MatCardModule, MatIconModule, MatMenuModule, MatTooltipModule, CdkDropList, CdkDrag, CdkDragHandle, RouterLink, MarketsMenu, NextStep, OnboardingCard, ComplianceMatrix,
  ],
  templateUrl: './dashboard.html',
  styleUrls: ['./dashboard.scss', './dashboard-edit.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(DashboardApi);
  private readonly actionsApi = inject(ActionsApi);
  /** 21 Dec 2026: open and overdue actions (tile under the numbers). */
  protected readonly actions = signal<ActionSummary | null>(null);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly statuses: readonly ComplianceStatus[] = ['red', 'amber', 'green'];
  /** Same words as the status badges; the short form heads the narrow count columns. */
  protected readonly statusLabel: Record<ComplianceStatus, string> = { red: 'Action needed', amber: 'Valid · expires soon', green: 'Compliant' };
  protected readonly statusShort: Record<ComplianceStatus, string> = { red: 'Action', amber: 'Expiring', green: 'Compliant' };
  /** The four numbers at the top (14 Nov 2026): the good news first. */
  protected readonly kpiOrder: readonly ComplianceStatus[] = ['green', 'amber', 'red'];
  protected readonly kpiLabel: Record<ComplianceStatus, string> = { green: 'Compliant', amber: 'Expiring soon', red: 'Action needed' };
  protected readonly date = ukDate;
  protected readonly dateTime = ukDateTime;

  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly liveRefresh = onLiveChange(() => void this.load()); // keeps the data on screen while refreshing
  protected readonly allStepsDone = computed(() => {
    const s = this.state();
    return s.kind === 'ready' && s.data.onboarding.steps.every((step) => step.status === 'done' || step.key === 'team');
  });
  /** Certificates waiting for a review; 0 while the checklist itself says it. */
  protected readonly toReview = computed(() => {
    const s = this.state();
    if (s.kind !== 'ready') return 0;
    const listed = s.data.onboarding.steps.some((step) => step.key === 'certificates' && step.status === 'todo');
    return listed ? 0 : s.data.certificates.pending;
  });

  // 22 Dec 2026 (Bilal): the person's own arrangement of the sections (saved on the server, per person).
  private readonly layoutApi = inject(DashboardLayoutApi);
  protected readonly sectionTitle = SECTION_TITLES;
  protected readonly layout = signal<SectionPlace[]>(DEFAULT_LAYOUT.map((x) => ({ ...x })));
  protected readonly editing = signal(false);
  /** Shown sections; outside edit mode the Actions tile is left out while there is nothing to act on. */
  protected readonly shownSections = computed(() => {
    const noActions = !this.editing() && !((this.actions()?.open ?? 0) > 0);
    return this.layout().filter((x) => !x.hidden && !(noActions && x.id === 'actions'));
  });
  protected readonly hiddenSections = computed(() => this.layout().filter((x) => x.hidden));
  protected readonly layoutIsDefault = computed(() => isDefault(this.layout()));

  ngOnInit(): void {
    void this.load();
    void this.loadActions();
    void this.loadLayout();
  }

  private async loadLayout(): Promise<void> {
    try {
      this.layout.set(mergeLayout(await firstValueFrom(this.layoutApi.get())));
    } catch {
      // the standard layout works without it
    }
  }

  protected toggleEditing(): void { this.editing.update((on) => !on); }
  protected move(id: SectionId, dir: -1 | 1): void { this.change(moveSection(this.layout(), id, dir)); }
  protected toggleSize(id: SectionId): void {
    const now = this.layout().find((x) => x.id === id)?.size;
    this.change(updateSection(this.layout(), id, { size: now === 'full' ? 'half' : 'full' }));
  }
  protected hideSection(id: SectionId): void { this.change(updateSection(this.layout(), id, { hidden: true })); }
  protected showSection(id: SectionId): void { this.change(updateSection(this.layout(), id, { hidden: false })); }
  protected dropped(e: CdkDragDrop<unknown>): void {
    if (e.previousIndex === e.currentIndex) return;
    this.change(reorderShown(this.layout(), this.shownSections().map((x) => x.id), e.previousIndex, e.currentIndex));
  }

  protected async resetLayout(): Promise<void> {
    this.layout.set(DEFAULT_LAYOUT.map((x) => ({ ...x })));
    try { await firstValueFrom(this.layoutApi.reset()); } catch { this.notSaved(); }
  }

  private change(next: SectionPlace[]): void {
    this.layout.set(next);
    firstValueFrom(this.layoutApi.save(next)).catch(() => this.notSaved());
  }

  private notSaved(): void {
    this.snackBar.open("We couldn't save your dashboard layout. Please try again.", 'Close', { duration: 6000 });
  }

  async loadActions(): Promise<void> {
    try {
      this.actions.set(await firstValueFrom(this.actionsApi.summary()));
    } catch {
      // the tile is extra: the dashboard works without it
    }
  }

  async load(): Promise<void> {
    // Keep showing the current data while refreshing (e.g. after saving markets); spinner only on first load/retry.
    if (this.state().kind !== 'ready') {
      this.state.set({ kind: 'loading' });
    }
    const refreshing = this.state().kind === 'ready';
    try {
      this.state.set({ kind: 'ready', data: await firstValueFrom(this.api.get()) });
    } catch {
      if (refreshing) {
        // Keep the numbers on screen; the change itself was saved.
        this.snackBar.open('Saved, but the dashboard could not be refreshed. Reload the page to see the latest numbers.', 'Close', { duration: 6000 });
      } else {
        this.state.set({ kind: 'error' });
      }
    }
  }

  async chooseMarkets(): Promise<void> {
    const ref = this.dialog.open<MarketsDialog, void, readonly MarketOption[]>(MarketsDialog, {
      autoFocus: 'first-tabbable',
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
    });
    const saved = await firstValueFrom(ref.afterClosed());
    if (saved) {
      this.snackBar.open('Markets saved.', 'Close', { duration: 4000 });
      await this.load();
    }
  }

  /** The header dropdown saved new markets: same message as the dialog, then fresh numbers. */
  protected async marketsSaved(): Promise<void> {
    this.snackBar.open('Markets saved.', 'Close', { duration: 4000 });
    await this.load();
  }

  protected marketName(code: string): string {
    const s = this.state();
    const market = s.kind === 'ready' ? s.data.markets.find((m) => m.code === code) : undefined;
    return market ? `${market.market} · ${market.authority}` : code;
  }

  /** A summary number filters the matrix (through the URL), then the page glides down to the filtered table. */
  protected showStatus(market: string | null, status: ComplianceStatus): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { market, status, page: null }, queryParamsHandling: 'merge' })
      .then(() => setTimeout(() => document.getElementById('matrix')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })));
  }

  /** "▲ 2 more in 12 weeks" from a weekly series (oldest first). */
  protected deltaText(series: readonly number[]): string {
    const diff = (series.at(-1) ?? 0) - (series[0] ?? 0);
    if (diff === 0) return 'No change in 12 weeks';
    return `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff)} ${diff > 0 ? 'more' : 'fewer'} in 12 weeks`;
  }

  /** Green when the change is good: more products or compliant ones, fewer expiring or failing ones. */
  protected deltaTone(series: readonly number[], fewerIsBetter: boolean): string {
    const diff = (series.at(-1) ?? 0) - (series[0] ?? 0);
    if (diff === 0) return 'is-flat';
    return (diff > 0) !== fewerIsBetter ? 'is-good' : 'is-bad';
  }

  protected certificateTotal(c: DashboardCertificates): number {
    return c.valid + c.expiring + c.expired + c.pending;
  }

  protected certificateRows(c: DashboardCertificates): { key: string; label: string; value: number; percent: number; tone: string }[] {
    const max = Math.max(1, c.valid, c.expiring, c.expired, c.pending);
    return [
      { key: 'valid', label: 'Valid', value: c.valid, tone: 'green' },
      { key: 'expiring', label: 'Expiring in 60 days', value: c.expiring, tone: 'amber' },
      { key: 'expired', label: 'Expired', value: c.expired, tone: 'red' },
      { key: 'pending', label: 'Waiting for review', value: c.pending, tone: 'primary' },
    ].map((r) => ({ ...r, percent: (r.value / max) * 100 }));
  }

  protected changeTitle(ch: DashboardChange): string {
    switch (ch.status) {
      case 'green': return 'Now compliant';
      case 'amber': return 'Expires soon';
      case 'red': return ch.reason ? shortReason(ch.reason) : 'Action needed';
      default: return 'No longer tracked';
    }
  }

  protected marketShort(code: string): string {
    const s = this.state();
    return (s.kind === 'ready' ? s.data.markets.find((m) => m.code === code)?.market : undefined) ?? code;
  }

  /** 10:42 today, "Yesterday", otherwise "29 Sep" (UK time). */
  protected when(iso: string, now: Date = new Date()): string {
    const day = (d: Date): string => d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
    const at = new Date(iso);
    if (day(at) === day(now)) return at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
    if (day(at) === day(new Date(now.getTime() - 86_400_000))) return 'Yesterday';
    return at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });
  }

  protected daysText(days: number): string {
    return days === 0 ? 'today' : `${days} ${days === 1 ? 'day' : 'days'}`;
  }
}
