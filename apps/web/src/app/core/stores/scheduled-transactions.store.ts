import {computed, inject} from '@angular/core';
import {
  setError,
  setLoaded,
  setLoading,
  withCallState,
  withDevtools,
} from '@angular-architects/ngrx-toolkit';
import {
  patchState,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withState,
} from '@ngrx/signals';
import type {
  CreateScheduledTransactionRequest,
  ListDueSchedulesQuery,
  ListScheduledTransactionsQuery,
  ScheduledTransactionResponse,
  UpdateScheduledTransactionRequest,
} from '@peco/contracts';
import {Observable, catchError, map, of, tap} from 'rxjs';
import {ScheduledTransactionsApiService} from '../api/scheduled-transactions-api.service';
import {CreateScheduledTransactionDto} from '../dtos/create-scheduled-transaction.dto';
import {MonthlyCommitmentsSummary} from '../models/monthly-commitments.model';
import {ScheduledTransaction} from '../models/scheduled-transaction.model';
import {ScheduledTransactionsStorageService} from '../services/scheduled-transactions-storage.service';
import {mapMovementResponse} from '../utils/map-movement-response.util';
import {mapScheduledTransactionResponse} from '../utils/map-scheduled-transaction-response.util';
import {isIncomeSchedule} from '../utils/is-income-schedule.util';
import {isScheduleDue} from '../utils/is-schedule-due.util';
import {monthlyEquivalent} from '../utils/monthly-equivalent.util';
import {nextExecutionDate} from '../utils/next-execution-date.util';
import {toPeriod} from '../utils/to-period.util';
import {todayIsoDate} from '../utils/today-iso-date.util';
import {toIsoDate} from '../utils/to-iso-date.util';
import {toMovementType} from '../utils/to-movement-type.util';
import {MovementFilterType} from '../types/movement-filter-type.type';
import {AccountsStore} from './accounts.store';
import {AuthTokenStore} from './auth-token.store';
import {CatalogStore} from './catalog.store';
import {MovementsStore} from './movements.store';
import {ScheduledExecutionStatusEnum, ScheduledTransactionTypeEnum} from '@peco/enums';
import {IconName} from '@shared/components/app-icon/app-icon.component';

export interface CategoryDistributionItem {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: IconName;
  totalAmount: number;
  percentage: number;
}

interface DueSchedulesMeta {
  pendingOccurrences: number;
  skippedWhileInactive: number;
}

interface ScheduledTransactionsState {
  scheduledTransactions: ScheduledTransaction[];
  dueSchedules: ScheduledTransaction[];
  dueLoaded: boolean;
  dueMeta: DueSchedulesMeta;
  isLoading: boolean;
  timeframeFilterDays: number;
  searchQuery: string;
  typeFilter: MovementFilterType;
  selectedCategoryId: string | null;
}

const DEFAULT_TIMEFRAME_DAYS = 30;
const FALLBACK_CATEGORY_COLOR = '#94a3b8';
const EMPTY_DUE_META: DueSchedulesMeta = {pendingOccurrences: 0, skippedWhileInactive: 0};

const initialState = (): ScheduledTransactionsState => ({
  scheduledTransactions: inject(ScheduledTransactionsStorageService).getAll(),
  dueSchedules: [],
  dueLoaded: false,
  dueMeta: EMPTY_DUE_META,
  isLoading: false,
  timeframeFilterDays: DEFAULT_TIMEFRAME_DAYS,
  searchQuery: '',
  typeFilter: 'ALL',
  selectedCategoryId: null,
});

const byNextExecutionAscending = (a: ScheduledTransaction, b: ScheduledTransaction): number =>
  a.nextExecutionDate.localeCompare(b.nextExecutionDate);

export const ScheduledTransactionsStore = signalStore(
  {providedIn: 'root'},
  withState(initialState),
  withCallState(),
  withComputed(
    ({
      scheduledTransactions,
      dueSchedules,
      dueLoaded,
      timeframeFilterDays,
      searchQuery,
      typeFilter,
      selectedCategoryId,
    }) => {
      const accountsStore = inject(AccountsStore);
      const catalogStore = inject(CatalogStore);

      const activeSchedules = computed(() => scheduledTransactions().filter((item) => item.active));

      const today = computed(() => todayIsoDate());

      const timeframeLimitDate = computed(() =>
        toIsoDate(new Date(Date.now() + timeframeFilterDays() * 86_400_000)),
      );

      const localDueSchedules = computed(() =>
        [...activeSchedules()]
          .filter((item) => item.nextExecutionDate <= today())
          .sort(byNextExecutionAscending),
      );

      const dueTodayOrOverdue = computed(() =>
        dueLoaded() ? [...dueSchedules()].sort(byNextExecutionAscending) : localDueSchedules(),
      );

      const monthlyCommitmentsSummary = computed<MonthlyCommitmentsSummary>(() =>
        activeSchedules().reduce<MonthlyCommitmentsSummary>(
          (accumulator, item) => {
            if (item.type.key === ScheduledTransactionTypeEnum.TRANSFER.toString()) {
              return accumulator;
            }

            const amount = monthlyEquivalent(
              item.estimatedAmount,
              item.frequency,
              item.interval ?? 1,
            );

            if (isIncomeSchedule(item.type.key)) {
              accumulator.totalIncome += amount;
            } else {
              accumulator.totalExpenses += amount;
            }

            accumulator.netProjectedImpact = accumulator.totalIncome - accumulator.totalExpenses;

            return accumulator;
          },
          {totalIncome: 0, totalExpenses: 0, netProjectedImpact: 0},
        ),
      );

      const matchesSearchAndCategory = (item: ScheduledTransaction): boolean => {
        const query = searchQuery().trim().toLowerCase();
        if (query && !item.name.toLowerCase().includes(query)) return false;

        const category = selectedCategoryId();
        return category === null || item.categoryId === category;
      };

      const baseFilteredSchedules = computed(() =>
        [...activeSchedules()].filter(matchesSearchAndCategory).sort(byNextExecutionAscending),
      );

      const filteredSchedules = computed(() => {
        const type = typeFilter();
        if (type === 'ALL') return baseFilteredSchedules();

        return baseFilteredSchedules().filter((item) => toMovementType(item.type.key) === type);
      });

      const buildCategoryDistribution = (
        total: number,
        matchesType: (item: ScheduledTransaction) => boolean,
      ): CategoryDistributionItem[] => {
        if (total <= 0) return [];

        const categoriesById = new Map(
          catalogStore.categories().map((category) => [category.id, category]),
        );
        const grouped = new Map<string, CategoryDistributionItem>();

        for (const item of activeSchedules()) {
          if (!matchesType(item)) continue;

          const amount = monthlyEquivalent(
            item.estimatedAmount,
            item.frequency,
            item.interval ?? 1,
          );
          if (amount <= 0) continue;

          const existing = grouped.get(item.categoryId);
          if (existing) {
            existing.totalAmount += amount;
            continue;
          }

          const category = categoriesById.get(item.categoryId);
          grouped.set(item.categoryId, {
            categoryId: item.categoryId,
            categoryName: category?.displayName ?? 'Sin categoría',
            categoryColor: category?.color ?? FALLBACK_CATEGORY_COLOR,
            categoryIcon: category?.icon ?? 'folder-open',
            totalAmount: amount,
            percentage: 0,
          });
        }

        return [...grouped.values()]
          .map((entry) => ({
            ...entry,
            percentage: Math.round((entry.totalAmount / total) * 100),
          }))
          .sort((a, b) => b.totalAmount - a.totalAmount);
      };

      return {
        activeSchedules: computed(() => [...activeSchedules()].sort(byNextExecutionAscending)),
        pausedSchedules: computed(() =>
          scheduledTransactions()
            .filter((item) => !item.active)
            .sort(byNextExecutionAscending),
        ),
        today,
        timeframeLimitDate,
        dueTodayOrOverdue,
        upcomingInTimeframe: computed(() =>
          [...activeSchedules()]
            .filter(
              (item) =>
                item.nextExecutionDate >= today() && item.nextExecutionDate <= timeframeLimitDate(),
            )
            .sort(byNextExecutionAscending),
        ),
        monthlyCommitmentsSummary,
        projectedMonthlyNet: computed(() => monthlyCommitmentsSummary().netProjectedImpact),
        netImpact: computed(() => monthlyCommitmentsSummary().netProjectedImpact),
        projectedAvailableBalance: computed(
          () => accountsStore.availableBalance() + monthlyCommitmentsSummary().netProjectedImpact,
        ),
        incomeCommitmentPercentage: computed(() => {
          const {totalIncome, totalExpenses} = monthlyCommitmentsSummary();
          if (totalIncome <= 0) return 0;
          return Math.min(100, Math.max(0, Math.round((totalExpenses / totalIncome) * 100)));
        }),
        hasOverdueSchedules: computed(() =>
          dueTodayOrOverdue().some((item) => item.nextExecutionDate < today()),
        ),
        filteredSchedules,
        totalFilteredCount: computed(() => filteredSchedules().length),
        incomeFilteredCount: computed(
          () => baseFilteredSchedules().filter((item) => isIncomeSchedule(item.type.key)).length,
        ),
        expenseFilteredCount: computed(
          () =>
            baseFilteredSchedules().filter(
              (item) => item.type.key === ScheduledTransactionTypeEnum.EXPENSE.toString(),
            ).length,
        ),
        categoryDistributionSummary: computed(() =>
          buildCategoryDistribution(
            monthlyCommitmentsSummary().totalExpenses,
            (item) => item.type.key === ScheduledTransactionTypeEnum.EXPENSE.toString(),
          ),
        ),
        incomeCategoryDistributionSummary: computed(() =>
          buildCategoryDistribution(monthlyCommitmentsSummary().totalIncome, (item) =>
            isIncomeSchedule(item.type.key),
          ),
        ),
      };
    },
  ),
  withMethods((store) => {
    const api = inject(ScheduledTransactionsApiService);
    const storage = inject(ScheduledTransactionsStorageService);
    const authTokenStore = inject(AuthTokenStore);
    const accountsStore = inject(AccountsStore);
    const movementsStore = inject(MovementsStore);

    const commitLocal = (items: ScheduledTransaction[]): void => {
      patchState(store, {scheduledTransactions: items});
      storage.saveAll(items);
    };

    const commitRemote = (items: ScheduledTransaction[]): void => {
      patchState(store, {scheduledTransactions: items});
    };

    const upsertRemote = (item: ScheduledTransaction): void => {
      const exists = store.scheduledTransactions().some((entry) => entry.id === item.id);
      commitRemote(
        exists
          ? store.scheduledTransactions().map((entry) => (entry.id === item.id ? item : entry))
          : [...store.scheduledTransactions(), item],
      );
    };

    const toCreateRequest = (
      dto: CreateScheduledTransactionDto,
    ): CreateScheduledTransactionRequest => ({
      name: dto.name.trim(),
      estimatedAmount: dto.estimatedAmount,
      type: dto.type.key,
      categoryPublicId: dto.categoryId,
      sourceAccountPublicId: dto.sourceAccountId,
      ...(dto.destinationAccountId ? {destinationAccountPublicId: dto.destinationAccountId} : {}),
      frequency: dto.frequency,
      interval: dto.interval ?? 1,
      anchorDate: dto.anchorDate ?? dto.nextExecutionDate,
      autoApply: dto.autoApply,
      ...(dto.totalOccurrences !== undefined ? {totalOccurrences: dto.totalOccurrences} : {}),
      ...(dto.endDate !== undefined ? {endDate: dto.endDate} : {}),
    });

    const toUpdateRequest = (item: ScheduledTransaction): UpdateScheduledTransactionRequest => ({
      name: item.name.trim(),
      estimatedAmount: item.estimatedAmount,
      type: item.type.key,
      categoryPublicId: item.categoryId,
      sourceAccountPublicId: item.sourceAccountId,
      destinationAccountPublicId: item.destinationAccountId ?? null,
      frequency: item.frequency,
      interval: item.interval ?? 1,
      anchorDate: item.anchorDate,
      autoApply: item.autoApply,
      totalOccurrences: item.totalOccurrences ?? null,
      endDate: item.endDate ?? null,
      version: item.version,
    });

    const removeDueSchedule = (id: string): void => {
      if (!store.dueLoaded()) return;
      patchState(store, {
        dueSchedules: store.dueSchedules().filter((item) => item.id !== id),
      });
    };

    const syncDueAfterChange = (schedule: ScheduledTransaction): void => {
      if (!store.dueLoaded()) return;

      const withoutSchedule = store.dueSchedules().filter((item) => item.id !== schedule.id);
      const isDue = schedule.active && isScheduleDue(schedule.nextExecutionDate, todayIsoDate());

      patchState(store, {
        dueSchedules: isDue
          ? [...withoutSchedule, schedule].sort(byNextExecutionAscending)
          : withoutSchedule,
      });
    };

    const commitScheduleResponse = (
      response: ScheduledTransactionResponse,
    ): ScheduledTransaction => {
      const schedule = mapScheduledTransactionResponse(response);
      upsertRemote(schedule);
      syncDueAfterChange(schedule);
      return schedule;
    };

    const fail = <T>(error: unknown): Observable<T | null> => {
      patchState(store, setError(error));
      return of(null);
    };

    const failBoolean = (error: unknown): Observable<boolean> => {
      patchState(store, setError(error));
      return of(false);
    };

    // ── Local fallback for unauthenticated sessions ──

    const isStopConditionMet = (item: ScheduledTransaction): boolean => {
      const reachedOccurrences =
        item.totalOccurrences !== undefined && item.completedOccurrences >= item.totalOccurrences;
      const exceededEndDate = item.endDate !== undefined && item.nextExecutionDate > item.endDate;

      return reachedOccurrences || exceededEndDate;
    };

    const advanceSchedule = (item: ScheduledTransaction): ScheduledTransaction => {
      const completedOccurrences = item.completedOccurrences + 1;
      const advanced: ScheduledTransaction = {
        ...item,
        completedOccurrences,
        nextExecutionDate: nextExecutionDate(
          item.nextExecutionDate,
          item.frequency,
          item.interval ?? 1,
        ),
        updatedAt: new Date().toISOString(),
      };

      return isStopConditionMet(advanced) ? {...advanced, active: false} : advanced;
    };

    const advanceOccurrenceLocal = (id: string): void => {
      commitLocal(
        store
          .scheduledTransactions()
          .map((item) => (item.id === id ? advanceSchedule(item) : item)),
      );
    };

    const createLocal = (dto: CreateScheduledTransactionDto): ScheduledTransaction => {
      const now = new Date().toISOString();
      const item: ScheduledTransaction = {
        ...dto,
        id: crypto.randomUUID(),
        anchorDate: dto.anchorDate ?? dto.nextExecutionDate,
        active: dto.active ?? true,
        completedOccurrences: 0,
        version: 0,
        createdAt: now,
        updatedAt: now,
      };

      commitLocal([...store.scheduledTransactions(), item]);
      patchState(store, setLoaded());
      return item;
    };

    const updateLocal = (item: ScheduledTransaction): ScheduledTransaction | null => {
      const existing = store.scheduledTransactions().find((entry) => entry.id === item.id);
      if (!existing) return null;

      const updated: ScheduledTransaction = {
        ...existing,
        ...item,
        id: existing.id,
        anchorDate: item.anchorDate ?? existing.anchorDate,
        version: existing.version,
        updatedAt: new Date().toISOString(),
      };
      commitLocal(
        store.scheduledTransactions().map((entry) => (entry.id === existing.id ? updated : entry)),
      );
      return updated;
    };

    const toggleLocal = (id: string): ScheduledTransaction | null => {
      const existing = store.scheduledTransactions().find((item) => item.id === id);
      if (!existing) return null;

      const updated: ScheduledTransaction = {
        ...existing,
        active: !existing.active,
        updatedAt: new Date().toISOString(),
      };
      commitLocal(store.scheduledTransactions().map((item) => (item.id === id ? updated : item)));
      return updated;
    };

    const executeLocal = (id: string, actualAmount?: number): boolean => {
      const item = store.scheduledTransactions().find((entry) => entry.id === id);
      if (!item) return false;
      if (!isScheduleDue(item.nextExecutionDate, todayIsoDate())) return false;

      const movement = movementsStore.registerMovement({
        accountId: item.sourceAccountId,
        categoryId: item.categoryId,
        type: toMovementType(item.type.key),
        amount: actualAmount ?? item.estimatedAmount,
        targetAccountId: item.destinationAccountId,
        note: item.name,
        scheduledTransactionId: item.id,
      });

      if (!movement) return false;

      advanceOccurrenceLocal(id);
      return true;
    };

    const cancelLocal = (id: string): boolean => {
      const item = store.scheduledTransactions().find((entry) => entry.id === id);
      if (!item) return false;

      const movement = movementsStore.registerCanceledMovement({
        accountId: item.sourceAccountId,
        categoryId: item.categoryId,
        type: toMovementType(item.type.key),
        amount: item.estimatedAmount,
        targetAccountId: item.destinationAccountId,
        note: `${item.name} — omitido`,
        scheduledTransactionId: item.id,
      });

      if (!movement) return false;

      advanceOccurrenceLocal(id);
      return true;
    };

    const autoApplyLocal = (): string[] => {
      const today = todayIsoDate();
      const dueIds = store
        .activeSchedules()
        .filter((item) => item.autoApply && isScheduleDue(item.nextExecutionDate, today))
        .map((item) => item.id);

      const executedIds: string[] = [];
      try {
        for (const id of dueIds) {
          if (executeLocal(id)) executedIds.push(id);
        }
      } catch {
        // A storage failure while advancing one schedule must never block
        // the app from starting; keep the occurrences already applied.
      }

      return executedIds;
    };

    return {
      loadScheduledTransactions(
        query: Omit<ListScheduledTransactionsQuery, 'limit'> & {limit?: number} = {},
      ): void {
        if (!authTokenStore.isAuthenticated()) {
          patchState(store, {scheduledTransactions: storage.getAll()});
          patchState(store, setLoaded());
          return;
        }

        patchState(store, setLoading());
        api.list(query).subscribe({
          next: (result) => {
            patchState(store, {
              scheduledTransactions: result.data.map(mapScheduledTransactionResponse),
            });
            patchState(store, setLoaded());
          },
          error: (error: unknown) => patchState(store, setError(error)),
        });
      },
      loadScheduledTransactionsForPeriod(period: string): void {
        this.loadScheduledTransactions({period});
      },
      loadDueSchedules(query: ListDueSchedulesQuery = {}): void {
        if (!authTokenStore.isAuthenticated()) {
          patchState(store, {
            dueSchedules: store
              .activeSchedules()
              .filter((item) => item.nextExecutionDate <= todayIsoDate())
              .sort(byNextExecutionAscending),
            dueLoaded: true,
            dueMeta: EMPTY_DUE_META,
          });
          patchState(store, setLoaded());
          return;
        }

        patchState(store, setLoading());
        api.listDue(query).subscribe({
          next: (result) => {
            patchState(store, {
              dueSchedules: result.data.map(mapScheduledTransactionResponse),
              dueLoaded: true,
              dueMeta: {
                pendingOccurrences: result.meta.pendingOccurrences,
                skippedWhileInactive: result.meta.skippedWhileInactive,
              },
            });
            patchState(store, setLoaded());
          },
          error: (error: unknown) => patchState(store, setError(error)),
        });
      },
      loadScheduleDetail(publicId: string): Observable<ScheduledTransaction | null> {
        if (!authTokenStore.isAuthenticated()) {
          return of(store.scheduledTransactions().find((item) => item.id === publicId) ?? null);
        }

        patchState(store, setLoading());
        return api.getByPublicId(publicId).pipe(
          tap((response) => {
            upsertRemote(mapScheduledTransactionResponse(response));
            patchState(store, setLoaded());
          }),
          map((response) => mapScheduledTransactionResponse(response)),
          catchError((error: unknown) => fail<ScheduledTransaction>(error)),
        );
      },
      createScheduledTransaction(
        dto: CreateScheduledTransactionDto,
      ): Observable<ScheduledTransaction | null> {
        if (!authTokenStore.isAuthenticated()) return of(createLocal(dto));

        patchState(store, setLoading());
        return api.create(toCreateRequest(dto)).pipe(
          tap((response) => {
            upsertRemote(mapScheduledTransactionResponse(response));
            patchState(store, setLoaded());
          }),
          map((response) => mapScheduledTransactionResponse(response)),
          catchError((error: unknown) => fail<ScheduledTransaction>(error)),
        );
      },
      updateScheduledTransaction(
        item: ScheduledTransaction,
      ): Observable<ScheduledTransaction | null> {
        if (!authTokenStore.isAuthenticated()) return of(updateLocal(item));

        patchState(store, setLoading());
        return api.update(item.id, toUpdateRequest(item)).pipe(
          tap((response) => {
            upsertRemote(mapScheduledTransactionResponse(response));
            patchState(store, setLoaded());
          }),
          map((response) => mapScheduledTransactionResponse(response)),
          catchError((error: unknown) => fail<ScheduledTransaction>(error)),
        );
      },
      toggleScheduleActiveStatus(id: string): Observable<ScheduledTransaction | null> {
        if (!authTokenStore.isAuthenticated()) return of(toggleLocal(id));

        const target = store.scheduledTransactions().find((item) => item.id === id);
        if (!target) return of(null);

        patchState(store, setLoading());
        return api.toggle(id, {active: !target.active, version: target.version}).pipe(
          tap((response) => {
            commitScheduleResponse(response);
            patchState(store, setLoaded());
          }),
          map((response) => mapScheduledTransactionResponse(response)),
          catchError((error: unknown) => fail<ScheduledTransaction>(error)),
        );
      },
      deleteScheduledTransaction(id: string): Observable<boolean> {
        if (!authTokenStore.isAuthenticated()) {
          if (!store.scheduledTransactions().some((item) => item.id === id)) return of(false);

          commitLocal(store.scheduledTransactions().filter((item) => item.id !== id));
          removeDueSchedule(id);
          return of(true);
        }

        patchState(store, setLoading());
        return api.delete(id).pipe(
          tap(() => {
            commitRemote(store.scheduledTransactions().filter((item) => item.id !== id));
            removeDueSchedule(id);
            patchState(store, setLoaded());
          }),
          map(() => true),
          catchError((error: unknown) => failBoolean(error)),
        );
      },
      reassignCategoryId(sourceCategoryId: string, targetCategoryId: string): void {
        if (sourceCategoryId === targetCategoryId) return;
        if (!store.scheduledTransactions().some((item) => item.categoryId === sourceCategoryId)) {
          return;
        }

        commitLocal(
          store
            .scheduledTransactions()
            .map((item) =>
              item.categoryId === sourceCategoryId
                ? {...item, categoryId: targetCategoryId, updatedAt: new Date().toISOString()}
                : item,
            ),
        );

        if (store.selectedCategoryId() === sourceCategoryId) {
          patchState(store, {selectedCategoryId: null});
        }
      },
      scheduleById(id: string): ScheduledTransaction | undefined {
        return store.scheduledTransactions().find((item) => item.id === id);
      },
      setTimeframeFilterDays(days: number): void {
        patchState(store, {timeframeFilterDays: Math.max(1, Math.round(days))});
      },
      executeScheduledTransaction(id: string, actualAmount?: number): Observable<boolean> {
        if (!authTokenStore.isAuthenticated()) return of(executeLocal(id, actualAmount));

        patchState(store, setLoading());
        return api.execute(id, actualAmount === undefined ? {} : {actualAmount}).pipe(
          tap((response) => {
            commitScheduleResponse(response.schedule);
            if (response.movement) {
              movementsStore.commitServerMovement(mapMovementResponse(response.movement));
            }
            accountsStore.applyBalanceUpdates(response.balances);
            patchState(store, setLoaded());
          }),
          map(() => true),
          catchError((error: unknown) => failBoolean(error)),
        );
      },
      /**
       * Applies every missed occurrence once. Authenticated sessions use the
       * server catch-up endpoint; the local fallback keeps unauthenticated
       * development and tests working until the session is established.
       */
      autoApplyDueSchedules(asOf?: string): Observable<string[]> {
        if (!authTokenStore.isAuthenticated()) return of(autoApplyLocal());

        patchState(store, setLoading());
        return api.applyDue(asOf ? {asOf} : {}).pipe(
          tap((response) => {
            if (response.schedules.length > 0) {
              const incoming = response.schedules.map(mapScheduledTransactionResponse);
              const byId = new Map(incoming.map((item) => [item.id, item]));
              const existingIds = new Set(store.scheduledTransactions().map((item) => item.id));
              const merged = store
                .scheduledTransactions()
                .map((item) => byId.get(item.id) ?? item)
                .concat(incoming.filter((item) => !existingIds.has(item.id)));

              commitRemote(merged);
            }

            if (response.applied > 0) {
              const period = toPeriod(response.asOf);
              if (period) movementsStore.loadMovementsForPeriod(period);
            }

            patchState(store, setLoaded());
            this.loadDueSchedules();
          }),
          map((response) =>
            response.results
              .filter(
                (result) =>
                  result.status === ScheduledExecutionStatusEnum.APPLIED.toString() &&
                  result.movementPublicId !== null,
              )
              .map((result) => result.schedulePublicId),
          ),
          catchError((error: unknown) => {
            patchState(store, setError(error));
            return of([]);
          }),
        );
      },
      cancelScheduledOccurrence(id: string): Observable<boolean> {
        if (!authTokenStore.isAuthenticated()) return of(cancelLocal(id));

        const target = store.scheduledTransactions().find((item) => item.id === id);
        patchState(store, setLoading());
        return api.cancelOccurrence(id, target ? {note: `${target.name} — omitido`} : {}).pipe(
          tap((response) => {
            commitScheduleResponse(response.schedule);
            movementsStore.commitServerMovement(mapMovementResponse(response.movement));
            patchState(store, setLoaded());
          }),
          map(() => true),
          catchError((error: unknown) => failBoolean(error)),
        );
      },
      reset(): void {
        patchState(store, {
          scheduledTransactions: [],
          dueSchedules: [],
          dueLoaded: false,
          dueMeta: EMPTY_DUE_META,
          isLoading: false,
          timeframeFilterDays: DEFAULT_TIMEFRAME_DAYS,
          searchQuery: '',
          typeFilter: 'ALL',
          selectedCategoryId: null,
        });
        patchState(store, setLoaded());
      },
      resetError(): void {
        patchState(store, setLoaded());
      },
      setSearchQuery(query: string): void {
        patchState(store, {searchQuery: query});
      },
      setTypeFilter(type: MovementFilterType): void {
        patchState(store, {typeFilter: type});
      },
      setCategoryFilter(categoryId: string | null): void {
        patchState(store, {selectedCategoryId: categoryId});
      },
      resetFilters(): void {
        patchState(store, {
          searchQuery: '',
          typeFilter: 'ALL',
          selectedCategoryId: null,
        });
      },
    };
  }),
  withHooks({
    onInit(store) {
      store.loadScheduledTransactions();
      store.loadDueSchedules();
      store.autoApplyDueSchedules().subscribe();
    },
  }),
  withDevtools('ScheduledTransactionsStore'),
);
