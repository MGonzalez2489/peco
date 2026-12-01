import type {AccountSummary} from '@peco/contracts';
import {ACCOUNT_TYPES} from '../constants/account-types.constant';
import {AccountTypeSummary} from '../models/account-type-summary.model';

/**
 * Combines the authoritative server totals with the local presentation metadata
 * for every canonical account type.
 */
export const buildAccountTypeDistributionFromSummary = (
  summary: AccountSummary | null,
): AccountTypeSummary[] => {
  const serverSummaries = summary?.typeSummaries ?? [];

  return ACCOUNT_TYPES.map((definition) => {
    const serverSummary = serverSummaries.find((item) => item.type === definition.key);

    return {
      type: definition.key,
      label: definition.pluralName,
      count: serverSummary?.count ?? 0,
      total: serverSummary?.total ?? 0,
      color: definition.color,
      icon: definition.icon,
    };
  });
};
