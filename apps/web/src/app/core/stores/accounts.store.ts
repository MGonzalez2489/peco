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
  AccountSummary,
  CreateAccountRequest,
  UpdateAccountPinRequest,
  UpdateAccountRequest,
} from '@peco/contracts';
import {Observable, catchError, map, of, switchMap, tap} from 'rxjs';
import {AccountsApiService} from '../api/accounts-api.service';
import {CreateAccountDto} from '../dtos/create-account.dto';
import {Account} from '../models/account.model';
import {BalanceOperation} from '../types/balance-operation.type';
import {buildAccountTypeDistributionFromSummary} from '../utils/build-account-type-distribution-from-summary.util';
import {isNegativeBalanceAllowed} from '../utils/is-negative-balance-allowed.util';
import {mapAccountResponse} from '../utils/map-account-response.util';
import {AuthTokenStore} from './auth-token.store';

/**
 * Defensive guard: only credit accounts may persist a negative balance. The API
 * enforces the same rule; this keeps callers from sending invalid values.
 */
const clampBalance = (type: Account['type'], balance: number): number =>
  isNegativeBalanceAllowed(type) ? balance : Math.max(0, balance);

interface AccountsState {
  accounts: Account[];
  selectedAccountId: string | null;
  summary: AccountSummary | null;
}

const INITIAL_STATE: AccountsState = {
  accounts: [],
  selectedAccountId: null,
  summary: null,
};

export const AccountsStore = signalStore(
  {providedIn: 'root'},
  withState(INITIAL_STATE),
  withCallState(),
  withComputed(({accounts, selectedAccountId, summary}) => ({
    rootAccount: computed(() => accounts().find((account) => account.isRoot === true)),
    pinnedAccounts: computed(() => accounts().filter((account) => account.pinToHome === true)),
    // The server summary is authoritative and excludes liabilities from the
    // available balance.
    totalBalance: computed(() => summary()?.totalBalance ?? 0),
    availableBalance: computed(() => summary()?.availableBalance ?? 0),
    liabilitiesBalance: computed(() => summary()?.liabilitiesBalance ?? 0),
    accountTypeSummaries: computed(() => buildAccountTypeDistributionFromSummary(summary())),
    selectedAccount: computed(() =>
      accounts().find((account) => account.id === selectedAccountId()),
    ),
  })),
  withMethods((store) => {
    const api = inject(AccountsApiService);
    const tokens = inject(AuthTokenStore);

    const commit = (accounts: Account[], summary: AccountSummary | null): void => {
      patchState(store, {accounts, summary});
    };

    const upsert = (account: Account): void => {
      const exists = store.accounts().some((item) => item.id === account.id);
      patchState(store, {
        accounts: exists
          ? store.accounts().map((item) => (item.id === account.id ? account : item))
          : [...store.accounts(), account],
      });
    };

    const refresh = (): Observable<Account[]> => {
      if (!tokens.isAuthenticated()) return of(store.accounts());

      return api.list().pipe(
        tap((result) => {
          commit(result.data.map(mapAccountResponse), result.meta.summary ?? null);
          patchState(store, setLoaded());
        }),
        map(() => store.accounts()),
        catchError((error: unknown) => {
          patchState(store, setError(error));
          return of(store.accounts());
        }),
      );
    };

    const fail = (error: unknown): Observable<null> => {
      patchState(store, setError(error));
      return of(null);
    };

    return {
      loadAccounts(): void {
        if (!tokens.isAuthenticated()) {
          commit([], null);
          patchState(store, setLoaded());
          return;
        }

        patchState(store, setLoading());
        api.list().subscribe({
          next: (result) => {
            commit(result.data.map(mapAccountResponse), result.meta.summary ?? null);
            patchState(store, setLoaded());
          },
          error: (error: unknown) => patchState(store, setError(error)),
        });
      },
      createAccount(dto: CreateAccountDto): Observable<Account | null> {
        const body: CreateAccountRequest = {
          name: dto.name.trim(),
          type: dto.type,
          initialBalance: clampBalance(dto.type, dto.initialBalance),
          includeInTotal: dto.includeInTotal ?? true,
          targetGoal: dto.targetGoal ?? null,
          creditLimit: dto.creditLimit ?? null,
          color: null,
          icon: null,
          pinToHome: dto.pinToHome ?? false,
          note: dto.note ?? null,
        };

        patchState(store, setLoading());
        return api.create(body).pipe(
          switchMap((response) => refresh().pipe(map(() => mapAccountResponse(response)))),
          catchError(fail),
        );
      },
      updateAccount(id: string, changes: UpdateAccountRequest): Observable<Account | null> {
        const target = store.accounts().find((account) => account.id === id);
        if (!target) return of(null);

        const body: UpdateAccountRequest = {
          ...changes,
          version: changes.version ?? target.version,
        };

        patchState(store, setLoading());
        return api.update(id, body).pipe(
          switchMap((response) => refresh().pipe(map(() => mapAccountResponse(response)))),
          catchError(fail),
        );
      },
      deleteAccount(id: string, transferToPublicId?: string): Observable<boolean> {
        const target = store.accounts().find((account) => account.id === id);
        if (!target || target.isRoot === true) return of(false);

        patchState(store, setLoading());
        return api.delete(id, transferToPublicId).pipe(
          switchMap((result) => {
            const balances = new Map(
              result.balances.map((balance) => [balance.accountPublicId, balance]),
            );
            const accounts = store
              .accounts()
              .filter((account) => account.id !== result.deletedAccountPublicId)
              .map((account) => {
                const balance = balances.get(account.id);
                return balance
                  ? {...account, currentBalance: balance.currentBalance, version: balance.version}
                  : account;
              });

            patchState(store, {
              accounts,
              selectedAccountId:
                store.selectedAccountId() === id ? null : store.selectedAccountId(),
            });

            return refresh().pipe(map(() => true));
          }),
          catchError((error: unknown) => {
            patchState(store, setError(error));
            return of(false);
          }),
        );
      },
      togglePin(id: string): Observable<Account | null> {
        const target = store.accounts().find((account) => account.id === id);
        if (!target) return of(null);

        // The API requires the intended state, not an inversion performed by
        // the API service.
        const body: UpdateAccountPinRequest = {
          pinToHome: !target.pinToHome,
          version: target.version,
        };

        patchState(store, setLoading());
        return api.setPin(id, body).pipe(
          switchMap((response) => refresh().pipe(map(() => mapAccountResponse(response)))),
          catchError(fail),
        );
      },
      /**
       * Transitional helper used by local-only stores that are not yet migrated.
       * Server-authoritative balance changes should use `applyBalanceUpdates`.
       */
      updateBalance(id: string, amount: number, operation: BalanceOperation): void {
        const sign = operation === 'ADD' ? 1 : -1;
        patchState(store, {
          accounts: store
            .accounts()
            .map((account) =>
              account.id === id
                ? {...account, currentBalance: account.currentBalance + sign * amount}
                : account,
            ),
        });
      },
      /** Commits account balances and versions returned by the ledger API. */
      applyBalanceUpdates(
        updates: {accountPublicId: string; currentBalance: number; version: number}[],
      ): void {
        if (updates.length === 0) return;
        const byId = new Map(updates.map((update) => [update.accountPublicId, update]));
        patchState(store, {
          accounts: store.accounts().map((account) => {
            const update = byId.get(account.id);
            return update
              ? {
                  ...account,
                  currentBalance: update.currentBalance,
                  version: update.version,
                }
              : account;
          }),
        });
      },
      selectAccount(id: string | null): void {
        patchState(store, {selectedAccountId: id});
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
      if (inject(AuthTokenStore).isAuthenticated()) store.loadAccounts();
    },
  }),
  withDevtools('AccountsStore'),
);
