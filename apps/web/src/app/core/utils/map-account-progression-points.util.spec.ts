import {mapAccountProgressionPoints} from './map-account-progression-points.util';

describe('mapAccountProgressionPoints', () => {
  it('maps the daily balance to formatted chart points', () => {
    const points = mapAccountProgressionPoints([
      {date: '2026-11-01', balance: 250000},
      {date: '2026-11-30', balance: 175000},
    ]);

    expect(points).toEqual([
      {x: '01 Nov', y: 250000},
      {x: '30 Nov', y: 175000},
    ]);
  });

  it('returns an empty list when the report has no observations', () => {
    expect(mapAccountProgressionPoints([])).toEqual([]);
  });
});
