import {TestBed} from '@angular/core/testing';
import {of} from 'rxjs';
import {provideApiTesting} from '../api/api-testing.providers';
import {AccountsStore} from '../stores/accounts.store';
import {CatalogStore} from '../stores/catalog.store';
import {GlobalPeriodStore} from '../stores/global-period.store';
import {MovementsStore} from '../stores/movements.store';
import {PeriodSnapshotsStore} from '../stores/period-snapshots.store';
import {ReportsStore} from '../stores/reports.store';
import {ScheduledTransactionsStore} from '../stores/scheduled-transactions.store';
import {SessionCacheService} from './session-cache.service';
import {SessionStateService} from './session-state.service';

describe('SessionCacheService', () => {
  let events: SessionStateService;
  let accounts: InstanceType<typeof AccountsStore>;
  let catalog: InstanceType<typeof CatalogStore>;
  let movements: InstanceType<typeof MovementsStore>;
  let scheduled: InstanceType<typeof ScheduledTransactionsStore>;
  let snapshots: InstanceType<typeof PeriodSnapshotsStore>;
  let reports: InstanceType<typeof ReportsStore>;
  let globalPeriod: InstanceType<typeof GlobalPeriodStore>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideApiTesting(), SessionCacheService],
    });
    TestBed.inject(SessionCacheService);
    events = TestBed.inject(SessionStateService);
    accounts = TestBed.inject(AccountsStore);
    catalog = TestBed.inject(CatalogStore);
    movements = TestBed.inject(MovementsStore);
    scheduled = TestBed.inject(ScheduledTransactionsStore);
    snapshots = TestBed.inject(PeriodSnapshotsStore);
    reports = TestBed.inject(ReportsStore);
    globalPeriod = TestBed.inject(GlobalPeriodStore);
  });

  it('clears every business cache on sign-in and reloads the device data', () => {
    const resets = [
      vi.spyOn(accounts, 'reset'),
      vi.spyOn(catalog, 'reset'),
      vi.spyOn(movements, 'reset'),
      vi.spyOn(scheduled, 'reset'),
      vi.spyOn(snapshots, 'reset'),
      vi.spyOn(reports, 'reset'),
      vi.spyOn(globalPeriod, 'resetToCurrentPeriod'),
    ];
    const reloads = [
      vi.spyOn(accounts, 'loadAccounts'),
      vi.spyOn(catalog, 'loadCatalogs'),
      vi.spyOn(movements, 'loadMovements'),
      vi.spyOn(scheduled, 'loadScheduledTransactions'),
      vi.spyOn(scheduled, 'autoApplyDueSchedules').mockReturnValue(of([])),
      vi.spyOn(snapshots, 'loadSnapshots'),
    ];

    events.notifySignedIn();

    for (const reset of resets) expect(reset).toHaveBeenCalledTimes(1);
    for (const reload of reloads) expect(reload).toHaveBeenCalledTimes(1);
  });

  it('only clears caches on sign-out', () => {
    const reset = vi.spyOn(accounts, 'reset');
    const reload = vi.spyOn(accounts, 'loadAccounts');

    events.notifySignedOut();

    expect(reset).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });
});
