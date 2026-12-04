import {Injectable, inject} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {AccountsStore} from '../stores/accounts.store';
import {CatalogStore} from '../stores/catalog.store';
import {GlobalPeriodStore} from '../stores/global-period.store';
import {MovementsStore} from '../stores/movements.store';
import {PeriodSnapshotsStore} from '../stores/period-snapshots.store';
import {ReportsStore} from '../stores/reports.store';
import {ScheduledTransactionsStore} from '../stores/scheduled-transactions.store';
import {UserPreferencesStore} from '../stores/user-preferences.store';
import {SessionStateService} from './session-state.service';

/**
 * Eagerly instantiated from the root component so every session transition
 * drops business data before another user can observe it. Accounts and catalogs
 * now reload from the API through their stores; the remaining feature stores
 * are still device-backed until their own migration phases.
 */
@Injectable({providedIn: 'root'})
export class SessionCacheService {
  private readonly events = inject(SessionStateService);
  private readonly accountsStore = inject(AccountsStore);
  private readonly catalogStore = inject(CatalogStore);
  private readonly movementsStore = inject(MovementsStore);
  private readonly scheduledStore = inject(ScheduledTransactionsStore);
  private readonly snapshotsStore = inject(PeriodSnapshotsStore);
  private readonly reportsStore = inject(ReportsStore);
  private readonly globalPeriodStore = inject(GlobalPeriodStore);
  // Instantiated here so its session subscription is live before the first login.
  private readonly preferencesStore = inject(UserPreferencesStore);

  constructor() {
    this.events.changed$.pipe(takeUntilDestroyed()).subscribe((change) => {
      this.resetCaches();
      if (change.kind === 'signedIn') this.reloadCaches();
    });
  }

  private resetCaches(): void {
    this.accountsStore.reset();
    this.catalogStore.reset();
    this.movementsStore.reset();
    this.scheduledStore.reset();
    this.snapshotsStore.reset();
    this.reportsStore.reset();
    this.globalPeriodStore.resetToCurrentPeriod();
  }

  private reloadCaches(): void {
    this.accountsStore.loadAccounts();
    this.catalogStore.loadCatalogs();
    this.movementsStore.loadMovements();
    this.scheduledStore.loadScheduledTransactions();
    this.scheduledStore.autoApplyDueSchedules().subscribe();
    this.snapshotsStore.loadSnapshots();
  }
}
