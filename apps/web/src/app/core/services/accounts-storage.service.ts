import {Injectable} from '@angular/core';
import {LOCAL_STORAGE_KEYS} from '../constants/local-storage-keys.constant';
import {Account} from '../models/account.model';
import {ensureRootAccount} from '../utils/ensure-root-account.util';
import {migrateAmountsToCents} from '../utils/migrate-amounts-to-cents.util';
import {readStorageArray} from '../utils/read-storage-array.util';
import {writeStorageArray} from '../utils/write-storage-array.util';

/** Legacy device read/write used only by features not yet moved to the API. */
@Injectable({providedIn: 'root'})
export class AccountsStorageService {
  constructor() {
    migrateAmountsToCents();
  }

  getAccounts(): Account[] {
    const persisted = readStorageArray<Account>(LOCAL_STORAGE_KEYS.accounts);
    if (persisted) return ensureRootAccount(persisted);

    const legacyAccounts = readStorageArray<Account>(LOCAL_STORAGE_KEYS.accountsLegacy);
    if (legacyAccounts) return ensureRootAccount(legacyAccounts);

    const legacyCategories = readStorageArray<Account>(LOCAL_STORAGE_KEYS.categoriesLegacy);
    return legacyCategories ? ensureRootAccount(legacyCategories) : [];
  }

  saveAccounts(accounts: Account[]): void {
    writeStorageArray(LOCAL_STORAGE_KEYS.accounts, accounts);
  }
}
