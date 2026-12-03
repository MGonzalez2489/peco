import type {ScheduledTransactionResponse} from '@peco/contracts';
import {SCHEDULED_TRANSACTION_TYPE_MAP} from '../constants/scheduled-transaction-type-map.constant';
import {ScheduledTransaction} from '../models/scheduled-transaction.model';

/** Maps a server schedule into the UI model, keeping public ids and integer cents untouched. */
export const mapScheduledTransactionResponse = (
  response: ScheduledTransactionResponse,
): ScheduledTransaction => ({
  id: response.publicId,
  name: response.name,
  estimatedAmount: response.estimatedAmount,
  type: SCHEDULED_TRANSACTION_TYPE_MAP[response.type],
  categoryId: response.category.publicId,
  sourceAccountId: response.sourceAccount.publicId,
  destinationAccountId: response.destinationAccount?.publicId,
  frequency: response.frequency,
  interval: response.interval,
  anchorDate: response.anchorDate,
  nextExecutionDate: response.nextExecutionDate,
  autoApply: response.autoApply,
  active: response.active,
  totalOccurrences: response.totalOccurrences ?? undefined,
  completedOccurrences: response.completedOccurrences,
  endDate: response.endDate ?? undefined,
  version: response.version,
  createdAt: response.createdAt,
  updatedAt: response.updatedAt,
});
