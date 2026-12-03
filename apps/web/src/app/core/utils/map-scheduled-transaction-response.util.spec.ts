import type {ScheduledTransactionResponse} from '@peco/contracts';
import {mapScheduledTransactionResponse} from './map-scheduled-transaction-response.util';

const response: ScheduledTransactionResponse = {
  publicId: 'sched-1',
  name: 'Alquiler',
  estimatedAmount: 150000,
  type: 'EXPENSE',
  category: {
    publicId: 'cat-1',
    displayName: 'Hogar',
    color: '#f97316',
    icon: 'house',
  },
  sourceAccount: {
    publicId: 'acc-1',
    name: 'Efectivo',
    type: 'CASH',
    color: null,
    icon: null,
  },
  destinationAccount: null,
  frequency: 'MONTHLY',
  interval: 2,
  anchorDate: '2026-01-10',
  nextContemplatedDate: '2026-03-10',
  nextExecutionDate: '2026-03-10',
  autoApply: true,
  active: true,
  totalOccurrences: 12,
  completedOccurrences: 2,
  endDate: '2026-12-10',
  version: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-02-01T00:00:00.000Z',
};

describe('mapScheduledTransactionResponse', () => {
  it('maps public ids, integer cents and server-owned recurrence fields', () => {
    expect(mapScheduledTransactionResponse(response)).toEqual({
      id: 'sched-1',
      name: 'Alquiler',
      estimatedAmount: 150000,
      type: {
        key: 'EXPENSE',
        name: 'Egreso',
        icon: 'chevron-down',
        color: 'rose',
      },
      categoryId: 'cat-1',
      sourceAccountId: 'acc-1',
      destinationAccountId: undefined,
      frequency: 'MONTHLY',
      interval: 2,
      anchorDate: '2026-01-10',
      nextExecutionDate: '2026-03-10',
      autoApply: true,
      active: true,
      totalOccurrences: 12,
      completedOccurrences: 2,
      endDate: '2026-12-10',
      version: 3,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    });
  });

  it('maps nullable stop conditions and optional destination accounts', () => {
    const mapped = mapScheduledTransactionResponse({
      ...response,
      destinationAccount: {
        publicId: 'acc-2',
        name: 'Ahorro',
        type: 'SAVINGS',
        color: null,
        icon: null,
      },
      totalOccurrences: null,
      endDate: null,
    });

    expect(mapped.destinationAccountId).toBe('acc-2');
    expect(mapped.totalOccurrences).toBeUndefined();
    expect(mapped.endDate).toBeUndefined();
  });
});
