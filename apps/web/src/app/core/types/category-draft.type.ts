import type {CategoryApplyType} from './category-apply-type.type';
import type {IconName} from '@shared/components/app-icon/app-icon.component';

/** User-editable category fields accepted by the category API. */
export interface CategoryDraft {
  displayName: string;
  icon: IconName;
  color: string;
  applyType: CategoryApplyType;
}
