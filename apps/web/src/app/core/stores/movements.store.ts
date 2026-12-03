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
  CreateMovementRequest,
  ListMovementsQuery,
  UpdateMovementRequest,
} from '@peco/contracts';
import {Observable, catchError, map, of, tap} from 'rxjs';
import {MovementsApiService} from '../api/movements-api.service';
import {DEFAULT_API_LIST_LIMIT} from '../constants/default-api-list-limit.constant';
import {CreateMovementDTO} from '../dtos/create-movement.dto';
import {EditMovementDTO} from '../dtos/edit-movement.dto';
import {Movement} from '../models/movement.model';
import {MovementFilters} from '../models/movement-filters.model';
import {AccountType} from '../types/account-type.type';
import {BalanceOperation} from '../types/balance-operation.type';
import {buildReversalMovement} from '../utils/build-reversal-movement.util';
import {calculateMovementTotals} from '../utils/calculate-movement-totals.util';
import {groupMovementsByDate} from '../utils/group-movements-by-date.util';
import {isReversalMovement} from '../utils/is-reversal-movement.util';
import {mapMovementResponse} from '../utils/map-movement-response.util';
import {matchesNoteQuery} from '../utils/matches-note-query.util';
import {movementBalanceImpact} from '../utils/movement-balance-impact.util';
import {movementEditBlockMessage} from '../utils/movement-edit-block-message.util';
import {AccountsStore} from './accounts.store';
import {AuthTokenStore} from './auth-token.store';
import {CatalogStore} from './catalog.store';
import {UserPreferencesStore} from './user-preferences.store';
import {MovementTypeEnum} from '@peco/enums';

interface MovementsState {
  movements: Movement[];
  filters: MovementFilters;
  totals: {totalIncome: number; totalExpenses: number; netBalance: number; count: number};
  nextCursor: string | null;
}

const INITIAL_FILTERS: MovementFilters = {
  type: 'ALL',
  accountId: '',
  categoryId: '',
  accountType: 'ALL',
  note: '',
};

const EMPTY_TOTALS = {totalIncome: 0, totalExpenses: 0, netBalance: 0, count: 0};

const INITIAL_STATE: MovementsState = {
  movements: [],
  filters: INITIAL_FILTERS,
  totals: EMPTY_TOTALS,
  nextCursor: null,
};

const byNewestFirst = (a: Movement, b: Movement): number => b.date.localeCompare(a.date);

export const MovementsStore = signalStore(
  {providedIn: 'root'},
  withState(INITIAL_STATE),
  withCallState(),
  withComputed(({movements, filters, totals}) => {
    const userPreferencesStore = inject(UserPreferencesStore);
    const accountsStore = inject(AccountsStore);

    const isHiddenByPreference = (movement: Movement): boolean =>
      userPreferencesStore.hideReversal() && isReversalMovement(movement);

    const visibleMovements = computed(() =>
      movements()
        .filter((movement) => !isHiddenByPreference(movement))
        .sort(byNewestFirst),
    );

    const filtered = () => {
      const {type, accountId, categoryId, accountType, note} = filters();
      const accountTypeById = new Map<string, AccountType>();
      for (const account of accountsStore.accounts()) {
        accountTypeById.set(account.id, account.type);
      }

      const matchesAccountType = (movement: Movement): boolean => {
        if (accountType === 'ALL') return true;
        return (
          accountTypeById.get(movement.accountId) === accountType ||
          (movement.targetAccountId !== undefined &&
            accountTypeById.get(movement.targetAccountId) === accountType)
        );
      };

      return visibleMovements()
        .filter((movement) => {
          const matchesType = type === 'ALL' || movement.type === type;
          const matchesAccount =
            !accountId ||
            movement.accountId === accountId ||
            movement.targetAccountId === accountId;
          const matchesCategory = !categoryId || movement.categoryId === categoryId;
          return (
            matchesType &&
            matchesAccount &&
            matchesCategory &&
            matchesAccountType(movement) &&
            matchesNoteQuery(movement.note, note)
          );
        })
        .sort(byNewestFirst);
    };

    return {
      sortedMovements: computed(() => [...movements()].sort(byNewestFirst)),
      visibleMovements,
      filteredMovements: computed(filtered),
      groupedMovementsByDate: computed(() => groupMovementsByDate(filtered())),
      filteredTotals: computed(() => {
        const current = filtered();
        return current.length > 0 ? calculateMovementTotals(current) : totals();
      }),
      activeFilterCount: computed(() => {
        const {type, accountId, categoryId, accountType, note} = filters();
        return (
          (type !== 'ALL' ? 1 : 0) +
          (accountId ? 1 : 0) +
          (categoryId ? 1 : 0) +
          (accountType !== 'ALL' ? 1 : 0) +
          (note.trim() ? 1 : 0)
        );
      }),
      hasActiveFilters: computed(() => {
        const {type, accountId, categoryId, accountType, note} = filters();
        return (
          type !== 'ALL' ||
          accountId !== '' ||
          categoryId !== '' ||
          accountType !== 'ALL' ||
          note.trim() !== ''
        );
      }),
    };
  }),
  withMethods((store) => {
    const api = inject(MovementsApiService);
    const accountsStore = inject(AccountsStore);
    const authTokenStore = inject(AuthTokenStore);
    const catalogStore = inject(CatalogStore);

    const commitMovements = (movements: Movement[]): void => {
      patchState(store, {movements});
    };

    const upsertMovement = (movement: Movement): void => {
      const exists = store.movements().some((item) => item.id === movement.id);
      patchState(store, {
        movements: exists
          ? store.movements().map((item) => (item.id === movement.id ? movement : item))
          : [movement, ...store.movements()],
      });
    };

    const applyBalances = (
      updates: {accountPublicId: string; currentBalance: number; version: number}[],
    ): void => {
      accountsStore.applyBalanceUpdates(updates);
    };

    const toListQuery = (): Omit<ListMovementsQuery, 'limit'> & {limit?: number} => {
      const {type, accountId, categoryId, accountType, note} = store.filters();
      return {
        limit: DEFAULT_API_LIST_LIMIT,
        ...(type !== 'ALL' ? {type} : {}),
        ...(accountId ? {accountPublicId: accountId} : {}),
        ...(categoryId ? {categoryPublicId: categoryId} : {}),
        ...(accountType !== 'ALL' ? {accountType} : {}),
        ...(note.trim() ? {note: note.trim()} : {}),
      };
    };

    const loadMovements = (
      query: Omit<ListMovementsQuery, 'limit'> & {limit?: number} = {},
    ): void => {
      if (!authTokenStore.isAuthenticated()) {
        patchState(store, {movements: [], totals: EMPTY_TOTALS, nextCursor: null});
        patchState(store, setLoaded());
        return;
      }

      patchState(store, setLoading());
      api.list({...toListQuery(), ...query}).subscribe({
        next: (result) => {
          patchState(store, {
            movements: result.data.map(mapMovementResponse),
            totals: result.meta.totals ?? EMPTY_TOTALS,
            nextCursor: result.meta.nextCursor ?? null,
          });
          patchState(store, setLoaded());
        },
        error: (error: unknown) => patchState(store, setError(error)),
      });
    };

    // ── Transitional local operations (used by not-yet-migrated stores) ──

    const applyBalanceImpact = (movement: Movement): void => {
      const sourceOperation: BalanceOperation =
        movement.type === MovementTypeEnum.INCOME.toString() ? 'ADD' : 'SUBTRACT';
      accountsStore.updateBalance(movement.accountId, movement.amount, sourceOperation);
      if (movement.type === MovementTypeEnum.TRANSFER.toString() && movement.targetAccountId) {
        accountsStore.updateBalance(movement.targetAccountId, movement.amount, 'ADD');
      }
    };

    const accountExists = (id: string | undefined): boolean =>
      Boolean(id) && accountsStore.accounts().some((account) => account.id === id);

    const applyBalanceDeltas = (deltas: Map<string, number>): void => {
      for (const [accountId, delta] of deltas) {
        if (delta === 0) continue;
        const operation: BalanceOperation = delta > 0 ? 'ADD' : 'SUBTRACT';
        accountsStore.updateBalance(accountId, Math.abs(delta), operation);
      }
    };

    return {
      loadMovements,
      /** Loads movements for a specific period key (YYYY-MM). */
      loadMovementsForPeriod(period: string): void {
        loadMovements({period});
      },
      createMovement(dto: CreateMovementDTO): Observable<Movement | null> {
        if (!authTokenStore.isAuthenticated()) {
          return of(this.registerMovement(dto));
        }

        const body: CreateMovementRequest = {
          type: dto.type,
          amount: dto.amount,
          ...(dto.date ? {date: dto.date} : {}),
          ...(dto.note ? {note: dto.note} : {}),
          accountPublicId: dto.accountId,
          ...(dto.categoryId ? {categoryPublicId: dto.categoryId} : {}),
          ...(dto.targetAccountId ? {targetAccountPublicId: dto.targetAccountId} : {}),
        };

        patchState(store, setLoading());
        return api.create(body).pipe(
          tap((response) => {
            const movement = mapMovementResponse(response.movement);
            upsertMovement(movement);
            applyBalances(response.balances);
            patchState(store, setLoaded());
          }),
          map((response) => mapMovementResponse(response.movement)),
          catchError((error: unknown) => {
            patchState(store, setError(error));
            return of(null);
          }),
        );
      },
      saveMovement(id: string, dto: EditMovementDTO): Observable<Movement | null> {
        if (!authTokenStore.isAuthenticated()) {
          const ok = this.editMovement(id, dto);
          return of(ok ? (store.movements().find((movement) => movement.id === id) ?? null) : null);
        }

        const target = store.movements().find((movement) => movement.id === id);
        const body: UpdateMovementRequest = {
          amount: dto.amount,
          accountPublicId: dto.accountId,
          categoryPublicId: dto.categoryId,
          ...(dto.note !== undefined ? {note: dto.note} : {}),
          ...(dto.targetAccountId ? {targetAccountPublicId: dto.targetAccountId} : {}),
          ...(target?.version !== undefined ? {version: target.version} : {}),
        };

        patchState(store, setLoading());
        return api.update(id, body).pipe(
          tap((response) => {
            const movement = mapMovementResponse(response.movement);
            const replaced = response.replacedPublicId;
            patchState(store, {
              movements: store
                .movements()
                .filter((item) => item.id !== id && item.id !== replaced)
                .concat(movement)
                .sort(byNewestFirst),
            });
            applyBalances(response.balances);
            patchState(store, setLoaded());
          }),
          map((response) => mapMovementResponse(response.movement)),
          catchError((error: unknown) => {
            patchState(store, setError(error));
            return of(null);
          }),
        );
      },
      revertMovement(id: string): Observable<boolean> {
        if (!authTokenStore.isAuthenticated()) {
          return of(this.revertMovementLocal(id));
        }

        patchState(store, setLoading());
        return api.revert(id).pipe(
          tap((response) => {
            const original = mapMovementResponse(response.original);
            const reversal = mapMovementResponse(response.reversal);
            patchState(store, {
              movements: [
                reversal,
                ...store.movements().map((m) => (m.id === id ? original : m)),
              ].sort(byNewestFirst),
            });
            applyBalances(response.balances);
            patchState(store, setLoaded());
          }),
          map(() => true),
          catchError((error: unknown) => {
            patchState(store, setError(error));
            return of(false);
          }),
        );
      },
      deleteMovement(id: string): Observable<boolean> {
        if (!authTokenStore.isAuthenticated()) {
          patchState(store, {
            movements: store.movements().filter((movement) => movement.id !== id),
          });
          patchState(store, setLoaded());
          return of(true);
        }

        patchState(store, setLoading());
        return api.delete(id).pipe(
          tap((result) => {
            patchState(store, {
              movements: store.movements().filter((movement) => movement.id !== id),
            });
            applyBalances(result.balances);
            patchState(store, setLoaded());
          }),
          map(() => true),
          catchError((error: unknown) => {
            patchState(store, setError(error));
            return of(false);
          }),
        );
      },

      /**
       * Commits a movement that was already persisted by the server (for
       * example one produced by executing a scheduled occurrence). Balances are
       * applied separately by the caller with `applyBalanceUpdates`.
       */
      commitServerMovement(movement: Movement): void {
        upsertMovement(movement);
        patchState(store, setLoaded());
      },

      // ── Transitional local ops for stores not yet migrated (Phase 4) ──
      registerMovement(dto: CreateMovementDTO): Movement | null {
        try {
          const movement: Movement = {
            id: crypto.randomUUID(),
            date: dto.date ?? new Date().toISOString(),
            accountId: dto.accountId,
            categoryId: dto.categoryId || catalogStore.defaultCategoryIdFor(dto.type),
            type: dto.type,
            amount: dto.amount,
            note: dto.note,
            targetAccountId: dto.targetAccountId,
            scheduledTransactionId: dto.scheduledTransactionId,
          };
          commitMovements([movement, ...store.movements()]);
          applyBalanceImpact(movement);
          patchState(store, setLoaded());
          return movement;
        } catch (error) {
          patchState(store, setError(error));
          return null;
        }
      },
      registerCanceledMovement(
        dto: CreateMovementDTO & {scheduledTransactionId?: string},
      ): Movement | null {
        try {
          const movement: Movement = {
            id: crypto.randomUUID(),
            date: dto.date ?? new Date().toISOString(),
            accountId: dto.accountId,
            categoryId: dto.categoryId || catalogStore.defaultCategoryIdFor(dto.type),
            type: dto.type,
            amount: dto.amount,
            note: dto.note,
            targetAccountId: dto.targetAccountId,
            isCanceled: true,
            scheduledTransactionId: dto.scheduledTransactionId,
          };
          commitMovements([movement, ...store.movements()]);
          patchState(store, setLoaded());
          return movement;
        } catch (error) {
          patchState(store, setError(error));
          return null;
        }
      },
      editMovement(id: string, dto: EditMovementDTO): boolean {
        const original = store.movements().find((movement) => movement.id === id);
        if (!original) {
          patchState(store, setError(new Error('El movimiento que intentas editar no existe.')));
          return false;
        }
        const blockMessage = movementEditBlockMessage(original);
        if (blockMessage) {
          patchState(store, setError(new Error(blockMessage)));
          return false;
        }
        if (!Number.isInteger(dto.amount) || dto.amount <= 0) {
          patchState(
            store,
            setError(new Error('El monto debe ser un entero de centavos mayor que cero.')),
          );
          return false;
        }
        if (!accountExists(dto.accountId)) {
          patchState(store, setError(new Error('Selecciona una cuenta válida.')));
          return false;
        }
        if (original.type === MovementTypeEnum.TRANSFER.toString()) {
          if (!accountExists(dto.targetAccountId) || dto.targetAccountId === dto.accountId) {
            patchState(store, setError(new Error('Selecciona una cuenta destino válida.')));
            return false;
          }
        }
        try {
          const updated: Movement = {
            ...original,
            accountId: dto.accountId,
            categoryId: dto.categoryId,
            amount: dto.amount,
            note: dto.note,
            targetAccountId:
              original.type === MovementTypeEnum.TRANSFER.toString()
                ? dto.targetAccountId
                : undefined,
            updatedAt: new Date().toISOString(),
          };
          const deltas = new Map<string, number>();
          const accumulate = (accountId: string | undefined, delta: number): void => {
            if (!accountId || delta === 0) return;
            deltas.set(accountId, (deltas.get(accountId) ?? 0) + delta);
          };
          accumulate(original.accountId, -movementBalanceImpact(original, original.accountId));
          if (original.type === MovementTypeEnum.TRANSFER.toString() && original.targetAccountId) {
            accumulate(
              original.targetAccountId,
              -movementBalanceImpact(original, original.targetAccountId),
            );
          }
          accumulate(updated.accountId, movementBalanceImpact(updated, updated.accountId));
          if (updated.type === MovementTypeEnum.TRANSFER.toString() && updated.targetAccountId) {
            accumulate(
              updated.targetAccountId,
              movementBalanceImpact(updated, updated.targetAccountId),
            );
          }
          commitMovements(store.movements().map((m) => (m.id === original.id ? updated : m)));
          applyBalanceDeltas(deltas);
          patchState(store, setLoaded());
          return true;
        } catch (error) {
          patchState(store, setError(error));
          return false;
        }
      },
      revertMovementLocal(id: string): boolean {
        const original = store.movements().find((movement) => movement.id === id);
        if (!original || original.isReversal || original.isCanceled) return false;
        try {
          const reversal = buildReversalMovement(original);
          const next = store
            .movements()
            .map((movement) =>
              movement.id === original.id ? {...movement, isReversal: true} : movement,
            );
          commitMovements([reversal, ...next]);
          applyBalanceImpact(reversal);
          patchState(store, setLoaded());
          return true;
        } catch (error) {
          patchState(store, setError(error));
          return false;
        }
      },

      setFilters(filters: Partial<MovementFilters>): void {
        patchState(store, {filters: {...store.filters(), ...filters}});
      },
      clearFilters(): void {
        patchState(store, {filters: INITIAL_FILTERS});
      },
      recentMovements(limit = 5): Movement[] {
        return store.visibleMovements().slice(0, limit);
      },
      movementsForAccount(accountId: string): Movement[] {
        return store
          .visibleMovements()
          .filter(
            (movement) =>
              movement.accountId === accountId || movement.targetAccountId === accountId,
          );
      },
      reassignCategoryId(sourceCategoryId: string, targetCategoryId: string): void {
        if (sourceCategoryId === targetCategoryId) return;
        if (!store.movements().some((movement) => movement.categoryId === sourceCategoryId)) return;
        commitMovements(
          store
            .movements()
            .map((movement) =>
              movement.categoryId === sourceCategoryId
                ? {...movement, categoryId: targetCategoryId}
                : movement,
            ),
        );
        if (store.filters().categoryId === sourceCategoryId) {
          patchState(store, {filters: {...store.filters(), categoryId: ''}});
        }
      },
      reset(): void {
        patchState(store, INITIAL_STATE);
        patchState(store, setLoaded());
      },
      resetError(): void {
        patchState(store, setLoaded());
      },
    };
  }),
  withHooks({
    onInit(store) {
      if (inject(AuthTokenStore).isAuthenticated()) store.loadMovements();
    },
  }),
  withDevtools('MovementsStore'),
);
