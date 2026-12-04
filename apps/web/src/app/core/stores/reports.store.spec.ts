import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import type {
  AccountProgressionResponse,
  CategoryDistributionResponse,
  DashboardReportResponse,
  MovementProgressionResponse,
  ScheduledCommitmentsResponse,
} from '@peco/contracts';
import {MovementTypeEnum, ReportPeriodStatusEnum} from '@peco/enums';
import {provideApiTesting} from '../api/api-testing.providers';
import {ReportsStore} from './reports.store';
import {AuthTokenStore} from './auth-token.store';

const BASE_URL = 'https://api.example.com/api';
const PERIOD = '2026-11';

const dashboardResponse: DashboardReportResponse = {
  period: PERIOD,
  status: ReportPeriodStatusEnum.CURRENT.toString(),
  totals: {
    totalIncome: 500000,
    totalExpenses: 320000,
    netBalance: 180000,
    transactionCount: 12,
  },
  balances: {
    totalBalance: 1500000,
    availableBalance: 1250000,
    liabilitiesBalance: 250000,
  },
  comparison: {
    period: '2026-10',
    totalIncome: 400000,
    totalExpenses: 350000,
    netBalance: 50000,
  },
};

const movementProgressionResponse: MovementProgressionResponse = {
  period: PERIOD,
  points: [
    {date: '2026-11-01', net: 0},
    {date: '2026-11-15', net: 125000},
  ],
  totals: {totalIncome: 500000, totalExpenses: 320000, netBalance: 180000},
};

const accountProgressionResponse: AccountProgressionResponse = {
  period: PERIOD,
  account: {
    publicId: 'account-1',
    name: 'Efectivo',
    type: 'CASH',
    color: null,
    icon: null,
  },
  initialBalance: 100000,
  finalBalance: 175000,
  creditUsage: null,
  points: [
    {date: '2026-11-01', balance: 100000},
    {date: '2026-11-30', balance: 175000},
  ],
};

const categoryDistributionResponse: CategoryDistributionResponse = {
  period: PERIOD,
  type: MovementTypeEnum.EXPENSE.toString(),
  total: 320000,
  items: [
    {
      categoryPublicId: 'services',
      displayName: 'Servicios',
      color: '#F59E0B',
      icon: 'zap',
      amount: 320000,
      percentage: 100,
    },
  ],
};

const scheduledCommitmentsResponse: ScheduledCommitmentsResponse = {
  period: PERIOD,
  monthlyIncome: 500000,
  monthlyExpenses: 200000,
  netProjectedImpact: 300000,
  projectedAvailableBalance: 1550000,
  incomeCommitmentPercentage: 40,
  expenseDistribution: categoryDistributionResponse.items,
  incomeDistribution: [],
};

describe('ReportsStore', () => {
  let store: InstanceType<typeof ReportsStore>;
  let tokens: InstanceType<typeof AuthTokenStore>;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideApiTesting()]});
    httpTesting = TestBed.inject(HttpTestingController);
    tokens = TestBed.inject(AuthTokenStore);
    store = TestBed.inject(ReportsStore);
  });

  afterEach(() => httpTesting.verify());

  const authenticate = (): void => {
    tokens.setTokens({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresIn: 900,
      refreshExpiresIn: 1800,
    });
  };

  it('loads the dashboard for the selected period and exposes its selectors', () => {
    authenticate();

    store.loadDashboard(PERIOD);

    const request = httpTesting.expectOne(
      (candidate) => candidate.url === `${BASE_URL}/reports/dashboard`,
    );
    expect(request.request.params.get('period')).toBe(PERIOD);
    request.flush({data: dashboardResponse, error: null});

    expect(store.dashboard()).toEqual(dashboardResponse);
    expect(store.dashboardTotals()).toEqual(dashboardResponse.totals);
    expect(store.dashboardBalances()).toEqual(dashboardResponse.balances);
    expect(store.dashboardComparison()).toEqual(dashboardResponse.comparison);
    expect(store.dashboardStatus()).toBe(ReportPeriodStatusEnum.CURRENT.toString());
    expect(store.isLoading()).toBe(false);
  });

  it('loads the movement progression with the reversal flag and maps its points', () => {
    authenticate();

    store.loadMovementsProgression(PERIOD, true);

    const request = httpTesting.expectOne(
      (candidate) => candidate.url === `${BASE_URL}/reports/movements/progression`,
    );
    expect(request.request.params.get('period')).toBe(PERIOD);
    expect(request.request.params.get('excludeReversals')).toBe('true');
    request.flush({data: movementProgressionResponse, error: null});

    expect(store.movementProgression()).toEqual(movementProgressionResponse);
    expect(store.movementProgressionPoints()).toEqual([
      {x: '01 Nov', y: 0},
      {x: '15 Nov', y: 125000},
    ]);
  });

  it('loads account progressions keyed by account and period', () => {
    authenticate();

    store.loadAccountProgression('account-1', PERIOD);

    const request = httpTesting.expectOne(
      (candidate) => candidate.url === `${BASE_URL}/reports/accounts/account-1/progression`,
    );
    expect(request.request.params.get('period')).toBe(PERIOD);
    request.flush({data: accountProgressionResponse, error: null});

    expect(store.accountProgressionFor()('account-1', PERIOD)).toEqual(accountProgressionResponse);
    expect(store.accountProgressionPointsFor()('account-1', PERIOD)).toEqual([
      {x: '01 Nov', y: 100000},
      {x: '30 Nov', y: 175000},
    ]);
    expect(store.accountProgressionFor()('account-1', '2026-12')).toBeNull();
  });

  it('loads category distributions keyed by period and movement type', () => {
    authenticate();

    store.loadCategoryDistribution(PERIOD, MovementTypeEnum.EXPENSE.toString());

    const request = httpTesting.expectOne(
      (candidate) => candidate.url === `${BASE_URL}/reports/categories/distribution`,
    );
    expect(request.request.params.get('period')).toBe(PERIOD);
    expect(request.request.params.get('type')).toBe(MovementTypeEnum.EXPENSE.toString());
    request.flush({data: categoryDistributionResponse, error: null});

    expect(store.categoryDistributionFor()(PERIOD, MovementTypeEnum.EXPENSE.toString())).toEqual(
      categoryDistributionResponse,
    );
    expect(store.categoryDistributionFor()(PERIOD, MovementTypeEnum.INCOME.toString())).toBeNull();
  });

  it('loads the scheduled commitments for the selected period', () => {
    authenticate();

    store.loadScheduledCommitments(PERIOD);

    const request = httpTesting.expectOne(
      (candidate) => candidate.url === `${BASE_URL}/reports/scheduled/commitments`,
    );
    expect(request.request.params.get('period')).toBe(PERIOD);
    request.flush({data: scheduledCommitmentsResponse, error: null});

    expect(store.scheduledCommitments()).toEqual(scheduledCommitmentsResponse);
  });

  it('skips every request and clears data without an authenticated session', () => {
    store.loadDashboard(PERIOD);
    store.loadMovementsProgression(PERIOD, true);
    store.loadScheduledCommitments(PERIOD);
    store.loadAccountProgression('account-1', PERIOD);
    store.loadCategoryDistribution(PERIOD, MovementTypeEnum.EXPENSE.toString());

    expect(store.dashboard()).toBeNull();
    expect(store.movementProgression()).toBeNull();
    expect(store.scheduledCommitments()).toBeNull();
    expect(store.accountProgressions()).toEqual({});
    expect(store.categoryDistributions()).toEqual({});
  });

  it('resets every slice', () => {
    authenticate();
    store.loadDashboard(PERIOD);
    httpTesting
      .expectOne((candidate) => candidate.url === `${BASE_URL}/reports/dashboard`)
      .flush({data: dashboardResponse, error: null});
    expect(store.dashboard()).not.toBeNull();

    store.reset();

    expect(store.dashboard()).toBeNull();
    expect(store.movementProgression()).toBeNull();
    expect(store.scheduledCommitments()).toBeNull();
    expect(store.accountProgressions()).toEqual({});
    expect(store.categoryDistributions()).toEqual({});
    expect(store.isLoading()).toBe(false);
  });
});
