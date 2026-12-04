import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {provideApiTesting} from '../api/api-testing.providers';
import {DEFAULT_USER_PREFERENCES} from '../constants/default-user-preferences.constant';
import {LOCAL_STORAGE_KEYS} from '../constants/local-storage-keys.constant';
import {SessionStateService} from '../services/session-state.service';
import {AuthTokenStore} from './auth-token.store';
import {UserPreferencesStore} from './user-preferences.store';

describe('UserPreferencesStore signed-out session', () => {
  let store: InstanceType<typeof UserPreferencesStore>;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    TestBed.configureTestingModule({providers: [provideApiTesting()]});
    httpTesting = TestBed.inject(HttpTestingController);
    store = TestBed.inject(UserPreferencesStore);
  });

  afterEach(() => {
    httpTesting.verify();
    document.documentElement.classList.remove('dark');
  });

  it('starts with the default preferences without calling the API', () => {
    expect(store.preferences()).toEqual(DEFAULT_USER_PREFERENCES);
    expect(store.theme()).toBe('light');
    expect(store.isPwaBannerDismissed()).toBe(false);
    expect(store.isLoading()).toBe(false);
  });

  it('applies the theme in memory without persisting preferences on device', () => {
    store.setTheme('dark');

    expect(store.theme()).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences)).toBeNull();

    store.setTheme('light');

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences)).toBeNull();
  });

  it('records an ISO timestamp when the pwa banner is dismissed', () => {
    store.dismissPwaBanner();

    const dismissedAt = store.pwaBannerDismissedAt();
    expect(dismissedAt).not.toBe(null);
    expect(new Date(dismissedAt ?? '').toISOString()).toBe(dismissedAt);
    expect(store.isPwaBannerDismissed()).toBe(true);
    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences)).toBeNull();
  });

  it('updates arbitrary preferences through updatePreferences', () => {
    store.updatePreferences({theme: 'system'});

    expect(store.theme()).toBe('system');
    expect(store.pwaBannerDismissedAt()).toBe(null);
  });

  it('toggles the account and movement preferences in memory', () => {
    expect(store.accountsPreferences()).toEqual(DEFAULT_USER_PREFERENCES.accounts);
    expect(store.hideBalance()).toBe(false);

    store.toggleHideBalance();
    expect(store.hideBalance()).toBe(true);
    expect(store.accountsPreferences()).toEqual({hideBalance: true});

    store.updateAccountPreferences({hideBalance: false});
    expect(store.accountsPreferences()).toEqual({hideBalance: false});

    expect(store.movementPreferences()).toEqual(DEFAULT_USER_PREFERENCES.movements);
    expect(store.hideReversal()).toBe(true);

    store.toggleHideReversal();
    expect(store.hideReversal()).toBe(false);
    expect(store.movementPreferences()).toEqual({hideReversal: false});

    store.updateMovementPreferences({hideReversal: true});
    expect(store.movementPreferences()).toEqual({hideReversal: true});

    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences)).toBeNull();
  });
});

describe('UserPreferencesStore authenticated session', () => {
  const BASE_URL = 'https://api.example.com/api';
  const serverPreferences = {
    theme: 'dark',
    pwaBannerDismissedAt: '2026-01-01T00:00:00.000Z',
    accounts: {hideBalance: true},
    movements: {hideReversal: false},
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  let httpTesting: HttpTestingController;
  let store: InstanceType<typeof UserPreferencesStore>;
  let tokens: InstanceType<typeof AuthTokenStore>;
  let events: SessionStateService;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    TestBed.configureTestingModule({providers: [provideApiTesting()]});
    httpTesting = TestBed.inject(HttpTestingController);
    tokens = TestBed.inject(AuthTokenStore);
    events = TestBed.inject(SessionStateService);
  });

  afterEach(() => {
    httpTesting.verify();
    document.documentElement.classList.remove('dark');
  });

  const authenticate = (): void => {
    tokens.setTokens({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresIn: 900,
      refreshExpiresIn: 1800,
    });
  };

  const flushHydration = (): void => {
    httpTesting.expectOne(`${BASE_URL}/preferences`).flush({data: serverPreferences, error: null});
  };

  it('hydrates from /preferences when a session is restored on startup', () => {
    authenticate();
    store = TestBed.inject(UserPreferencesStore);

    flushHydration();

    expect(store.theme()).toBe('dark');
    expect(store.hideBalance()).toBe(true);
    expect(store.hideReversal()).toBe(false);
    expect(store.isPwaBannerDismissed()).toBe(true);
    expect(store.isLoading()).toBe(false);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('hydrates immediately after sign-in', () => {
    store = TestBed.inject(UserPreferencesStore);
    authenticate();

    events.notifySignedIn();

    flushHydration();

    expect(store.theme()).toBe('dark');
    expect(store.hideBalance()).toBe(true);
  });

  it('pushes updates through PATCH /preferences and commits the server response', () => {
    authenticate();
    store = TestBed.inject(UserPreferencesStore);
    flushHydration();

    store.setTheme('system');

    const request = httpTesting.expectOne(`${BASE_URL}/preferences`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({theme: 'system'});
    request.flush({data: {...serverPreferences, theme: 'system'}, error: null});

    expect(store.theme()).toBe('system');
    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences)).toBeNull();
  });

  it('patches the movement section when hideReversal changes', () => {
    authenticate();
    store = TestBed.inject(UserPreferencesStore);
    flushHydration();

    store.toggleHideReversal();

    const request = httpTesting.expectOne(`${BASE_URL}/preferences`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({movements: {hideReversal: true}});
    request.flush({data: {...serverPreferences, movements: {hideReversal: true}}, error: null});

    expect(store.hideReversal()).toBe(true);
  });

  it('resets to the in-memory defaults after sign-out', () => {
    authenticate();
    store = TestBed.inject(UserPreferencesStore);
    flushHydration();
    expect(store.theme()).toBe('dark');

    events.notifySignedOut();

    expect(store.theme()).toBe(DEFAULT_USER_PREFERENCES.theme);
    expect(store.preferences()).toEqual(DEFAULT_USER_PREFERENCES);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences)).toBeNull();
  });

  it('keeps the defaults when hydration fails', () => {
    authenticate();
    store = TestBed.inject(UserPreferencesStore);

    httpTesting
      .expectOne(`${BASE_URL}/preferences`)
      .flush({data: null, error: {code: 'SERVER_ERROR'}}, {status: 500, statusText: 'Server'});

    expect(store.isLoading()).toBe(false);
    expect(store.preferences()).toEqual(DEFAULT_USER_PREFERENCES);
  });
});
