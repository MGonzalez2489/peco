import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {provideApiTesting} from '../api/api-testing.providers';
import {DEFAULT_USER_PREFERENCES} from '../constants/default-user-preferences.constant';
import {LOCAL_STORAGE_KEYS} from '../constants/local-storage-keys.constant';
import {SessionStateService} from '../services/session-state.service';
import {AuthTokenStore} from './auth-token.store';
import {UserPreferencesStore} from './user-preferences.store';

describe('UserPreferencesStore', () => {
  let store: InstanceType<typeof UserPreferencesStore>;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    TestBed.configureTestingModule({providers: [UserPreferencesStore]});
    store = TestBed.inject(UserPreferencesStore);
  });

  afterEach(() => {
    document.documentElement.classList.remove('dark');
  });

  it('starts with the default preferences', () => {
    expect(store.preferences()).toEqual(DEFAULT_USER_PREFERENCES);
    expect(store.theme()).toBe('light');
    expect(store.isPwaBannerDismissed()).toBe(false);
    expect(store.isLoading()).toBe(false);
  });

  it('loads preferences from storage and consolidates legacy keys on init', () => {
    localStorage.setItem(LOCAL_STORAGE_KEYS.themeLegacy, 'dark');
    localStorage.setItem(LOCAL_STORAGE_KEYS.pwaBannerDismissedAtLegacy, '1700000000000');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({providers: [UserPreferencesStore]});
    const migrated = TestBed.inject(UserPreferencesStore);

    expect(migrated.theme()).toBe('dark');
    expect(migrated.isPwaBannerDismissed()).toBe(true);
    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.themeLegacy)).toBe(null);
    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.pwaBannerDismissedAtLegacy)).toBe(null);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('persists the theme immediately and applies the dark class', () => {
    store.setTheme('dark');

    const stored = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences) ?? '{}');
    expect(stored.theme).toBe('dark');
    expect(store.theme()).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('removes the dark class when switching back to the light theme', () => {
    store.setTheme('dark');
    store.setTheme('light');

    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('records an ISO timestamp when the pwa banner is dismissed', () => {
    store.dismissPwaBanner();

    const dismissedAt = store.pwaBannerDismissedAt();
    expect(dismissedAt).not.toBe(null);
    expect(new Date(dismissedAt ?? '').toISOString()).toBe(dismissedAt);
    expect(store.isPwaBannerDismissed()).toBe(true);

    const stored = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences) ?? '{}');
    expect(stored.pwaBannerDismissedAt).toBe(dismissedAt);
  });

  it('updates arbitrary preferences through updatePreferences', () => {
    store.updatePreferences({theme: 'system'});

    expect(store.theme()).toBe('system');
    const stored = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences) ?? '{}');
    expect(stored.theme).toBe('system');
    expect(stored.pwaBannerDismissedAt).toBe(null);
  });

  it('exposes the default account preferences', () => {
    expect(store.accountsPreferences()).toEqual(DEFAULT_USER_PREFERENCES.accounts);
    expect(store.hideBalance()).toBe(false);
  });

  it('toggles hideBalance and persists the whole preferences object', () => {
    store.toggleHideBalance();

    expect(store.hideBalance()).toBe(true);
    expect(store.accountsPreferences().hideBalance).toBe(true);

    const stored = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences) ?? '{}');
    expect(stored.accounts.hideBalance).toBe(true);
    expect(stored.theme).toBe(DEFAULT_USER_PREFERENCES.theme);

    store.toggleHideBalance();

    expect(store.hideBalance()).toBe(false);
  });

  it('merges partial account preferences through updateAccountPreferences', () => {
    store.updateAccountPreferences({hideBalance: true});

    expect(store.accountsPreferences()).toEqual({hideBalance: true});

    const stored = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences) ?? '{}');
    expect(stored.accounts.hideBalance).toBe(true);
  });

  it('exposes the default movement preferences', () => {
    expect(store.movementPreferences()).toEqual(DEFAULT_USER_PREFERENCES.movements);
    expect(store.hideReversal()).toBe(true);
  });

  it('toggles hideReversal and persists it immediately', () => {
    store.toggleHideReversal();

    expect(store.hideReversal()).toBe(false);
    expect(store.movementPreferences().hideReversal).toBe(false);

    const stored = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences) ?? '{}');
    expect(stored.movements.hideReversal).toBe(false);
    expect(stored.theme).toBe(DEFAULT_USER_PREFERENCES.theme);
    expect(stored.accounts.hideBalance).toBe(false);

    store.toggleHideReversal();

    expect(store.hideReversal()).toBe(true);
  });

  it('merges partial movement preferences through updateMovementPreferences', () => {
    store.updateMovementPreferences({hideReversal: false});

    expect(store.movementPreferences()).toEqual({hideReversal: false});

    const stored = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences) ?? '{}');
    expect(stored.movements.hideReversal).toBe(false);
  });

  it('falls back to the default movement preferences when the stored payload has no movements section', () => {
    localStorage.setItem(
      LOCAL_STORAGE_KEYS.userPreferences,
      JSON.stringify({theme: 'dark', pwaBannerDismissedAt: null, accounts: {hideBalance: false}}),
    );

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({providers: [UserPreferencesStore]});
    const restored = TestBed.inject(UserPreferencesStore);

    expect(restored.hideReversal()).toBe(DEFAULT_USER_PREFERENCES.movements.hideReversal);
    expect(restored.theme()).toBe('dark');
  });
});

describe('UserPreferencesStore API session', () => {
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
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({providers: [provideApiTesting()]});
    httpTesting = TestBed.inject(HttpTestingController);
    tokens = TestBed.inject(AuthTokenStore);
    events = TestBed.inject(SessionStateService);
    store = TestBed.inject(UserPreferencesStore);
  });

  afterEach(() => {
    httpTesting?.verify();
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
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({providers: [provideApiTesting()]});
    httpTesting = TestBed.inject(HttpTestingController);
    tokens = TestBed.inject(AuthTokenStore);
    events = TestBed.inject(SessionStateService);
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
    authenticate();
    events.notifySignedIn();

    flushHydration();

    expect(store.theme()).toBe('dark');
    expect(store.hideBalance()).toBe(true);
  });

  it('pushes updates through PATCH /preferences and commits the server response', () => {
    authenticate();
    events.notifySignedIn();
    flushHydration();

    store.setTheme('system');
    const request = httpTesting.expectOne(`${BASE_URL}/preferences`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({theme: 'system'});
    request.flush({
      data: {...serverPreferences, theme: 'system'},
      error: null,
    });

    expect(store.theme()).toBe('system');
    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.userPreferences)).toBeNull();
  });

  it('falls back to device preferences after sign-out', () => {
    localStorage.setItem(
      LOCAL_STORAGE_KEYS.userPreferences,
      JSON.stringify({...DEFAULT_USER_PREFERENCES, theme: 'light'}),
    );
    events.notifySignedOut();

    expect(store.theme()).toBe('light');
    expect(store.preferences()).toEqual(DEFAULT_USER_PREFERENCES);
  });
});
