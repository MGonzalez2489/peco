import type {CategoryResponse} from '@peco/contracts';
import {DEFAULT_CATEGORY_COLOR} from '../constants/default-category-color.constant';
import {Category} from '../models/category.model';
import {toIconName} from './to-icon-name.util';

/** Maps a server category into the UI model, keeping its public id intact. */
export const mapCategoryResponse = (response: CategoryResponse): Category => ({
  id: response.publicId,
  name: response.name,
  displayName: response.displayName,
  icon: toIconName(response.icon ?? undefined, 'tag'),
  color: response.color ?? DEFAULT_CATEGORY_COLOR,
  applyType: response.applyType,
  isRoot: response.isRoot,
  isSystem: response.isSystem,
});
