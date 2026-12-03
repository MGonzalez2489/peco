import {computed, signal, type Provider} from '@angular/core';
import type {UpdateAccountRequest} from '@peco/contracts';
import {buildAccountSummary} from '@peco/utils';
import {of} from 'rxjs';
import {CreateAccountDto} from '../dtos/create-account.dto';
import {Account} from '../models/account.model';
import {Category} from '../models/category.model';
import {AccountsStore} from '../stores/accounts.store';
import {CatalogStore} from '../stores/catalog.store';
import {buildAccountTypeDistributionFromSummary} from '../utils/build-account-type-distribution-from-summary.util';
import {BalanceOperation} from '../types/balance-operation.type';
import {CategoryDraft} from '../types/category-draft.type';
import {MovementType} from '../types/movement-type.type';

/** Test-only account fixture with the API shape used by the domain stores. */
export const buildFakeAccount = (overrides: Partial<Account> = {}): Account => ({
  id: crypto.randomUUID(),
  name: 'Cuenta',
  currentBalance: 0,
  type: 'CASH',
  includeInTotal: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  pinToHome: false,
  isRoot: false,
  version: 0,
  ...overrides,
});

/** Test-only category fixture with the API shape used by the domain stores. */
export const buildFakeCategory = (overrides: Partial<Category> = {}): Category => ({
  id: crypto.randomUUID(),
  name: 'custom-category',
  displayName: 'Categoría',
  icon: 'tag',
  color: '#6366F1',
  applyType: 'EXPENSE',
  isRoot: false,
  isSystem: false,
  ...overrides,
});

export const DEFAULT_FAKE_ACCOUNTS: readonly Account[] = [
  buildFakeAccount({
    id: 'c-cash',
    name: 'Efectivo',
    type: 'CASH',
    isRoot: true,
    pinToHome: true,
    // Mirrors the former local seed account, which was created "today" and
    // therefore never forced historical snapshots on its own.
    createdAt: new Date().toISOString(),
  }),
];

export const DEFAULT_FAKE_CATEGORIES: readonly Category[] = [
  buildFakeCategory({
    id: 'root',
    name: 'unknown',
    displayName: 'Otros',
    icon: 'folder-open',
    color: '#6B7280',
    applyType: 'BOTH',
    isRoot: true,
  }),
  buildFakeCategory({
    id: 'transfer',
    name: 'transfer',
    displayName: 'Transferencia',
    icon: 'arrow-left-right',
    color: '#0EA5E9',
    applyType: 'TRANSFER',
    isSystem: true,
  }),
  buildFakeCategory({
    id: 'payroll',
    name: 'payroll',
    displayName: 'Nómina',
    icon: 'banknote',
    color: '#10B981',
    applyType: 'INCOME',
  }),
  buildFakeCategory({
    id: 'salary',
    name: 'salary',
    displayName: 'Salario',
    icon: 'banknote',
    color: '#22C55E',
    applyType: 'INCOME',
  }),
  buildFakeCategory({
    id: 'services',
    name: 'services',
    displayName: 'Servicios',
    icon: 'zap',
    color: '#F59E0B',
    applyType: 'EXPENSE',
  }),
];

/** In-memory stand-in that keeps the public API of `AccountsStore` for domain specs. */
export const createFakeAccountsStore = (initial: readonly Account[] = DEFAULT_FAKE_ACCOUNTS) => {
  const accounts = signal<Account[]>(initial.map((account) => ({...account})));
  const selectedAccountId = signal<string | null>(null);
  const loading = signal(false);
  const loaded = signal(true);
  const error = signal<unknown>(null);

  const summary = computed(() => buildAccountSummary(accounts()));
  const rootAccount = computed(() => accounts().find((account) => account.isRoot === true));
  const pinnedAccounts = computed(() => accounts().filter((account) => account.pinToHome === true));
  const selectedAccount = computed(() =>
    accounts().find((account) => account.id === selectedAccountId()),
  );

  const setAccounts = (next: readonly Account[]): void => {
    accounts.set(next.map((account) => ({...account})));
  };

  const updateBalance = (id: string, amount: number, operation: BalanceOperation): void => {
    const sign = operation === 'ADD' ? 1 : -1;
    accounts.update((items) =>
      items.map((account) =>
        account.id === id
          ? {...account, currentBalance: account.currentBalance + sign * amount}
          : account,
      ),
    );
  };

  const applyBalanceUpdates = (
    updates: {accountPublicId: string; currentBalance: number; version: number}[],
  ): void => {
    if (updates.length === 0) return;
    const byId = new Map(updates.map((update) => [update.accountPublicId, update]));
    accounts.update((items) =>
      items.map((account) => {
        const update = byId.get(account.id);
        return update
          ? {...account, currentBalance: update.currentBalance, version: update.version}
          : account;
      }),
    );
  };

  const createAccount = (dto: CreateAccountDto): Account => {
    const created = buildFakeAccount({
      id: crypto.randomUUID(),
      name: dto.name.trim(),
      currentBalance: dto.initialBalance,
      type: dto.type,
      includeInTotal: dto.includeInTotal ?? true,
      targetGoal: dto.targetGoal ?? undefined,
      creditLimit: dto.creditLimit ?? undefined,
      pinToHome: dto.pinToHome ?? false,
      note: dto.note,
      createdAt: dto.createdAt ?? new Date().toISOString(),
      isRoot: accounts().length === 0,
    });

    accounts.update((items) => [...items, created]);
    return created;
  };

  const updateAccount = (id: string, changes: UpdateAccountRequest): Account | null => {
    let updated: Account | null = null;
    accounts.update((items) =>
      items.map((account) => {
        if (account.id !== id) return account;

        const next: Account = {
          ...account,
          ...(changes.name !== undefined ? {name: changes.name.trim()} : {}),
          ...(changes.type !== undefined ? {type: changes.type} : {}),
          ...(changes.includeInTotal !== undefined ? {includeInTotal: changes.includeInTotal} : {}),
          ...(changes.targetGoal !== undefined
            ? {targetGoal: changes.targetGoal ?? undefined}
            : {}),
          ...(changes.creditLimit !== undefined
            ? {creditLimit: changes.creditLimit ?? undefined}
            : {}),
          ...(changes.color !== undefined ? {color: changes.color ?? undefined} : {}),
          ...(changes.icon !== undefined ? {icon: changes.icon ?? undefined} : {}),
          ...(changes.pinToHome !== undefined ? {pinToHome: changes.pinToHome} : {}),
          ...(Object.prototype.hasOwnProperty.call(changes, 'note')
            ? {note: changes.note ?? undefined}
            : {}),
          version: changes.version ?? account.version,
        };
        updated = next;
        return next;
      }),
    );
    return updated;
  };

  const deleteAccount = (id: string): boolean => {
    const target = accounts().find((account) => account.id === id);
    if (!target || target.isRoot === true) return false;

    accounts.update((items) => items.filter((account) => account.id !== id));
    if (selectedAccountId() === id) selectedAccountId.set(null);
    return true;
  };

  const togglePin = (id: string): Account | null => {
    let updated: Account | null = null;
    accounts.update((items) =>
      items.map((account) => {
        if (account.id !== id) return account;
        const next = {
          ...account,
          pinToHome: !account.pinToHome,
          version: account.version + 1,
        };
        updated = next;
        return next;
      }),
    );
    return updated;
  };

  return {
    accounts,
    selectedAccountId,
    loading,
    loaded,
    error,
    rootAccount,
    pinnedAccounts,
    selectedAccount,
    totalBalance: computed(() => summary().totalBalance),
    availableBalance: computed(() => summary().availableBalance),
    liabilitiesBalance: computed(() => summary().liabilitiesBalance),
    accountTypeSummaries: computed(() => buildAccountTypeDistributionFromSummary(summary())),
    loadAccounts(): void {
      loaded.set(true);
    },
    createAccount,
    updateAccount,
    deleteAccount,
    togglePin,
    updateBalance,
    applyBalanceUpdates,
    selectAccount(id: string | null): void {
      selectedAccountId.set(id);
    },
    setAccounts,
    reset(next: readonly Account[] = DEFAULT_FAKE_ACCOUNTS): void {
      setAccounts(next);
      selectedAccountId.set(null);
      loaded.set(true);
      error.set(null);
    },
    resetError(): void {
      error.set(null);
    },
  };
};

/** In-memory stand-in that keeps the public API of `CatalogStore` for domain specs. */
export const createFakeCatalogStore = (initial: readonly Category[] = DEFAULT_FAKE_CATEGORIES) => {
  const categories = signal<Category[]>(initial.map((category) => ({...category})));
  const loading = signal(false);
  const loaded = signal(true);
  const error = signal<unknown>(null);

  const rootCategory = computed(
    () => categories().find((category) => category.isRoot === true) ?? null,
  );
  const incomeCategories = computed(() =>
    categories().filter(
      (category) =>
        category.isSystem !== true &&
        (category.applyType === 'INCOME' || category.applyType === 'BOTH'),
    ),
  );
  const expenseCategories = computed(() =>
    categories().filter(
      (category) =>
        category.isSystem !== true &&
        (category.applyType === 'EXPENSE' || category.applyType === 'BOTH'),
    ),
  );
  const transferCategory = computed(() =>
    categories().find(
      (category) => category.isSystem === true && category.applyType === 'TRANSFER',
    ),
  );
  const filterableCategories = computed(() =>
    categories().filter((category) => category.isSystem !== true),
  );

  const categoriesForType = (type: MovementType): Category[] => {
    switch (type) {
      case 'INCOME':
        return incomeCategories();
      case 'EXPENSE':
        return expenseCategories();
      case 'TRANSFER': {
        const transfer = transferCategory();
        return transfer ? [transfer] : [];
      }
    }
  };

  const setCategories = (next: readonly Category[]): void => {
    categories.set(next.map((category) => ({...category})));
  };

  return {
    categories,
    loading,
    loaded,
    error,
    rootCategory,
    incomeCategories,
    expenseCategories,
    transferCategory,
    filterableCategories,
    loadCatalogs(): void {
      loaded.set(true);
    },
    categoriesForType,
    defaultCategoryIdFor(type: MovementType): string {
      const candidates = categoriesForType(type);
      return candidates.find((category) => category.isRoot !== true)?.id ?? candidates[0]?.id ?? '';
    },
    categoryById(id: string): Category | null {
      return categories().find((category) => category.id === id) ?? null;
    },
    addCategory(draft: CategoryDraft) {
      const created = buildFakeCategory({
        ...draft,
        name: draft.displayName.trim().toLowerCase().replace(/\s+/g, '-'),
      });
      categories.update((items) => [...items, created]);
      loaded.set(true);
      return of(created);
    },
    updateCategory(id: string, updates: Partial<CategoryDraft>) {
      const target = categories().find((category) => category.id === id);
      if (!target || target.isRoot === true || target.isSystem === true) return of(null);

      let updated: Category | null = null;
      categories.update((items) =>
        items.map((category) => {
          if (category.id !== id) return category;
          const next = {...category, ...updates};
          updated = next;
          return next;
        }),
      );
      return of(updated);
    },
    setCategories,
    reset(next: readonly Category[] = DEFAULT_FAKE_CATEGORIES): void {
      setCategories(next);
      loaded.set(true);
      error.set(null);
    },
    resetError(): void {
      error.set(null);
    },
  };
};

/** Provides the fake accounts store while keeping the production DI token. */
export const provideFakeAccountsStore = (initial?: readonly Account[]): Provider => ({
  provide: AccountsStore,
  useValue: createFakeAccountsStore(initial),
});

/** Provides the fake catalog store while keeping the production DI token. */
export const provideFakeCatalogStore = (initial?: readonly Category[]): Provider => ({
  provide: CatalogStore,
  useValue: createFakeCatalogStore(initial),
});
