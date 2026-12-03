import {computed, inject} from '@angular/core';
import {withDevtools} from '@angular-architects/ngrx-toolkit';
import {
  patchState,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withState,
} from '@ngrx/signals';
import type {ListPeriodsQuery} from '@peco/contracts';
import {Observable, catchError, map, of, tap} from 'rxjs';
import {PeriodsApiService} from '../api/periods-api.service';
import {PeriodSnapshot} from '../models/period-snapshot.model';
import {PeriodSnapshotsStorageService} from '../services/period-snapshots-storage.service';
import {mapPeriodSnapshotResponse} from '../utils/map-period-snapshot-response.util';
import {AuthTokenStore} from './auth-token.store';

interface PeriodSnapshotsState {
  snapshots: PeriodSnapshot[];
  isLoading: boolean;
}

const INITIAL_STATE: PeriodSnapshotsState = {
  snapshots: [],
  isLoading: false,
};

export const PeriodSnapshotsStore = signalStore(
  {providedIn: 'root'},
  withState(INITIAL_STATE),
  withComputed(({snapshots}) => ({
    /** Monthly wrappers indexed directly by their `YYYY-MM` period. */
    snapshotMap: computed(() => {
      const map: Record<string, PeriodSnapshot> = {};

      for (const snapshot of snapshots()) {
        map[snapshot.period] = snapshot;
      }

      return map;
    }),
    /** Returns whether the period already has a closed snapshot wrapper. */
    hasSnapshotForPeriod: computed(() => {
      const periods = new Set(snapshots().map((snapshot) => snapshot.period));

      return (period: string): boolean => periods.has(period);
    }),
    /** Returns the wrapper of a period, when it exists. */
    snapshotFor: computed(() => {
      const indexed = new Map(snapshots().map((snapshot) => [snapshot.period, snapshot]));

      return (period: string): PeriodSnapshot | null => indexed.get(period) ?? null;
    }),
    /** Number of months that already have a closed wrapper. */
    closedPeriodCount: computed(() => new Set(snapshots().map((snapshot) => snapshot.period)).size),
  })),
  withMethods((store) => {
    const api = inject(PeriodsApiService);
    const storage = inject(PeriodSnapshotsStorageService);
    const authTokenStore = inject(AuthTokenStore);

    const commitLocal = (snapshots: PeriodSnapshot[]): void => {
      patchState(store, {snapshots, isLoading: false});
    };

    const upsertRemote = (snapshot: PeriodSnapshot): void => {
      patchState(store, {
        snapshots: [
          ...store.snapshots().filter((entry) => entry.period !== snapshot.period),
          snapshot,
        ],
        isLoading: false,
      });
    };

    return {
      /**
       * Loads the frozen period summaries. Authenticated sessions read the
       * server window; unauthenticated sessions keep the local fallback.
       */
      loadSnapshots(query: ListPeriodsQuery = {}): void {
        if (!authTokenStore.isAuthenticated()) {
          try {
            commitLocal(storage.getAll());
          } catch {
            commitLocal([]);
          }
          return;
        }

        patchState(store, {isLoading: true});
        api.list(query).subscribe({
          next: (summaries) =>
            commitLocal(summaries.map((summary) => mapPeriodSnapshotResponse(summary))),
          error: () => patchState(store, {isLoading: false}),
        });
      },
      /** Loads a single period with its full account breakdown. */
      loadSnapshot(period: string): Observable<PeriodSnapshot | null> {
        if (!authTokenStore.isAuthenticated()) return of(store.snapshotFor()(period));

        return api.getByPeriod(period).pipe(
          map((response) => mapPeriodSnapshotResponse(response)),
          tap((snapshot) => upsertRemote(snapshot)),
          catchError(() => of(null)),
        );
      },
      reset(): void {
        patchState(store, INITIAL_STATE);
      },
    };
  }),
  withHooks({
    onInit(store) {
      store.loadSnapshots();
    },
  }),
  withDevtools('PeriodSnapshotsStore'),
);
