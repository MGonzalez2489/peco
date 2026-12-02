import {Movement} from '../models/movement.model';

/**
 * A movement belongs to the reversal flow when it is the contra-entry, the
 * original that was already reversed, or either side of the legacy local pair.
 */
export const isReversalMovement = (
  movement: Pick<Movement, 'isReversal' | 'reversalId' | 'isReversed' | 'reversalOfPublicId'>,
): boolean =>
  Boolean(movement.isReversal) ||
  Boolean(movement.reversalId) ||
  Boolean(movement.isReversed) ||
  Boolean(movement.reversalOfPublicId);
