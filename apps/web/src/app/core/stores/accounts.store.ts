import {computed, inject} from '@angular/core';
import {
  setError,
  setLoaded,
  setLoading,
  withCallState,
  withDevtools,
} from '@angular-architects/ngrx-toolkit';
import {patchState, signalStore, withComputed, withMethods, withState} from '@ngrx/signals';
import {buildAccountSummary} from '@peco/utils';
import {CreateAccountDto} from '../dtos/create-account.dto';
import {Account} from '../models/account.model';
import {AccountsStorageService} from '../services/accounts-storage.service';
import {BalanceOperation} from '../types/balance-operation.type';
import {buildAccountTypeDistribution} from '../utils/build-account-type-distribution.util';
import {isNegativeBalanceAllowed} from '../utils/is-negative-balance-allowed.util';

/**
 * Defensive guard: only credit accounts may persist a negative balance. Any
 * other account type is clamped to zero so the invariant holds even when a
 * caller bypasses the form validation.
 */
const clampBalance = (type: Account['type'], balance: number): number =>
  isNegativeBalanceAllowed(type) ? balance : Math.max(0, balance);

interface AccountsState {
  accounts: Account[];
  selectedAccountId: string | null;
}

const initialState = (): AccountsState => ({
  accounts: inject(AccountsStorageService).getAccounts(),
  selectedAccountId: null,
});

export const AccountsStore = signalStore(
  {providedIn: 'root'},
  withState(initialState),
  withCallState(),
  withComputed(({accounts, selectedAccountId}) => {
    const summary = computed(() => buildAccountSummary(accounts()));

    return {
      rootAccount: computed(() => accounts().find((account) => account.isRoot === true)),
      pinnedAccounts: computed(() => accounts().filter((account) => account.pinToHome === true)),
      // Net worth: every balance with its sign, so credit debt subtracts.
      totalBalance: computed(() => summary().totalBalance),
      // Liquid money: liabilities are reported separately and never reduce it.
      availableBalance: computed(() => summary().availableBalance),
      liabilitiesBalance: computed(() => summary().liabilitiesBalance),
      // Distribution by account type: always the four canonical types.
      accountTypeSummaries: computed(() => buildAccountTypeDistribution(accounts())),
      selectedAccount: computed(() =>
        accounts().find((account) => account.id === selectedAccountId()),
      ),
    };
  }),
  withMethods((store) => {
    const storage = inject(AccountsStorageService);

    const commit = (accounts: Account[]): void => {
      patchState(store, {accounts});
      storage.saveAccounts(accounts);
    };

    return {
      loadAccounts(): void {
        patchState(store, setLoading());
        try {
          commit(storage.getAccounts());
          patchState(store, setLoaded());
        } catch (error) {
          patchState(store, setError(error));
        }
      },
      createAccount(dto: CreateAccountDto): Account | null {
        try {
          const accounts = store.accounts();
          const account: Account = {
            id: crypto.randomUUID(),
            name: dto.name.trim(),
            currentBalance: clampBalance(dto.type, dto.initialBalance),
            type: dto.type,
            includeInTotal: dto.includeInTotal ?? true,
            createdAt: dto.createdAt ?? new Date().toISOString(),
            targetGoal: dto.targetGoal,
            creditLimit: dto.creditLimit,
            pinToHome: dto.pinToHome ?? false,
            note: dto.note,
            isRoot: accounts.length === 0 ? true : undefined,
          };

          commit([...accounts, account]);
          patchState(store, setLoaded());

          return account;
        } catch (error) {
          patchState(store, setError(error));
          return null;
        }
      },
      updateAccount(id: string, changes: Partial<Account>): void {
        commit(
          store.accounts().map((account) => {
            if (account.id !== id) return account;

            const merged = {...account, ...changes, id: account.id};

            return {
              ...merged,
              currentBalance: clampBalance(merged.type, merged.currentBalance),
            };
          }),
        );
      },
      deleteAccount(id: string): boolean {
        const account = store.accounts().find((item) => item.id === id);
        if (!account || account.isRoot === true) return false;

        commit(store.accounts().filter((item) => item.id !== id));

        if (store.selectedAccountId() === id) {
          patchState(store, {selectedAccountId: null});
        }

        return true;
      },
      togglePin(id: string): void {
        commit(
          store
            .accounts()
            .map((account) =>
              account.id === id ? {...account, pinToHome: !account.pinToHome} : account,
            ),
        );
      },
      updateBalance(id: string, amount: number, operation: BalanceOperation): void {
        const sign = operation === 'ADD' ? 1 : -1;
        commit(
          store
            .accounts()
            .map((account) =>
              account.id === id
                ? {...account, currentBalance: account.currentBalance + sign * amount}
                : account,
            ),
        );
      },
      selectAccount(id: string | null): void {
        patchState(store, {selectedAccountId: id});
      },
      reset(): void {
        patchState(store, {accounts: [], selectedAccountId: null});
        patchState(store, setLoaded());
      },
      resetError(): void {
        patchState(store, setLoaded());
      },
    };
  }),
  withDevtools('AccountsStore'),
);
