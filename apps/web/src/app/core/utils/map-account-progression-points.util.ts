import type {AccountProgressionPoint} from '@peco/contracts';
import {ProgressionPoint} from '../models/progression-point.model';
import {formatShortDate} from './format-short-date.util';

/** Maps the API account balance series into the chart point shape used by the UI. */
export const mapAccountProgressionPoints = (
  points: readonly AccountProgressionPoint[],
): ProgressionPoint[] =>
  points.map((point) => ({x: formatShortDate(point.date), y: point.balance}));
