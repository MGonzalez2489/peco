import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import type {
  ExecuteScheduledTransactionResponse,
  MovementResponse,
  ScheduledTransactionResponse,
} from '@peco/contracts';
import {provideApiTesting} from '../api/api-testing.providers';
import {SCHEDULED_TRANSACTION_TYPE_MAP} from '../constants/scheduled-transaction-type-map.constant';
import {CreateScheduledTransactionDto} from '../dtos/create-scheduled-transaction.dto';
import {ScheduledTransaction} from '../models/scheduled-transaction.model';
import {provideFakeAccountsStore, provideFakeCatalogStore} from '../testing/fake-store-providers';
import {AccountsStore} from './accounts.store';
import {AuthTokenStore} from './auth-token.store';
import {MovementsStore} from './movements.store';
import {ScheduledTransactionsStore} from './scheduled-transactions.store';

const BASE_URL = 'https://api.example.com/api';

const scheduleResponse: ScheduledTransactionResponse = {
  publicId: 'sched-1',
  name: 'Alquiler',
  estimatedAmount: 150000,
  type: 'EXPENSE',
  category: {
    publicId: 'services',
    displayName: 'Servicios',
    color: '#f59e0b',
    icon: 'zap',
  },
  sourceAccount: {
    publicId: 'c-cash',
    name: 'Efectivo',
    type: 'CASH',
    color: null,
    icon: null,
  },
  destinationAccount: null,
  frequency: 'MONTHLY',
  interval: 1,
  anchorDate: '2030-01-01',
  nextContemplatedDate: '2030-01-01',
  nextExecutionDate: '2030-01-01',
  autoApply: false,
  active: true,
  totalOccurrences: null,
  completedOccurrences: 0,
  endDate: null,
  version: 2,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const movementResponse: MovementResponse = {
  publicId: 'mov-1',
  type: 'EXPENSE',
  amount: 150000,
  date: '2026-11-01T12:00:00.000Z',
  note: 'Alquiler',
  account: {
    publicId: 'c-cash',
    name: 'Efectivo',
    type: 'CASH',
    color: null,
    icon: null,
  },
  targetAccount: null,
  category: {
    publicId: 'services',
    name: 'services',
    displayName: 'Servicios',
    color: '#f59e0b',
    icon: 'zap',
    applyType: 'EXPENSE',
  },
  isReversal: false,
  isReversed: false,
  reversalOfPublicId: null,
  replacesPublicId: null,
  isCanceled: false,
  scheduledTransactionPublicId: 'sched-1',
  version: 1,
  createdAt: '2026-11-01T12:00:00.000Z',
  updatedAt: '2026-11-01T12:00:00.000Z',
};

describe('ScheduledTransactionsStore (API)', () => {
  let store: InstanceType<typeof ScheduledTransactionsStore>;
  let accountsStore: InstanceType<typeof AccountsStore>;
  let movementsStore: InstanceType<typeof MovementsStore>;
  let auth: InstanceType<typeof AuthTokenStore>;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideApiTesting(),
        provideFakeAccountsStore(),
        provideFakeCatalogStore(),
        MovementsStore,
        ScheduledTransactionsStore,
      ],
    });

    store = TestBed.inject(ScheduledTransactionsStore);
    accountsStore = TestBed.inject(AccountsStore);
    movementsStore = TestBed.inject(MovementsStore);
    auth = TestBed.inject(AuthTokenStore);
    httpTesting = TestBed.inject(HttpTestingController);

    auth.setTokens({
      accessToken: 'token',
      refreshToken: 'refresh',
      expiresIn: 3600,
      refreshExpiresIn: 7200,
    });

    // These side loads are unrelated to the behavior under test.
    vi.spyOn(movementsStore, 'loadMovementsForPeriod').mockImplementation(() => undefined);
    vi.spyOn(store, 'loadDueSchedules').mockImplementation(() => undefined);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
  });

  it('maps server schedules returned by the list endpoint', () => {
    store.loadScheduledTransactions({period: '2026-11'});

    const request = httpTesting.expectOne(
      (candidate) => candidate.url === `${BASE_URL}/scheduled-transactions`,
    );
    expect(request.request.params.get('limit')).toBe('20');
    expect(request.request.params.get('period')).toBe('2026-11');
    request.flush({data: [scheduleResponse], meta: {correlationId: 'cid'}, error: null});

    const mapped = store.scheduleById('sched-1');
    expect(mapped).toMatchObject({
      id: 'sched-1',
      estimatedAmount: 150000,
      version: 2,
      anchorDate: '2030-01-01',
    });
    expect(mapped?.type.key).toBe('EXPENSE');
  });

  it('sends the anchor date derived from the form date when creating', () => {
    const dto: CreateScheduledTransactionDto = {
      name: 'Alquiler',
      estimatedAmount: 150000,
      type: SCHEDULED_TRANSACTION_TYPE_MAP.EXPENSE,
      categoryId: 'services',
      sourceAccountId: 'c-cash',
      frequency: 'MONTHLY',
      interval: 1,
      nextExecutionDate: '2030-01-01',
      autoApply: false,
    };

    let created: ScheduledTransaction | null | undefined;
    store.createScheduledTransaction(dto).subscribe((result) => (created = result));

    const request = httpTesting.expectOne(`${BASE_URL}/scheduled-transactions`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toMatchObject({
      name: 'Alquiler',
      estimatedAmount: 150000,
      anchorDate: '2030-01-01',
      categoryPublicId: 'services',
      sourceAccountPublicId: 'c-cash',
    });
    request.flush({data: scheduleResponse, error: null});

    expect(created?.id).toBe('sched-1');
    expect(store.scheduledTransactions()).toHaveLength(1);
  });

  it('commits the server movement and balances when executing an occurrence', () => {
    store.loadScheduledTransactions();
    httpTesting
      .expectOne((candidate) => candidate.url === `${BASE_URL}/scheduled-transactions`)
      .flush({data: [scheduleResponse], meta: {correlationId: 'cid'}, error: null});

    const before = accountsStore.accounts()[0].currentBalance;
    let executed: boolean | undefined;
    store.executeScheduledTransaction('sched-1', 150000).subscribe((result) => (executed = result));

    const request = httpTesting.expectOne(`${BASE_URL}/scheduled-transactions/sched-1/execute`);
    expect(request.request.body).toEqual({actualAmount: 150000});

    const response: ExecuteScheduledTransactionResponse = {
      occurrence: {
        contemplatedDate: '2030-01-01',
        occurrenceDate: '2026-11-01',
        status: 'APPLIED',
        reason: null,
      },
      movement: movementResponse,
      schedule: {...scheduleResponse, completedOccurrences: 1, version: 3},
      balances: [{accountPublicId: 'c-cash', currentBalance: before - 150000, version: 4}],
    };
    request.flush({data: response, error: null});

    expect(executed).toBe(true);
    expect(movementsStore.movements()[0]?.id).toBe('mov-1');
    expect(accountsStore.accounts()[0].currentBalance).toBe(before - 150000);
    expect(store.scheduleById('sched-1')?.version).toBe(3);
  });

  it('uses the server catch-up result when auto-applying due schedules', () => {
    let appliedIds: string[] | undefined;
    store.autoApplyDueSchedules('2026-11-01').subscribe((result) => (appliedIds = result));

    const request = httpTesting.expectOne(`${BASE_URL}/scheduled-transactions/apply-due`);
    expect(request.request.body).toEqual({asOf: '2026-11-01'});
    request.flush({
      data: {
        asOf: '2026-11-01',
        applied: 1,
        skipped: 0,
        failed: 0,
        skippedWhileInactive: 0,
        schedules: [{...scheduleResponse, completedOccurrences: 1, version: 3}],
        results: [
          {
            schedulePublicId: 'sched-1',
            contemplatedDate: '2026-11-01',
            occurrenceDate: '2026-11-01',
            status: 'APPLIED',
            movementPublicId: 'mov-1',
            reason: null,
          },
        ],
      },
      error: null,
    });

    expect(appliedIds).toEqual(['sched-1']);
    expect(store.scheduleById('sched-1')?.completedOccurrences).toBe(1);
  });
});
