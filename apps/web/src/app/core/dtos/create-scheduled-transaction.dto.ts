import {ScheduledTransactionType} from '../models/scheduled-transaction-type.model';
import {RecurrenceFrequency} from '../types/recurrence-frequency.type';

/**
 * Client draft for a schedule. `estimatedAmount` is expressed in integer cents
 * and `anchorDate` seeds the recurrence grid; `nextExecutionDate` is accepted
 * as a backward-compatible alias for the anchor.
 */
export interface CreateScheduledTransactionDto {
  name: string;
  estimatedAmount: number;
  type: ScheduledTransactionType;
  categoryId: string;
  sourceAccountId: string;
  destinationAccountId?: string;
  frequency: RecurrenceFrequency;
  interval?: number;
  anchorDate?: string;
  nextExecutionDate: string;
  autoApply: boolean;
  active?: boolean;
  totalOccurrences?: number;
  endDate?: string;
}
