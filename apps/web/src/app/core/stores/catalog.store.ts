import {computed, inject} from '@angular/core';
import {
  setError,
  setLoaded,
  setLoading,
  withCallState,
  withDevtools,
} from '@angular-architects/ngrx-toolkit';
import {
  patchState,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withState,
} from '@ngrx/signals';
import type {CreateCategoryRequest, UpdateCategoryRequest} from '@peco/contracts';
import {CategoryApplyTypeEnum} from '@peco/enums';
import {Observable, catchError, map, of, tap} from 'rxjs';
import {CategoriesApiService} from '../api/categories-api.service';
import {DEFAULT_CATEGORY_COLOR} from '../constants/default-category-color.constant';
import {Category} from '../models/category.model';
import {CategoryDraft} from '../types/category-draft.type';
import {MovementType} from '../types/movement-type.type';
import {mapCategoryResponse} from '../utils/map-category-response.util';
import {AuthTokenStore} from './auth-token.store';

interface CatalogState {
  categories: Category[];
}

const INITIAL_STATE: CatalogState = {
  categories: [],
};

export const CatalogStore = signalStore(
  {providedIn: 'root'},
  withState(INITIAL_STATE),
  withCallState(),
  withComputed(({categories}) => ({
    rootCategory: computed(() => categories().find((category) => category.isRoot === true) ?? null),
    incomeCategories: computed(() =>
      categories().filter(
        (category) =>
          category.isSystem !== true &&
          (category.applyType === CategoryApplyTypeEnum.INCOME.toString() ||
            category.applyType === CategoryApplyTypeEnum.BOTH.toString()),
      ),
    ),
    expenseCategories: computed(() =>
      categories().filter(
        (category) =>
          category.isSystem !== true &&
          (category.applyType === CategoryApplyTypeEnum.EXPENSE.toString() ||
            category.applyType === CategoryApplyTypeEnum.BOTH.toString()),
      ),
    ),
    transferCategory: computed(() =>
      categories().find(
        (category) =>
          category.isSystem === true &&
          category.applyType === CategoryApplyTypeEnum.TRANSFER.toString(),
      ),
    ),
    filterableCategories: computed(() =>
      categories().filter((category) => category.isSystem !== true),
    ),
  })),
  withMethods((store) => {
    const api = inject(CategoriesApiService);
    const tokens = inject(AuthTokenStore);

    const commit = (categories: Category[]): void => {
      patchState(store, {categories});
    };

    const upsert = (category: Category): void => {
      const exists = store.categories().some((item) => item.id === category.id);
      commit(
        exists
          ? store.categories().map((item) => (item.id === category.id ? category : item))
          : [...store.categories(), category],
      );
      patchState(store, setLoaded());
    };

    const categoriesForType = (type: MovementType): Category[] => {
      switch (type) {
        case CategoryApplyTypeEnum.INCOME.toString():
          return store.incomeCategories();
        case CategoryApplyTypeEnum.EXPENSE.toString():
          return store.expenseCategories();
        case CategoryApplyTypeEnum.TRANSFER.toString(): {
          const transfer = store.transferCategory();
          return transfer ? [transfer] : [];
        }
      }
    };

    const isRootCategory = (category: Category): boolean => category.isRoot === true;

    return {
      loadCatalogs(): void {
        if (!tokens.isAuthenticated()) {
          commit([]);
          patchState(store, setLoaded());
          return;
        }

        patchState(store, setLoading());
        api.list().subscribe({
          next: (result) => {
            commit(result.data.map(mapCategoryResponse));
            patchState(store, setLoaded());
          },
          error: (error: unknown) => patchState(store, setError(error)),
        });
      },
      categoriesForType,
      defaultCategoryIdFor(type: MovementType): string {
        const candidates = categoriesForType(type);
        return (
          candidates.find((category) => !isRootCategory(category))?.id ?? candidates[0]?.id ?? ''
        );
      },
      categoryById(id: string): Category | null {
        return store.categories().find((category) => category.id === id) ?? null;
      },
      addCategory(draft: CategoryDraft): Observable<Category | null> {
        const body: CreateCategoryRequest = {
          displayName: draft.displayName.trim(),
          icon: draft.icon ?? null,
          color: draft.color || DEFAULT_CATEGORY_COLOR,
          applyType: draft.applyType,
        };

        return api.create(body).pipe(
          map(mapCategoryResponse),
          tap((category) => upsert(category)),
          catchError((error: unknown) => {
            patchState(store, setError(error));
            return of(null);
          }),
        );
      },
      updateCategory(id: string, updates: Partial<CategoryDraft>): Observable<Category | null> {
        const target = store.categories().find((category) => category.id === id);
        if (!target || isRootCategory(target) || target.isSystem === true) return of(null);

        const body: UpdateCategoryRequest = {};
        if (updates.displayName !== undefined) body.displayName = updates.displayName.trim();
        if (updates.icon !== undefined) body.icon = updates.icon;
        if (updates.color !== undefined) body.color = updates.color || DEFAULT_CATEGORY_COLOR;
        if (updates.applyType !== undefined) body.applyType = updates.applyType;

        return api.update(id, body).pipe(
          map(mapCategoryResponse),
          tap((category) => upsert(category)),
          catchError((error: unknown) => {
            patchState(store, setError(error));
            return of(null);
          }),
        );
      },
      reset(): void {
        commit([]);
        patchState(store, setLoaded());
      },
      resetError(): void {
        patchState(store, setLoaded());
      },
    };
  }),
  withHooks({
    onInit(store) {
      if (inject(AuthTokenStore).isAuthenticated()) store.loadCatalogs();
    },
  }),
  withDevtools('CatalogStore'),
);
