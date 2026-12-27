import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

/** 27 Dec 2026 (Bilal): Follow-ups under Suppliers, with the number of suppliers to follow up. Same look as cert-subnav. */
@Component({
  selector: 'hs-supplier-subnav',
  imports: [RouterLink],
  template: `
    <a class="sub" [class.sub--on]="on()" routerLink="/suppliers/follow-ups" [attr.aria-current]="on() ? 'page' : null" (click)="navigated.emit()" data-test="supplier-sub-follow-ups">
      <span class="sub__label">Follow-ups</span>
      @if (count() > 0) { <span class="sub__count sub__count--warning" data-test="follow-ups-count">{{ count() }}</span> }
    </a>
  `,
  styleUrl: './subnav.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplierSubnav {
  /** The page being opened (from the shell). */
  readonly url = input.required<string>();
  readonly count = input(0);
  readonly navigated = output<void>();
  protected readonly on = computed(() => this.url().split(/[?#]/)[0] === '/suppliers/follow-ups');
}
