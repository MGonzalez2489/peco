import type {AccountResponse, AccountSummary, CategoryResponse} from '@peco/contracts';
import {ACCOUNT_TYPES} from '../constants/account-types.constant';
import {AuthTokenState} from '../models/auth-token-state.model';

/** Builds a complete account payload matching the API response contract. */
export const buildAccountResponse = (
  overrides: Partial<AccountResponse> = {},
): AccountResponse => ({
  publicId: 'account-1',
  name: 'Cuenta',
  type: 'CASH',
  currentBalance: 0,
  includeInTotal: true,
  targetGoal: null,
  creditLimit: null,
  color: null,
  icon: null,
  pinToHome: false,
  isRoot: false,
  note: null,
  version: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

/** Builds a complete category payload matching the API response contract. */
export const buildCategoryResponse = (
  overrides: Partial<CategoryResponse> = {},
): CategoryResponse => ({
  publicId: 'category-1',
  name: 'custom-category',
  displayName: 'Categoría',
  icon: 'tag',
  color: '#6366F1',
  applyType: 'EXPENSE',
  isRoot: false,
  isSystem: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

/** Builds the server-owned account summary used by the accounts list envelope. */
export const buildAccountSummary = (overrides: Partial<AccountSummary> = {}): AccountSummary => ({
  totalBalance: 0,
  availableBalance: 0,
  liabilitiesBalance: 0,
  typeSummaries: ACCOUNT_TYPES.map((definition) => ({
    type: definition.key,
    count: 0,
    total: 0,
  })),
  ...overrides,
});

/** Wraps list data in the same envelope produced by the API success interceptor. */
export const buildListEnvelope = <T, M extends object = object>(
  data: T[],
  meta: M = {} as M,
): {data: T[]; meta: M & {correlationId: string}; error: null} => ({
  data,
  meta: {correlationId: 'test-correlation-id', ...meta},
  error: null,
});

/** Wraps a single resource in the same envelope produced by the API interceptor. */
export const buildSingleEnvelope = <T>(data: T): {data: T; error: null} => ({data, error: null});

/** Sets a valid in-memory token pair for store hydration tests. */
export const authenticateTestSession = (tokens: {setTokens(state: AuthTokenState): void}): void => {
  tokens.setTokens({
    accessToken: 'access-token',
    refreshToken: 'refresh-token',
    expiresIn: 900,
    refreshExpiresIn: 1800,
  });
};
