import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {CATEGORY_APPLY_TYPE_LABEL} from '@core/constants';
import {Category} from '@core/models';
import {CatalogStore} from '@core/stores/catalog.store';
import {CategoryApplyType, CategoryDraft} from '@core/types';
import {toSoftCategoryColor} from '@core/utils';
import {AppIconComponent} from '@shared/components';
import {CategoryFormModalComponent} from '../category-form-modal/category-form-modal.component';

@Component({
  selector: 'app-categories-settings',
  imports: [AppIconComponent, CategoryFormModalComponent],
  templateUrl: './categories-settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoriesSettingsComponent {
  readonly catalogStore = inject(CatalogStore);

  protected readonly toSoftCategoryColor = toSoftCategoryColor;
  protected readonly categories = computed(() =>
    [...this.catalogStore.categories()]
      .filter((category) => category.isSystem !== true)
      .sort((a, b) => {
        if (a.isRoot !== b.isRoot) return a.isRoot ? -1 : 1;
        return a.displayName.localeCompare(b.displayName);
      }),
  );

  protected readonly formOpen = signal(false);
  protected readonly categoryToEdit = signal<Category | null>(null);

  protected readonly applyTypeLabel = (applyType: CategoryApplyType): string =>
    CATEGORY_APPLY_TYPE_LABEL[applyType];

  protected openCreate(): void {
    this.categoryToEdit.set(null);
    this.formOpen.set(true);
  }

  protected openEdit(category: Category): void {
    this.categoryToEdit.set(category);
    this.formOpen.set(true);
  }

  protected closeForm(): void {
    this.formOpen.set(false);
    this.categoryToEdit.set(null);
  }

  protected saveCategory(draft: CategoryDraft): void {
    const editing = this.categoryToEdit();
    const result = editing
      ? this.catalogStore.updateCategory(editing.id, draft)
      : this.catalogStore.addCategory(draft);

    result.subscribe((saved) => {
      if (saved) this.closeForm();
    });
  }
}
