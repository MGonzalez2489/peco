import type {AccountResponse} from '@peco/contracts';
import {Account} from '../models/account.model';

/** Maps a server account into the UI model without changing its integer cents. */
export const mapAccountResponse = (response: AccountResponse): Account => ({
  id: response.publicId,
  name: response.name,
  currentBalance: response.currentBalance,
  type: response.type,
  includeInTotal: response.includeInTotal,
  createdAt: response.createdAt,
  targetGoal: response.targetGoal ?? undefined,
  creditLimit: response.creditLimit ?? undefined,
  color: response.color ?? undefined,
  icon: response.icon ?? undefined,
  pinToHome: response.pinToHome,
  isRoot: response.isRoot,
  note: response.note ?? undefined,
  version: response.version,
});
