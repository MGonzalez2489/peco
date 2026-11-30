import {Component, computed, inject} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet} from '@angular/router';
import {filter, map} from 'rxjs';
import {AuthenticatedShellComponent} from '@core/components/authenticated-shell/authenticated-shell.component';
import {ApiErrorAlertComponent} from '@core/components/api-error-alert/api-error-alert.component';
import {PwaInstallBannerComponent} from '@core/components/pwa-install-banner/pwa-install-banner.component';
import {UpdateBannerComponent} from '@core/components/update-banner/update-banner.component';
import {SessionCacheService} from '@core/services/session-cache.service';
import {PeriodSnapshotsStore} from '@core/stores/period-snapshots.store';

const hasPublicData = (snapshot: ActivatedRouteSnapshot): boolean => {
  let current = snapshot;
  while (current.firstChild) current = current.firstChild;
  return current.data['public'] === true;
};

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    AuthenticatedShellComponent,
    PwaInstallBannerComponent,
    UpdateBannerComponent,
    ApiErrorAlertComponent,
  ],
  template: `
    @if (publicPage()) {
      <router-outlet />
    } @else {
      <app-authenticated-shell />
    }

    <app-api-error-alert />
    <app-pwa-install-banner />
    <app-update-banner />
  `,
})
export class AppComponent {
  /**
   * Injected eagerly so period closing runs during app initialization and the
   * session cache subscribes to every login/logout transition.
   */
  private readonly periodSnapshotsStore = inject(PeriodSnapshotsStore);
  private readonly sessionCache = inject(SessionCacheService);
  private readonly router = inject(Router);

  private readonly publicNavigation = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => hasPublicData(this.router.routerState.snapshot.root)),
    ),
    {initialValue: false},
  );

  protected readonly publicPage = computed(() => this.publicNavigation());
}
