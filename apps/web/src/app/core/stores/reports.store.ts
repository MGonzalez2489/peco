import {computed, inject} from '@angular/core';
import {withDevtools} from '@angular-architects/ngrx-toolkit';
import {patchState, signalStore, withComputed, withMethods, withState} from '@ngrx/signals';
import type {
  AccountProgressionResponse,
  CategoryDistributionResponse,
  DashboardReportResponse,
  MovementProgressionResponse,
  MovementType,
  ScheduledCommitmentsResponse,
} from '@peco/contracts';
import {ReportsApiService} from '../api/reports-api.service';
import {ProgressionPoint} from '../models/progression-point.model';
import {mapAccountProgressionPoints} from '../utils/map-account-progression-points.util';
import {mapMovementProgressionPoints} from '../utils/map-movement-progression-points.util';
import {AuthTokenStore} from './auth-token.store';

interface ReportsState {
  dashboard: DashboardReportResponse | null;
  movementProgression: MovementProgressionResponse | null;
  scheduledCommitments: ScheduledCommitmentsResponse | null;
  accountProgressions: Record<string, AccountProgressionResponse>;
  categoryDistributions: Record<string, CategoryDistributionResponse>;
  isLoading: boolean;
}

const INITIAL_STATE: ReportsState = {
  dashboard: null,
  movementProgression: null,
  scheduledCommitments: null,
  accountProgressions: {},
  categoryDistributions: {},
  isLoading: false,
};

const accountKey = (accountId: string, period: string): string => `${period}:${accountId}`;

const distributionKey = (period: string, type: MovementType): string => `${period}:${type}`;

/** Read-side owner of every `/reports/*` projection used by the dashboard and charts. */
export const ReportsStore = signalStore(
  {providedIn: 'root'},
  withState(INITIAL_STATE),
  withComputed(({dashboard, movementProgression, accountProgressions, categoryDistributions}) => ({
    dashboardTotals: computed(() => dashboard()?.totals ?? null),
    dashboardBalances: computed(() => dashboard()?.balances ?? null),
    dashboardComparison: computed(() => dashboard()?.comparison ?? null),
    dashboardStatus: computed(() => dashboard()?.status ?? null),
    movementProgressionPoints: computed<ProgressionPoint[]>(() =>
      mapMovementProgressionPoints(movementProgression()?.points ?? []),
    ),
    /** Returns the full progression response of an account and period, when loaded. */
    accountProgressionFor: computed(() => {
      const progressions = accountProgressions();

      return (accountId: string, period: string): AccountProgressionResponse | null =>
        progressions[accountKey(accountId, period)] ?? null;
    }),
    /** Returns the chart points of an account and period, when loaded. */
    accountProgressionPointsFor: computed(() => {
      const progressions = accountProgressions();

      return (accountId: string, period: string): ProgressionPoint[] | null => {
        const progression = progressions[accountKey(accountId, period)];
        return progression ? mapAccountProgressionPoints(progression.points) : null;
      };
    }),
    categoryDistributionFor: computed(() => {
      const distributions = categoryDistributions();

      return (period: string, type: MovementType): CategoryDistributionResponse | null =>
        distributions[distributionKey(period, type)] ?? null;
    }),
  })),
  withMethods((store) => {
    const api = inject(ReportsApiService);
    const tokens = inject(AuthTokenStore);

    const startLoading = (): void => patchState(store, {isLoading: true});
    const stopLoading = (): void => patchState(store, {isLoading: false});

    const loadDashboard = (period: string): void => {
      if (!tokens.isAuthenticated()) {
        patchState(store, {dashboard: null});
        return;
      }

      startLoading();
      api.dashboard({period}).subscribe({
        next: (dashboard) => patchState(store, {dashboard, isLoading: false}),
        error: () => patchState(store, {dashboard: null, isLoading: false}),
      });
    };

    const loadMovementsProgression = (period: string, excludeReversals: boolean): void => {
      if (!tokens.isAuthenticated()) {
        patchState(store, {movementProgression: null});
        return;
      }

      startLoading();
      api.movementsProgression({period, excludeReversals}).subscribe({
        next: (movementProgression) => patchState(store, {movementProgression, isLoading: false}),
        error: () => patchState(store, {movementProgression: null, isLoading: false}),
      });
    };

    const loadAccountProgression = (accountId: string, period: string): void => {
      if (!tokens.isAuthenticated()) return;

      startLoading();
      api.accountProgression(accountId, {period}).subscribe({
        next: (progression) =>
          patchState(store, {
            accountProgressions: {
              ...store.accountProgressions(),
              [accountKey(accountId, period)]: progression,
            },
            isLoading: false,
          }),
        error: stopLoading,
      });
    };

    const loadScheduledCommitments = (period: string): void => {
      if (!tokens.isAuthenticated()) {
        patchState(store, {scheduledCommitments: null});
        return;
      }

      startLoading();
      api.scheduledCommitments({period}).subscribe({
        next: (scheduledCommitments) => patchState(store, {scheduledCommitments, isLoading: false}),
        error: () => patchState(store, {scheduledCommitments: null, isLoading: false}),
      });
    };

    const loadCategoryDistribution = (period: string, type: MovementType): void => {
      if (!tokens.isAuthenticated()) return;

      startLoading();
      api.categoryDistribution({period, type}).subscribe({
        next: (distribution) =>
          patchState(store, {
            categoryDistributions: {
              ...store.categoryDistributions(),
              [distributionKey(period, type)]: distribution,
            },
            isLoading: false,
          }),
        error: stopLoading,
      });
    };

    return {
      loadDashboard,
      loadMovementsProgression,
      loadAccountProgression,
      loadScheduledCommitments,
      loadCategoryDistribution,
      reset(): void {
        patchState(store, INITIAL_STATE);
      },
    };
  }),
  withDevtools('ReportsStore'),
);
