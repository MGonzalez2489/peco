import {Injectable} from '@angular/core';
import {LOCAL_STORAGE_KEYS} from '../constants/local-storage-keys.constant';
import {Category} from '../models/category.model';
import {ensureRootCategory} from '../utils/ensure-root-category.util';
import {readStorageArray} from '../utils/read-storage-array.util';
import {writeStorageArray} from '../utils/write-storage-array.util';

/** Legacy device read/write used only by features not yet moved to the API. */
@Injectable({providedIn: 'root'})
export class CatalogStorageService {
  getCategories(): Category[] {
    const persisted = readStorageArray<Category>(LOCAL_STORAGE_KEYS.categories);
    if (persisted && persisted.length > 0) return ensureRootCategory(persisted);

    return [];
  }

  saveCategories(categories: Category[]): void {
    writeStorageArray(LOCAL_STORAGE_KEYS.categories, categories);
  }
}
