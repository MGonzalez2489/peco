import {computed, inject} from '@angular/core';
import {
  withCallState,
  setError,
  setLoaded,
  setLoading,
  withDevtools,
} from '@angular-architects/ngrx-toolkit';
import {patchState, signalStore, withComputed, withMethods, withState} from '@ngrx/signals';
import {CreateMovementDTO} from '../dtos/create-movement.dto';
import {EditMovementDTO} from '../dtos/edit-movement.dto';
import {Movement} from '../models/movement.model';
import {MovementFilters} from '../models/movement-filters.model';
import {MovementsStorageService} from '../services/movements-storage.service';
import {AccountType} from '../types/account-type.type';
import {BalanceOperation} from '../types/balance-operation.type';
import {buildReversalMovement} from '../utils/build-reversal-movement.util';
import {calculateMovementTotals} from '../utils/calculate-movement-totals.util';
import {formatCentsToCurrency} from '../utils/format-cents-to-currency.util';
import {groupMovementsByDate} from '../utils/group-movements-by-date.util';
import {isReversalMovement} from '../utils/is-reversal-movement.util';
import {matchesNoteQuery} from '../utils/matches-note-query.util';
import {movementBalanceImpact} from '../utils/movement-balance-impact.util';
import {movementEditBlockMessage} from '../utils/movement-edit-block-message.util';
import {AccountsStore} from './accounts.store';
import {CatalogStore} from './catalog.store';
import {UserPreferencesStore} from './user-preferences.store';
import {MovementTypeEnum} from '@peco/enums';

interface MovementsState {
  movements: Movement[];
  filters: MovementFilters;
}

const INITIAL_FILTERS: MovementFilters = {
  type: 'ALL',
  accountId: '',
  categoryId: '',
  accountType: 'ALL',
  note: '',
};

const initialState = (): MovementsState => ({
  movements: inject(MovementsStorageService).getMovements(),
  filters: INITIAL_FILTERS,
});

const byNewestFirst = (a: Movement, b: Movement): number => b.date.localeCompare(a.date);

export const MovementsStore = signalStore(
  {providedIn: 'root'},
  withState(initialState),
  withCallState(),
  withComputed(({movements, filters}) => {
    const userPreferencesStore = inject(UserPreferencesStore);
    const accountsStore = inject(AccountsStore);

    /**
     * Reversal visibility is a device-wide preference: when it is enabled both
     * the reverted movement and its contra-movement are hidden from every list.
     */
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
      filteredTotals: computed(() => calculateMovementTotals(filtered())),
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
    const storage = inject(MovementsStorageService);
    const accountsStore = inject(AccountsStore);
    const catalogStore = inject(CatalogStore);

    const commit = (movements: Movement[]): void => {
      patchState(store, {movements});
      storage.saveMovements(movements);
    };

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

    /**
     * Applies the net balance difference between the original movement and the
     * edited one, so swapping accounts or amounts never duplicates money.
     */
    const applyBalanceDeltas = (deltas: Map<string, number>): void => {
      for (const [accountId, delta] of deltas) {
        if (delta === 0) continue;

        const operation: BalanceOperation = delta > 0 ? 'ADD' : 'SUBTRACT';
        accountsStore.updateBalance(accountId, Math.abs(delta), operation);
      }
    };

    const registerMovement = (dto: CreateMovementDTO): Movement | null => {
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

        commit([movement, ...store.movements()]);
        applyBalanceImpact(movement);
        patchState(store, setLoaded());

        return movement;
      } catch (error) {
        patchState(store, setError(error));
        return null;
      }
    };

    const registerCanceledMovement = (
      dto: CreateMovementDTO & {scheduledTransactionId?: string},
    ): Movement | null => {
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

        commit([movement, ...store.movements()]);
        patchState(store, setLoaded());

        return movement;
      } catch (error) {
        patchState(store, setError(error));
        return null;
      }
    };

    return {
      loadMovements(): void {
        patchState(store, setLoading());
        try {
          commit(storage.getMovements());
          patchState(store, setLoaded());
        } catch (error) {
          patchState(store, setError(error));
        }
      },
      registerMovement,
      registerCanceledMovement,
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

          // Revert the original impact, then apply the edited one.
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

          commit(
            store.movements().map((movement) => (movement.id === original.id ? updated : movement)),
          );
          applyBalanceDeltas(deltas);
          patchState(store, setLoaded());

          return true;
        } catch (error) {
          patchState(store, setError(error));
          return false;
        }
      },
      revertMovement(id: string): boolean {
        const original = store.movements().find((movement) => movement.id === id);
        if (!original || original.isReversal || original.isCanceled) return false;

        try {
          const reversal = buildReversalMovement(original);
          const next = store
            .movements()
            .map((movement) =>
              movement.id === original.id ? {...movement, isReversal: true} : movement,
            );

          commit([reversal, ...next]);
          applyBalanceImpact(reversal);
          patchState(store, setLoaded());

          return true;
        } catch (error) {
          patchState(store, setError(error));
          return false;
        }
      },
      deleteAccount(id: string, targetAccountId?: string): void {
        const account = accountsStore.accounts().find((item) => item.id === id);
        if (!account) return;

        if (account.currentBalance !== 0 && targetAccountId && targetAccountId !== id) {
          registerMovement({
            accountId: id,
            categoryId: catalogStore.defaultCategoryIdFor(MovementTypeEnum.TRANSFER.toString()),
            type: MovementTypeEnum.TRANSFER.toString(),
            amount: account.currentBalance,
            targetAccountId,
            note: `Eliminación de cuenta ${account.name} traspaso ${formatCentsToCurrency(account.currentBalance)}`,
          });
        }

        accountsStore.deleteAccount(id);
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

        commit(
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
        patchState(store, {movements: [], filters: INITIAL_FILTERS});
        patchState(store, setLoaded());
      },
      resetError(): void {
        patchState(store, setLoaded());
      },
    };
  }),
  withDevtools('MovementsStore'),
);
