import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {Observable} from 'rxjs';
import {SCHEDULED_TRANSACTION_TYPE_MAP} from '@core/constants';
import {CreateScheduledTransactionDto} from '@core/dtos/create-scheduled-transaction.dto';
import {provideAppIcons} from '@core/icons/app-icons.provider';
import {
  provideFakeAccountsStore,
  provideFakeCatalogStore,
} from '@core/testing/fake-store-providers';
import {AccountsStore} from '@core/stores/accounts.store';
import {GlobalPeriodStore} from '@core/stores/global-period.store';
import {MovementsStore} from '@core/stores/movements.store';
import {ScheduledTransactionsStore} from '@core/stores/scheduled-transactions.store';
import {ScheduledTransactionTypeKey} from '@core/types';
import {shiftPeriod} from '@core/utils';
import {UpcomingPaymentsWidgetComponent} from './upcoming-payments-widget.component';
import {ScheduledTransactionTypeEnum} from '@peco/enums';

const MAX_ITEMS = 5;

/** Unwraps a synchronous (local fallback) observable into its first value. */
const resolveValue = <T>(source: Observable<T>): T => {
  let value: T | undefined;
  let emitted = false;
  source.subscribe((next) => {
    value = next;
    emitted = true;
  });

  if (!emitted) throw new Error('Observable did not emit a value');
  return value as T;
};

describe('UpcomingPaymentsWidgetComponent', () => {
  let scheduledStore: InstanceType<typeof ScheduledTransactionsStore>;
  let accountsStore: InstanceType<typeof AccountsStore>;

  const isoFromToday = (offsetDays: number): string => {
    const date = new Date(Date.now() + offsetDays * 86_400_000);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const create = (overrides: Partial<CreateScheduledTransactionDto>): void => {
    resolveValue(
      scheduledStore.createScheduledTransaction({
        name: 'Pago',
        estimatedAmount: 100,
        type: SCHEDULED_TRANSACTION_TYPE_MAP[ScheduledTransactionTypeEnum.EXPENSE.toString()],
        categoryId: 'services',
        sourceAccountId: accountsStore.accounts()[0].id,
        frequency: 'MONTHLY',
        interval: 1,
        nextExecutionDate: isoFromToday(1),
        autoApply: false,
        active: true,
        ...overrides,
      }),
    );
  };

  beforeEach(() => {
    // Freeze "today" mid-month so overdue and upcoming dates stay in the same
    // period regardless of the day the suite runs on.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-15T12:00:00.000Z'));
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [UpcomingPaymentsWidgetComponent],
      providers: [
        provideRouter([]),
        provideAppIcons(),
        provideFakeAccountsStore(),
        provideFakeCatalogStore(),
        MovementsStore,
        ScheduledTransactionsStore,
      ],
    });

    scheduledStore = TestBed.inject(ScheduledTransactionsStore);
    accountsStore = TestBed.inject(AccountsStore);
  });

  afterEach(() => vi.useRealTimers());

  it('limits the pending list to five items', () => {
    for (let index = 0; index < 7; index++) {
      create({name: `Pago ${index}`, nextExecutionDate: isoFromToday(-index - 1)});
    }

    const fixture = TestBed.createComponent(UpcomingPaymentsWidgetComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.upcoming().length).toBe(MAX_ITEMS);
  });

  it('prioritizes overdue schedules over upcoming ones', () => {
    create({name: 'Vencido A', nextExecutionDate: isoFromToday(-5)});
    create({name: 'Vencido B', nextExecutionDate: isoFromToday(-3)});
    for (let index = 0; index < 6; index++) {
      create({name: `Futuro ${index}`, nextExecutionDate: isoFromToday(index + 1)});
    }

    const fixture = TestBed.createComponent(UpcomingPaymentsWidgetComponent);
    fixture.detectChanges();

    const names = fixture.componentInstance.upcoming().map((schedule) => schedule.name);
    expect(names.length).toBe(MAX_ITEMS);
    expect(names[0]).toBe('Vencido A');
    expect(names[1]).toBe('Vencido B');
  });

  it('shows a link to manage the scheduled transactions', () => {
    const fixture = TestBed.createComponent(UpcomingPaymentsWidgetComponent);
    fixture.detectChanges();

    const link = (fixture.nativeElement as HTMLElement).querySelector('a[href="/scheduled"]');
    expect(link).not.toBeNull();
  });

  it('shows only applied payments when a closed period is selected', () => {
    const globalPeriodStore = TestBed.inject(GlobalPeriodStore);
    const previousKey = shiftPeriod(globalPeriodStore.selectedPeriodKey(), -1);
    const [year, month] = previousKey.split('-').map(Number);

    globalPeriodStore.setPeriod(year, month);
    create({name: 'Pendiente actual', nextExecutionDate: isoFromToday(1)});

    const fixture = TestBed.createComponent(UpcomingPaymentsWidgetComponent);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.upcoming().length).toBe(0);
    expect(compiled.textContent).toContain('Pagos aplicados');
    expect(compiled.textContent).toContain('No hubo pagos programados aplicados en este período.');
  });
});
