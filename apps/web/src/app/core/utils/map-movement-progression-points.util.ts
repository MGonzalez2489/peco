import type {MovementProgressionPoint} from '@peco/contracts';
import {ProgressionPoint} from '../models/progression-point.model';
import {formatShortDate} from './format-short-date.util';

/** Maps the API daily progression into the chart point shape used by the UI. */
export const mapMovementProgressionPoints = (
  points: readonly MovementProgressionPoint[],
): ProgressionPoint[] => points.map((point) => ({x: formatShortDate(point.date), y: point.net}));
