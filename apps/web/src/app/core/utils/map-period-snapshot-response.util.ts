import type {
  AccountPeriodBalanceResponse,
  PeriodSnapshotResponse,
  PeriodSummaryResponse,
} from '@peco/contracts';
import {AccountPeriodBalance} from '../models/account-period-balance.model';
import {PeriodSnapshot} from '../models/period-snapshot.model';

const mapAccountBalance = (response: AccountPeriodBalanceResponse): AccountPeriodBalance => ({
  accountId: response.accountPublicId,
  initialBalance: response.initialBalance,
  finalBalance: response.finalBalance,
  totalTransactions: response.totalTransactions,
  totalInflows: response.totalInflows,
  totalOutflows: response.totalOutflows,
  totalTransfers: response.totalTransfers,
});

const hasAccountBalances = (
  response: PeriodSummaryResponse | PeriodSnapshotResponse,
): response is PeriodSnapshotResponse => 'accountBalances' in response;

/** Maps a frozen period summary or full snapshot into the UI wrapper model. */
export const mapPeriodSnapshotResponse = (
  response: PeriodSummaryResponse | PeriodSnapshotResponse,
): PeriodSnapshot => ({
  id: `snap-${response.period}`,
  period: response.period,
  startDate: response.startDate,
  endDate: response.endDate,
  globalInitialBalance: response.globalInitialBalance,
  globalFinalBalance: response.globalFinalBalance,
  totalInflows: response.totalInflows,
  totalOutflows: response.totalOutflows,
  totalTransfers: response.totalTransfers,
  totalTransactionsCount: response.totalTransactionsCount,
  accountBalances: hasAccountBalances(response)
    ? response.accountBalances.map(mapAccountBalance)
    : [],
  createdAt: response.closedAt,
  updatedAt: response.closedAt,
});
