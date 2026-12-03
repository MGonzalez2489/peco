import type {PeriodSnapshotResponse, PeriodSummaryResponse} from '@peco/contracts';
import {mapPeriodSnapshotResponse} from './map-period-snapshot-response.util';

const summary: PeriodSummaryResponse = {
  period: '2026-10',
  startDate: '2026-10-01T00:00:00.000Z',
  endDate: '2026-10-31T23:59:59.999Z',
  globalInitialBalance: 100000,
  globalFinalBalance: 125000,
  totalInflows: 50000,
  totalOutflows: 25000,
  totalTransfers: 0,
  totalTransactionsCount: 3,
  closedAt: '2026-11-01T00:00:00.000Z',
};

describe('mapPeriodSnapshotResponse', () => {
  it('maps a period summary using an empty account breakdown', () => {
    expect(mapPeriodSnapshotResponse(summary)).toEqual({
      id: 'snap-2026-10',
      period: '2026-10',
      startDate: '2026-10-01T00:00:00.000Z',
      endDate: '2026-10-31T23:59:59.999Z',
      globalInitialBalance: 100000,
      globalFinalBalance: 125000,
      totalInflows: 50000,
      totalOutflows: 25000,
      totalTransfers: 0,
      totalTransactionsCount: 3,
      accountBalances: [],
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    });
  });

  it('maps the frozen account rows of a full snapshot', () => {
    const response: PeriodSnapshotResponse = {
      ...summary,
      accountBalances: [
        {
          accountPublicId: 'acc-1',
          accountName: 'Ahorro',
          accountType: 'SAVINGS',
          color: '#22c55e',
          icon: 'piggy-bank',
          initialBalance: 100000,
          finalBalance: 115000,
          totalTransactions: 2,
          totalInflows: 50000,
          totalOutflows: 25000,
          totalTransfers: -10000,
        },
      ],
    };

    expect(mapPeriodSnapshotResponse(response).accountBalances).toEqual([
      {
        accountId: 'acc-1',
        initialBalance: 100000,
        finalBalance: 115000,
        totalTransactions: 2,
        totalInflows: 50000,
        totalOutflows: 25000,
        totalTransfers: -10000,
      },
    ]);
  });
});
