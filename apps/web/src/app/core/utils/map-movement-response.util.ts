import type {MovementResponse} from '@peco/contracts';
import {Movement} from '../models/movement.model';

/** Maps the server ledger row into the UI model shape used by the web app. */
export const mapMovementResponse = (response: MovementResponse): Movement => ({
  id: response.publicId,
  accountId: response.account.publicId,
  categoryId: response.category.publicId,
  type: response.type,
  amount: response.amount,
  date: response.date,
  note: response.note ?? undefined,
  targetAccountId: response.targetAccount?.publicId,
  isReversal: response.isReversal,
  isReversed: response.isReversed,
  reversalOfPublicId: response.reversalOfPublicId,
  replacesPublicId: response.replacesPublicId,
  isCanceled: response.isCanceled,
  scheduledTransactionId: response.scheduledTransactionPublicId ?? undefined,
  updatedAt: response.updatedAt,
  createdAt: response.createdAt,
  version: response.version,
});
