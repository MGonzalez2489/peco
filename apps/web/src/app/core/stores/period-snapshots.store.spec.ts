import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import type {PeriodSnapshotResponse, PeriodSummaryResponse} from '@peco/contracts';
import {provideApiTesting} from '../api/api-testing.providers';
import {LOCAL_STORAGE_KEYS} from '../constants/local-storage-keys.constant';
import {PeriodSnapshot} from '../models/period-snapshot.model';
import {AuthTokenStore} from './auth-token.store';
import {PeriodSnapshotsStore} from './period-snapshots.store';

const BASE_URL = 'https://api.example.com/api';

const summary = (period: string, overrides: Partial<PeriodSummaryResponse> = {}) => ({
  period,
  startDate: `${period}-01T00:00:00.000Z`,
  endDate: `${period}-28T23:59:59.999Z`,
  globalInitialBalance: 100000,
  globalFinalBalance: 125000,
  totalInflows: 50000,
  totalOutflows: 25000,
  totalTransfers: 0,
  totalTransactionsCount: 3,
  closedAt: '2026-11-01T00:00:00.000Z',
  ...overrides,
});

const localSnapshot = (period: string): PeriodSnapshot => ({
  id: `snap-${period}`,
  period,
  startDate: `${period}-01T00:00:00.000Z`,
  endDate: `${period}-28T23:59:59.999Z`,
  globalInitialBalance: 100000,
  globalFinalBalance: 125000,
  totalInflows: 50000,
  totalOutflows: 25000,
  totalTransfers: 0,
  totalTransactionsCount: 3,
  accountBalances: [],
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
});

describe('PeriodSnapshotsStore', () => {
  let store: InstanceType<typeof PeriodSnapshotsStore>;
  let auth: InstanceType<typeof AuthTokenStore>;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({providers: [provideApiTesting()]});

    store = TestBed.inject(PeriodSnapshotsStore);
    auth = TestBed.inject(AuthTokenStore);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
  });

  it('loads stored snapshots while the session is unauthenticated', () => {
    localStorage.setItem(
      LOCAL_STORAGE_KEYS.periodSnapshots,
      JSON.stringify([localSnapshot('2026-10')]),
    );

    store.loadSnapshots();

    expect(store.hasSnapshotForPeriod()('2026-10')).toBe(true);
    expect(store.snapshotFor()('2026-10')?.globalFinalBalance).toBe(125000);
    expect(store.snapshotMap()['2026-10']?.id).toBe('snap-2026-10');
    expect(store.closedPeriodCount()).toBe(1);
  });

  it('loads period summaries from the API for authenticated sessions', () => {
    auth.setTokens({
      accessToken: 'token',
      refreshToken: 'refresh',
      expiresIn: 3600,
      refreshExpiresIn: 7200,
    });

    store.loadSnapshots();

    const request = httpTesting.expectOne(`${BASE_URL}/periods`);
    expect(request.request.method).toBe('GET');
    request.flush({
      data: [summary('2026-10'), summary('2026-09')],
      error: null,
    });

    expect(store.snapshots()).toHaveLength(2);
    expect(store.snapshotFor()('2026-10')).toMatchObject({
      id: 'snap-2026-10',
      period: '2026-10',
      globalInitialBalance: 100000,
      globalFinalBalance: 125000,
      totalInflows: 50000,
      totalOutflows: 25000,
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    });
    expect(store.snapshotFor()('2026-10')?.accountBalances).toEqual([]);
    expect(store.isLoading()).toBe(false);
  });

  it('hydrates a period with its frozen account breakdown', () => {
    auth.setTokens({
      accessToken: 'token',
      refreshToken: 'refresh',
      expiresIn: 3600,
      refreshExpiresIn: 7200,
    });

    const response: PeriodSnapshotResponse = {
      ...summary('2026-10'),
      accountBalances: [
        {
          accountPublicId: 'acc-1',
          accountName: 'Ahorro',
          accountType: 'SAVINGS',
          color: '#22c55e',
          icon: 'piggy-bank',
          initialBalance: 100000,
          finalBalance: 115000,
          totalTransactions: 2,
          totalInflows: 50000,
          totalOutflows: 25000,
          totalTransfers: -10000,
        },
      ],
    };

    let resolved: PeriodSnapshot | null = null;
    store.loadSnapshot('2026-10').subscribe((snapshot) => (resolved = snapshot));

    const request = httpTesting.expectOne(`${BASE_URL}/periods/2026-10`);
    expect(request.request.method).toBe('GET');
    request.flush(response);

    expect(resolved).not.toBeNull();
    expect(store.snapshotFor()('2026-10')?.accountBalances).toEqual([
      {
        accountId: 'acc-1',
        initialBalance: 100000,
        finalBalance: 115000,
        totalTransactions: 2,
        totalInflows: 50000,
        totalOutflows: 25000,
        totalTransfers: -10000,
      },
    ]);
  });

  it('falls back to the cached summary when the detail request fails', () => {
    auth.setTokens({
      accessToken: 'token',
      refreshToken: 'refresh',
      expiresIn: 3600,
      refreshExpiresIn: 7200,
    });

    let resolved: PeriodSnapshot | null | undefined;
    store.loadSnapshot('2026-10').subscribe((snapshot) => (resolved = snapshot));

    httpTesting
      .expectOne(`${BASE_URL}/periods/2026-10`)
      .flush({error: {code: 'NOT_FOUND'}}, {status: 404, statusText: 'Not Found'});

    expect(resolved).toBeNull();
  });

  it('clears every snapshot on reset', () => {
    localStorage.setItem(
      LOCAL_STORAGE_KEYS.periodSnapshots,
      JSON.stringify([localSnapshot('2026-10')]),
    );
    store.loadSnapshots();
    expect(store.snapshots()).toHaveLength(1);

    store.reset();

    expect(store.snapshots()).toEqual([]);
    expect(store.isLoading()).toBe(false);
  });
});
