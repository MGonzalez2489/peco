import {ChangeDetectionStrategy, Component, inject, signal} from '@angular/core';
import {RouterOutlet} from '@angular/router';
import {GlobalPeriodStore} from '@core/stores/global-period.store';
import {MovementFormModalComponent} from '@features/movements/components';
import {NavIconComponent, NavbarComponent, SidebarComponent} from '@shared/components';

/** Authenticated-only chrome: navigation, page outlet and the capture modal. */
@Component({
  selector: 'app-authenticated-shell',
  imports: [
    RouterOutlet,
    NavbarComponent,
    SidebarComponent,
    NavIconComponent,
    MovementFormModalComponent,
  ],
  templateUrl: './authenticated-shell.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthenticatedShellComponent {
  private readonly globalPeriodStore = inject(GlobalPeriodStore);

  protected readonly isPastPeriod = this.globalPeriodStore.isPastPeriod;

  protected readonly modalOpen = signal(false);
  protected readonly mobileMenuOpen = signal(false);
  protected readonly sidebarCollapsed = signal(false);
}
