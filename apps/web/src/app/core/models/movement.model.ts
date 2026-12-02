import {MovementType} from '../types/movement-type.type';

export interface Movement {
  id: string;
  accountId: string;
  categoryId: string;
  type: MovementType;
  /** Positive magnitude in integer cents; the direction comes from `type`. */
  amount: number;
  date: string;
  note?: string;
  targetAccountId?: string;
  reversalId?: string;
  isReversal?: boolean;
  isReversed?: boolean;
  reversalOfPublicId?: string | null;
  replacesPublicId?: string | null;
  isCanceled?: boolean;
  scheduledTransactionId?: string;
  /** ISO timestamp of the last edit, used for audit purposes. */
  updatedAt?: string;
  createdAt?: string;
  /** Optimistic concurrency token supplied by the API. */
  version?: number;
}
