import {mapMovementProgressionPoints} from './map-movement-progression-points.util';

describe('mapMovementProgressionPoints', () => {
  it('maps the daily net to formatted chart points', () => {
    const points = mapMovementProgressionPoints([
      {date: '2026-11-01', net: 0},
      {date: '2026-11-15', net: 125000},
    ]);

    expect(points).toEqual([
      {x: '01 Nov', y: 0},
      {x: '15 Nov', y: 125000},
    ]);
  });

  it('returns an empty list when the report has no observations', () => {
    expect(mapMovementProgressionPoints([])).toEqual([]);
  });
});
