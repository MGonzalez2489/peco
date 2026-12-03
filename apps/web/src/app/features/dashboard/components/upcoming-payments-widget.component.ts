import {ChangeDetectionStrategy, Component, computed, effect, inject, signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {MOVEMENT_TYPE_PALETTE} from '@core/constants';
import {Movement, ScheduledTransaction} from '@core/models';
import {AccountsStore} from '@core/stores/accounts.store';
import {CatalogStore} from '@core/stores/catalog.store';
import {GlobalPeriodStore} from '@core/stores/global-period.store';
import {MovementsStore} from '@core/stores/movements.store';
import {ScheduledTransactionsStore} from '@core/stores/scheduled-transactions.store';
import {ScheduledTransactionTypeKey} from '@core/types';
import {
  formatLocalDate,
  isScheduleDue,
  recurrenceLabel,
  toMovementType,
  toPeriod,
  toSoftCategoryColor,
} from '@core/utils';
import {ExecuteScheduleModalComponent} from '@features/scheduled/components';
import {AppIconComponent, MovementListComponent} from '@shared/components';
import {PrivacyCurrencyPipe} from '@shared/pipes/privacy-currency.pipe';
import {ScheduledTransactionTypeEnum} from '@peco/enums';

const MAX_UPCOMING_ITEMS = 5;
const FALLBACK_CATEGORY_COLOR = '#94a3b8';

interface StatusPill {
  label: string;
  chip: string;
}

@Component({
  selector: 'app-upcoming-payments-widget',
  imports: [
    RouterLink,
    PrivacyCurrencyPipe,
    ExecuteScheduleModalComponent,
    AppIconComponent,
    MovementListComponent,
  ],
  templateUrl: './upcoming-payments-widget.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpcomingPaymentsWidgetComponent {
  readonly scheduledStore = inject(ScheduledTransactionsStore);
  readonly accountsStore = inject(AccountsStore);
  readonly catalogStore = inject(CatalogStore);
  private readonly movementsStore = inject(MovementsStore);
  private readonly globalPeriodStore = inject(GlobalPeriodStore);

  readonly selectedPeriodKey = this.globalPeriodStore.selectedPeriodKey;
  readonly isPastPeriod = this.globalPeriodStore.isPastPeriod;
  readonly isCurrentPeriod = this.globalPeriodStore.isCurrentPeriod;
  readonly formattedPeriodLabel = this.globalPeriodStore.formattedPeriodLabel;

  readonly appliedMovements = computed<Movement[]>(() =>
    this.movementsStore
      .visibleMovements()
      .filter(
        (movement) =>
          Boolean(movement.scheduledTransactionId) &&
          !movement.isCanceled &&
          !movement.isReversal &&
          toPeriod(movement.date) === this.selectedPeriodKey(),
      ),
  );

  readonly upcoming = computed<ScheduledTransaction[]>(() => {
    if (this.isPastPeriod()) return [];

    const periodKey = this.selectedPeriodKey();
    const base = this.isCurrentPeriod()
      ? [...this.scheduledStore.dueTodayOrOverdue(), ...this.scheduledStore.upcomingInTimeframe()]
      : this.scheduledStore
          .activeSchedules()
          .filter((schedule) => toPeriod(schedule.nextExecutionDate) === periodKey);

    const merged = [...base]
      .filter((schedule) => {
        const schedulePeriod = toPeriod(schedule.nextExecutionDate);
        return this.isCurrentPeriod()
          ? schedulePeriod !== '' && schedulePeriod <= periodKey
          : schedulePeriod === periodKey;
      })
      .sort((first, second) => first.nextExecutionDate.localeCompare(second.nextExecutionDate));

    const seen = new Set<string>();
    const unique = merged.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
    return unique.slice(0, MAX_UPCOMING_ITEMS);
  });

  readonly executeOpen = signal(false);
  readonly scheduleToExecute = signal<ScheduledTransaction | null>(null);

  readonly widgetTitle = computed(() => {
    if (this.isPastPeriod()) return 'Pagos aplicados';
    if (this.isCurrentPeriod()) return 'Próximos movimientos';
    return `Programados de ${this.formattedPeriodLabel()}`;
  });

  readonly emptyMessage = computed(() => {
    if (this.isCurrentPeriod()) {
      return `No tienes pagos programados en los próximos ${this.timeframeDays()} días.`;
    }
    return `No tienes pagos programados en ${this.formattedPeriodLabel()}.`;
  });

  readonly timeframeDays = this.scheduledStore.timeframeFilterDays;

  protected readonly amountPalette = MOVEMENT_TYPE_PALETTE;

  protected readonly frequencyLabel = (schedule: ScheduledTransaction): string =>
    recurrenceLabel(schedule.frequency, schedule.interval ?? 1);

  protected readonly amountSign = (schedule: ScheduledTransaction): string =>
    this.amountPalette[toMovementType(schedule.type.key)].sign;

  protected readonly amountText = (schedule: ScheduledTransaction): string =>
    this.amountPalette[toMovementType(schedule.type.key)].text;

  protected readonly category = (schedule: ScheduledTransaction) =>
    this.catalogStore.categories().find((item) => item.id === schedule.categoryId) ?? null;

  protected readonly categoryIcon = (schedule: ScheduledTransaction) =>
    this.category(schedule)?.icon ?? 'folder-open';

  protected readonly categoryColor = (schedule: ScheduledTransaction) =>
    this.category(schedule)?.color ?? FALLBACK_CATEGORY_COLOR;

  protected readonly categoryBackground = (schedule: ScheduledTransaction) =>
    toSoftCategoryColor(this.categoryColor(schedule), '20');

  protected readonly canExecute = (schedule: ScheduledTransaction): boolean =>
    schedule.active && isScheduleDue(schedule.nextExecutionDate, this.scheduledStore.today());

  protected readonly statusPill = (schedule: ScheduledTransaction): StatusPill => {
    const today = this.scheduledStore.today();

    if (schedule.nextExecutionDate < today) {
      return {
        label: 'Vencido',
        chip: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
      };
    }

    if (schedule.nextExecutionDate === today) {
      return {
        label: 'Hoy',
        chip: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
      };
    }

    return {
      label: `Disponible el ${formatLocalDate(schedule.nextExecutionDate).slice(0, 5)}`,
      chip: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
    };
  };

  protected readonly accountName = (schedule: ScheduledTransaction): string =>
    this.accountsStore.accounts().find((account) => account.id === schedule.sourceAccountId)
      ?.name ?? 'Sin cuenta';

  protected readonly nextDueAmount = computed(() =>
    this.upcoming().reduce((total, schedule) => {
      if (schedule.type.key === ScheduledTransactionTypeEnum.INCOME.toString()) return total;
      return total + schedule.estimatedAmount;
    }, 0),
  );

  constructor() {
    effect(() => {
      const period = this.selectedPeriodKey();
      this.scheduledStore.loadScheduledTransactionsForPeriod(period);
      if (this.isCurrentPeriod()) this.scheduledStore.loadDueSchedules();
    });
  }

  openExecute(schedule: ScheduledTransaction): void {
    if (this.isPastPeriod()) return;

    this.scheduleToExecute.set(schedule);
    this.executeOpen.set(true);
  }

  closeExecute(): void {
    this.executeOpen.set(false);
    this.scheduleToExecute.set(null);
  }

  applyExecution(amount: number): void {
    const schedule = this.scheduleToExecute();
    if (!schedule || this.isPastPeriod()) return;

    this.scheduledStore.executeScheduledTransaction(schedule.id, amount).subscribe();
    this.closeExecute();
  }

  cancelOccurrence(schedule: ScheduledTransaction): void {
    if (this.isPastPeriod()) return;

    this.scheduledStore.cancelScheduledOccurrence(schedule.id).subscribe();
  }
}
