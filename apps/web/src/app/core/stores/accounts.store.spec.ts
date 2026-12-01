import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import type {AccountResponse, AccountSummary} from '@peco/contracts';
import {buildAccountSummary} from '@peco/utils';
import {provideApiTesting} from '../api/api-testing.providers';
import {
  authenticateTestSession,
  buildAccountResponse,
  buildListEnvelope,
  buildSingleEnvelope,
} from '../testing/api-test-fixtures';
import {Account} from '../models/account.model';
import {AccountsStore} from './accounts.store';
import {AuthTokenStore} from './auth-token.store';

const BASE_URL = 'https://api.example.com/api';

describe('AccountsStore', () => {
  let store: InstanceType<typeof AccountsStore>;
  let httpTesting: HttpTestingController;

  const root = (): AccountResponse =>
    buildAccountResponse({
      publicId: 'root',
      name: 'Efectivo',
      isRoot: true,
      pinToHome: true,
    });

  const flushList = (
    accounts: AccountResponse[],
    summary: AccountSummary = buildAccountSummary(accounts),
  ): void => {
    httpTesting.expectOne(`${BASE_URL}/accounts`).flush(buildListEnvelope(accounts, {summary}));
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({providers: [provideApiTesting(), AccountsStore]});
    httpTesting = TestBed.inject(HttpTestingController);
    authenticateTestSession(TestBed.inject(AuthTokenStore));
    store = TestBed.inject(AccountsStore);
    flushList([root()]);
  });

  afterEach(() => httpTesting.verify());

  it('hydrates accounts and server totals from the API', () => {
    expect(store.accounts()).toHaveLength(1);
    expect(store.accounts()[0]).toMatchObject({id: 'root', isRoot: true, version: 0});
    expect(store.rootAccount()?.id).toBe('root');
    expect(store.loaded()).toBe(true);
    expect(store.error()).toBeNull();
  });

  it('uses the server summary for balances and the type distribution', () => {
    const card = buildAccountResponse({
      publicId: 'card',
      name: 'Tarjeta',
      type: 'CREDIT',
      currentBalance: -150000,
      creditLimit: 500000,
      includeInTotal: false,
    });

    store.loadAccounts();
    flushList([root(), card]);

    const savings = buildAccountResponse({
      publicId: 'savings',
      name: 'Ahorro',
      type: 'SAVINGS',
      currentBalance: 120000,
    });

    store.loadAccounts();
    flushList([root(), card, savings]);

    expect(store.availableBalance()).toBe(120000);
    expect(store.totalBalance()).toBe(-30000);
    expect(store.liabilitiesBalance()).toBe(0);
    expect(store.accountTypeSummaries().find((item) => item.type === 'CREDIT')).toMatchObject({
      count: 1,
      total: -150000,
    });
  });

  it('sends integer cents when creating an account and commits the server response', () => {
    const created: (Account | null)[] = [];
    store
      .createAccount({
        name: 'Tarjeta',
        initialBalance: -150000,
        type: 'CREDIT',
        creditLimit: 500000,
      })
      .subscribe((account) => created.push(account));

    const request = httpTesting.expectOne(`${BASE_URL}/accounts`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toMatchObject({
      name: 'Tarjeta',
      type: 'CREDIT',
      initialBalance: -150000,
      creditLimit: 500000,
    });

    const card = buildAccountResponse({
      publicId: 'card',
      name: 'Tarjeta',
      type: 'CREDIT',
      currentBalance: -150000,
      creditLimit: 500000,
      version: 0,
    });
    request.flush(buildSingleEnvelope(card));
    flushList([root(), card]);

    expect(created[0]?.id).toBe('card');
    expect(created[0]?.currentBalance).toBe(-150000);
    expect(store.accounts().find((account) => account.id === 'card')?.version).toBe(0);
  });

  it('clamps a negative initial balance for non-credit accounts before posting', () => {
    store.createAccount({name: 'Débito', initialBalance: -10000, type: 'DEBIT'}).subscribe();

    expect(httpTesting.expectOne(`${BASE_URL}/accounts`).request.body.initialBalance).toBe(0);
  });

  it('sends the account version on update and commits the refreshed row', () => {
    const card = buildAccountResponse({
      publicId: 'card',
      name: 'Tarjeta',
      type: 'CREDIT',
      currentBalance: -50000,
      creditLimit: 500000,
      version: 2,
    });

    store.loadAccounts();
    flushList([root(), card]);

    const updated: (Account | null)[] = [];
    store
      .updateAccount(card.publicId, {name: 'Tarjeta Oro'})
      .subscribe((account) => updated.push(account));

    const request = httpTesting.expectOne(`${BASE_URL}/accounts/card`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({name: 'Tarjeta Oro', version: 2});

    const response = {...card, name: 'Tarjeta Oro', version: 3};
    request.flush(buildSingleEnvelope(response));
    flushList([root(), response]);

    expect(updated[0]?.version).toBe(3);
    expect(store.accounts().find((account) => account.id === 'card')?.name).toBe('Tarjeta Oro');
  });

  it('deletes an account with an explicit transfer destination', () => {
    const source = buildAccountResponse({
      publicId: 'source',
      name: 'Origen',
      currentBalance: 25000,
    });
    const destination = buildAccountResponse({
      publicId: 'destination',
      name: 'Destino',
      currentBalance: 10000,
      version: 4,
    });

    store.loadAccounts();
    flushList([root(), source, destination]);

    let deleted = false;
    store
      .deleteAccount(source.publicId, destination.publicId)
      .subscribe((result) => (deleted = result));

    const request = httpTesting.expectOne(
      `${BASE_URL}/accounts/source?transferToPublicId=destination`,
    );
    expect(request.request.method).toBe('DELETE');
    request.flush({
      deletedAccountPublicId: source.publicId,
      transferMovement: null,
      balances: [
        {
          accountPublicId: destination.publicId,
          currentBalance: 35000,
          version: 5,
        },
      ],
    });

    const refreshedDestination = {...destination, currentBalance: 35000, version: 5};
    flushList([root(), refreshedDestination]);

    expect(deleted).toBe(true);
    expect(store.accounts().some((account) => account.id === source.publicId)).toBe(false);
  });

  it('sends the intended pin state and version to the pin endpoint', () => {
    const account = buildAccountResponse({
      publicId: 'account',
      name: 'Ahorro',
      pinToHome: false,
      version: 7,
    });

    store.loadAccounts();
    flushList([root(), account]);

    const pinned: (Account | null)[] = [];
    store.togglePin(account.publicId).subscribe((result) => pinned.push(result));

    const request = httpTesting.expectOne(`${BASE_URL}/accounts/account/pin`);
    expect(request.request.body).toEqual({pinToHome: true, version: 7});

    const response = {...account, pinToHome: true, version: 8};
    request.flush(buildSingleEnvelope(response));
    flushList([root(), response]);

    expect(pinned[0]?.pinToHome).toBe(true);
    expect(store.pinnedAccounts().some((item) => item.id === account.publicId)).toBe(true);
  });

  it('refuses to delete the root account without calling the API', () => {
    let deleted: boolean | null = null;
    store.deleteAccount(root().publicId).subscribe((result) => (deleted = result));

    expect(deleted).toBe(false);
    httpTesting.expectNone(`${BASE_URL}/accounts/root`);
  });
});
