import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatTooltipModule } from '@angular/material/tooltip';
import { filter, map } from 'rxjs';
import { IconName } from '../../core/icons/icons';

export interface NavLink {
  readonly label: string;
  readonly path: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly icon?: IconName;
  readonly badge?: 'actions';
}

export interface NavGroup {
  readonly id: string;
  readonly label: string;
  readonly icon: IconName;
  readonly children: readonly NavLink[];
}

export type NavEntry = NavLink | NavGroup;

export interface NavSection {
  readonly title: string;
  readonly entries: readonly NavEntry[];
}

/** 22 Dec 2026 (Bilal): the sidebar in sections, with groups whose sub-options are open by default. */
export const NAV: readonly NavSection[] = [
  {
    title: 'Tracker',
    entries: [
      { label: 'Dashboard', path: 'dashboard', icon: 'dashboard' },
      { label: 'Actions', path: 'actions', icon: 'check', badge: 'actions' },
    ],
  },
  {
    title: 'Your catalogue',
    entries: [
      { id: 'products', label: 'Products', icon: 'box', children: [
        { label: 'All products', path: 'products' },
        { label: 'Import from a file', path: 'import' },
      ] },
      { label: 'Suppliers', path: 'suppliers', icon: 'truck' },
      { id: 'certificates', label: 'Certificates', icon: 'file', children: [
        { label: 'All certificates', path: 'certificates' },
        { label: 'Waiting for review', path: 'certificates', query: { status: 'pending' } },
        { label: 'Expiring soon', path: 'certificates', query: { expiring: '1' } },
        { label: 'Archived', path: 'certificates', query: { archived: '1' } },
      ] },
    ],
  },
  {
    title: 'Account',
    entries: [
      { id: 'settings', label: 'Settings', icon: 'settings', children: [
        { label: 'Profile', path: 'settings' },
        { label: 'Team', path: 'settings', query: { tab: 'team' } },
        { label: 'Markets', path: 'settings', query: { tab: 'markets' } },
        { label: 'Reminders', path: 'settings', query: { tab: 'reminders' } },
        { label: 'Billing', path: 'settings', query: { tab: 'billing' } },
      ] },
    ],
  },
];

export function isGroup(entry: NavEntry): entry is NavGroup {
  return 'children' in entry;
}

/**
 * Is this link the page in `url`? A link with query values needs all of them; a link without any (e.g. "All
 * certificates") is active on its path only when no sibling with query values is.
 */
export function isActive(link: NavLink, url: string, siblings: readonly NavLink[] = []): boolean {
  const [pathPart, queryPart = ''] = url.split('#')[0].split('?');
  const onPath = pathPart === `/${link.path}` || pathPart.startsWith(`/${link.path}/`);
  if (!onPath) return false;
  const params = new URLSearchParams(queryPart);
  const matches = (l: NavLink) => Object.entries(l.query ?? {}).every(([k, v]) => params.get(k) === v);
  if (link.query) return matches(link);
  return !siblings.some((s) => s !== link && s.path === link.path && s.query && matches(s));
}

@Component({
  selector: 'hs-side-nav',
  imports: [RouterLink, MatIconModule, MatListModule, MatTooltipModule],
  host: { '[class.is-slim]': 'slim()' },
  template: `
    @for (section of sections; track section.title) {
      <p class="side-nav__section" aria-hidden="true">{{ section.title }}</p>
      <mat-nav-list class="side-nav__list" [attr.aria-label]="section.title">
        @for (entry of section.entries; track entry.label) {
          @if (asGroup(entry); as group) {
            @if (slim()) {
              <!-- slim rail: the group is one icon that opens its first page -->
              <a mat-list-item class="side-nav__item" [routerLink]="group.children[0].path" [activated]="groupActive(group)"
                 [matTooltip]="group.label" matTooltipPosition="right" (click)="navigated.emit()">
                <mat-icon matListItemIcon [svgIcon]="group.icon" />
                <span matListItemTitle class="visually-hidden">{{ group.label }}</span>
              </a>
            } @else {
              <button mat-list-item type="button" class="side-nav__item side-nav__group" [class.side-nav__group--current]="groupActive(group)"
                      (click)="toggle(group.id)" [attr.aria-expanded]="isOpen(group.id)" [attr.aria-controls]="'side-nav-' + group.id"
                      [attr.data-test]="'nav-group-' + group.id">
                <mat-icon matListItemIcon [svgIcon]="group.icon" />
                <span matListItemTitle>{{ group.label }}</span>
                <mat-icon matListItemMeta svgIcon="chevron-down" class="side-nav__chevron" [class.side-nav__chevron--open]="isOpen(group.id)" />
              </button>
              @if (isOpen(group.id)) {
                <div class="side-nav__children" [id]="'side-nav-' + group.id">
                  @for (child of group.children; track child.label) {
                    @let on = active(child, group.children);
                    <a mat-list-item class="side-nav__child" [routerLink]="child.path" [queryParams]="child.query ?? null"
                       [activated]="on" [attr.aria-current]="on ? 'page' : null" (click)="navigated.emit()">
                      <span matListItemTitle>{{ child.label }}</span>
                    </a>
                  }
                </div>
              }
            }
          } @else {
            @let link = asLink(entry);
            @let on = active(link);
            <a mat-list-item class="side-nav__item" [routerLink]="link.path" [activated]="on" [attr.aria-current]="on ? 'page' : null"
               [matTooltip]="link.label" matTooltipPosition="right" [matTooltipDisabled]="!slim()" (click)="navigated.emit()">
              <mat-icon matListItemIcon [svgIcon]="link.icon ?? 'circle'" />
              <span matListItemTitle>{{ link.label }}</span>
              @if (link.badge === 'actions' && actionsMine() > 0) {
                <span matListItemMeta class="side-nav__badge" data-test="actions-badge" [attr.aria-label]="actionsMine() + ' open actions are yours'">{{ actionsMine() }}</span>
              }
            </a>
          }
        }
      </mat-nav-list>
    }
  `,
  styles: `
    :host { display: block; padding: 0 var(--space-3); }
    .side-nav__section {
      margin: var(--space-4) var(--space-3) var(--space-1); font-size: var(--text-xs); font-weight: var(--weight-semibold);
      letter-spacing: 0.06em; text-transform: uppercase; color: var(--color-text-subtle); white-space: nowrap;
    }
    .side-nav__section:first-child { margin-top: var(--space-2); }
    .side-nav__list {
      padding: 0;
      --mat-list-active-indicator-color: transparent;
      --mat-list-list-item-leading-icon-color: var(--color-text-muted);
      --mat-list-list-item-label-text-color: var(--color-text);
      --mat-list-list-item-label-text-weight: var(--weight-medium);
      --mat-list-list-item-label-text-size: var(--text-sm);
      --mat-list-list-item-one-line-container-height: 44px;
      --mat-list-list-item-hover-state-layer-opacity: 0;
      --mat-list-list-item-leading-icon-size: 20px;
      --mat-list-list-item-leading-icon-start-space: var(--space-3);
      --mat-list-list-item-leading-icon-end-space: var(--space-3);
      --mat-list-list-item-trailing-icon-size: 18px;
    }
    .mdc-list-item { border-radius: var(--radius-md); margin-bottom: 2px; transition: background-color var(--duration-base) var(--ease-standard); }
    .mdc-list-item:not(.mdc-list-item--activated):hover { background: var(--color-app-hover); }
    button.mdc-list-item { width: 100%; border: 0; background: none; font: inherit; text-align: start; cursor: pointer; }
    button.mdc-list-item:hover { background: var(--color-app-hover); }
    ::ng-deep .side-nav__list .mdc-list-item__primary-text { white-space: nowrap; }

    /* The page you are on: filled green with white text, like a pill. */
    .side-nav__item.mdc-list-item--activated {
      background: var(--color-primary); box-shadow: 0 6px 14px -8px var(--color-primary);
      --mat-list-list-item-leading-icon-color: var(--color-primary-contrast);
      --mat-list-list-item-label-text-color: var(--color-primary-contrast);
      --mat-list-list-item-hover-label-text-color: var(--color-primary-contrast);
      --mat-list-list-item-focus-label-text-color: var(--color-primary-contrast);
    }
    .side-nav__group--current { --mat-list-list-item-leading-icon-color: var(--color-primary); --mat-list-list-item-label-text-color: var(--color-primary); }
    .side-nav__chevron { color: var(--color-text-muted); transition: transform var(--duration-base) var(--ease-standard); }
    .side-nav__chevron--open { transform: rotate(180deg); }

    /* Sub-options: indented under a thin guide line; the current one is green with a green line segment. */
    .side-nav__children { position: relative; margin: 0 0 var(--space-2) 22px; padding-left: var(--space-2); border-left: 1px solid var(--color-border); }
    .side-nav__child {
      --mat-list-list-item-one-line-container-height: var(--touch-target);
      --mat-list-list-item-label-text-weight: var(--weight-regular, 400);
      --mat-list-list-item-label-text-color: var(--color-text-muted);
      --mat-list-list-item-hover-label-text-color: var(--color-text);
      padding-inline-start: var(--space-3);
    }
    .side-nav__child.mdc-list-item--activated {
      background: color-mix(in srgb, var(--color-primary) 12%, transparent);
      --mat-list-list-item-label-text-color: var(--color-primary);
      --mat-list-list-item-hover-label-text-color: var(--color-primary);
      --mat-list-list-item-focus-label-text-color: var(--color-primary);
      --mat-list-list-item-label-text-weight: var(--weight-semibold);
    }
    .side-nav__child.mdc-list-item--activated::before {
      content: ''; position: absolute; left: calc(-1 * var(--space-2) - 1px); top: 8px; bottom: 8px; width: 2px;
      border-radius: 2px; background: var(--color-primary);
    }
    .side-nav__badge {
      display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 var(--space-1); border-radius: var(--radius-pill);
      background: var(--color-app-hover); color: var(--color-text); font-size: var(--text-xs); font-weight: var(--weight-semibold);
    }
    .side-nav__item.mdc-list-item--activated .side-nav__badge { background: var(--color-primary-contrast); color: var(--color-primary); }

    /* Slim rail (icons only) inside the dark green pill: no section titles, no labels or sub-options. */
    :host(.is-slim) { box-sizing: border-box; padding: 0 4px; width: 52px; }
    :host(.is-slim) .side-nav__section { display: none; }
    :host(.is-slim) .side-nav__list {
      --mat-list-list-item-leading-icon-start-space: 12px;
      --mat-list-list-item-leading-icon-color: color-mix(in srgb, var(--color-rail-fg) 70%, transparent);
    }
    :host(.is-slim) ::ng-deep .mdc-list-item__primary-text, :host(.is-slim) .side-nav__badge { display: none; }
    :host(.is-slim) .side-nav__item.mdc-list-item--activated {
      background: color-mix(in srgb, var(--color-rail-fg) 22%, transparent); box-shadow: none;
      --mat-list-list-item-leading-icon-color: var(--color-rail-fg);
    }
    :host(.is-slim) .mdc-list-item:not(.mdc-list-item--activated):hover { background: color-mix(in srgb, var(--color-rail-fg) 12%, transparent); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SideNav {
  readonly slim = input(false);
  readonly actionsMine = input(0);
  /** A link was used (the shell closes the laid-over menu). */
  readonly navigated = output<void>();

  private readonly router = inject(Router);
  protected readonly sections = NAV;
  /** Groups the person closed in this visit; every group starts open. */
  private readonly closed = signal<ReadonlySet<string>>(new Set());

  /** The page being opened (from the moment of the click), so the highlight moves straight away. */
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationStart || e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError),
      map((e) => (e instanceof NavigationStart ? e.url : this.router.url)),
    ),
    { initialValue: this.router.url },
  );
  private readonly currentUrl = computed(() => this.url());

  protected asGroup(entry: NavEntry): NavGroup | null { return isGroup(entry) ? entry : null; }
  protected asLink(entry: NavEntry): NavLink { return entry as NavLink; }
  protected active(link: NavLink, siblings: readonly NavLink[] = []): boolean { return isActive(link, this.currentUrl(), siblings); }
  protected groupActive(group: NavGroup): boolean { return group.children.some((c) => this.active(c, group.children)); }
  protected isOpen(id: string): boolean { return !this.closed().has(id); }

  protected toggle(id: string): void {
    this.closed.update((set) => {
      const next = new Set(set);
      if (next.has(id)) { next.delete(id); } else { next.add(id); }
      return next;
    });
  }
}
