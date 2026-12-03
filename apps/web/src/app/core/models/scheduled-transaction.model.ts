import {RecurrenceFrequency} from '../types/recurrence-frequency.type';
import {ScheduledTransactionType} from './scheduled-transaction-type.model';

export interface ScheduledTransaction {
  id: string;
  name: string;
  /** Positive magnitude in integer cents; the direction comes from `type`. */
  estimatedAmount: number;
  type: ScheduledTransactionType;
  categoryId: string;
  sourceAccountId: string;
  destinationAccountId?: string;

  frequency: RecurrenceFrequency;
  interval?: number;
  /** Immutable recurrence anchor; the server derives the next dates from it. */
  anchorDate: string;
  /** Next date the schedule becomes due; server-owned after migration. */
  nextExecutionDate: string;
  autoApply: boolean;

  active: boolean;
  totalOccurrences?: number;
  completedOccurrences: number;
  endDate?: string;

  /** Optimistic locking version returned by the API. */
  version: number;
  createdAt: string;
  updatedAt: string;
}
