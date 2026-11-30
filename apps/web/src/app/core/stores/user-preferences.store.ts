import {DestroyRef, Injector, computed, inject} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {withDevtools} from '@angular-architects/ngrx-toolkit';
import {
  patchState,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withState,
} from '@ngrx/signals';
import {AppThemeEnum} from '@peco/enums';
import type {PreferencesResponse, UpdatePreferencesRequest} from '@peco/contracts';
import {DEFAULT_USER_PREFERENCES} from '../constants/default-user-preferences.constant';
import {PreferencesApiService} from '../api/preferences-api.service';
import {AccountPreferences} from '../models/account-preferences.model';
import {MovementPreferences} from '../models/movement-preferences.model';
import {UserPreferences} from '../models/user-preferences.model';
import {SessionStateService} from '../services/session-state.service';
import {UserPreferencesStorageService} from '../services/user-preferences-storage.service';
import {AppTheme} from '../types/app-theme.type';
import {AuthTokenStore} from './auth-token.store';

interface UserPreferencesState {
  preferences: UserPreferences;
  isLoading: boolean;
}

const INITIAL_STATE: UserPreferencesState = {
  preferences: DEFAULT_USER_PREFERENCES,
  isLoading: false,
};

const SYSTEM_DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

const isSystemDark = (): boolean => window.matchMedia(SYSTEM_DARK_MEDIA_QUERY).matches;

const applyThemeToDocument = (theme: AppTheme): void => {
  const isDark =
    theme === AppThemeEnum.DARK.toString() ||
    (theme === AppThemeEnum.SYSTEM.toString() && isSystemDark());
  document.documentElement.classList.toggle(AppThemeEnum.DARK.toString(), isDark);
};

const fromApi = (response: PreferencesResponse): UserPreferences => ({
  theme: response.theme,
  pwaBannerDismissedAt: response.pwaBannerDismissedAt,
  accounts: {hideBalance: response.accounts.hideBalance},
  movements: {hideReversal: response.movements.hideReversal},
});

export const UserPreferencesStore = signalStore(
  {providedIn: 'root'},
  withState(INITIAL_STATE),
  withComputed(({preferences}) => ({
    theme: computed(() => preferences().theme),
    pwaBannerDismissedAt: computed(() => preferences().pwaBannerDismissedAt),
    isPwaBannerDismissed: computed(() => !!preferences().pwaBannerDismissedAt),
    accountsPreferences: computed(() => preferences().accounts),
    hideBalance: computed(() => preferences().accounts.hideBalance),
    movementPreferences: computed(() => preferences().movements),
    hideReversal: computed(() => preferences().movements.hideReversal),
  })),
  withMethods((store) => {
    const storage = inject(UserPreferencesStorageService);
    const tokens = inject(AuthTokenStore);
    const events = inject(SessionStateService);
    const injector = inject(Injector);

    const loadFromStorage = (): void => {
      const preferences = storage.load();
      patchState(store, {preferences, isLoading: false});
      applyThemeToDocument(preferences.theme);
    };

    const hydrateFromApi = (): void => {
      if (!tokens.isAuthenticated()) {
        loadFromStorage();
        return;
      }

      patchState(store, {isLoading: true});
      injector
        .get(PreferencesApiService)
        .get()
        .subscribe({
          next: (response) => {
            const preferences = fromApi(response);
            patchState(store, {preferences, isLoading: false});
            applyThemeToDocument(preferences.theme);
          },
          error: () => patchState(store, {isLoading: false}),
        });
    };

    const watchSession = (): void => {
      const destroyRef = injector.get(DestroyRef);
      events.signedIn$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => hydrateFromApi());
      events.signedOut$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => loadFromStorage());
    };

    const commit = (changes: Partial<UserPreferences>): void => {
      if (tokens.isAuthenticated()) {
        const body: UpdatePreferencesRequest = changes;
        injector
          .get(PreferencesApiService)
          .update(body)
          .subscribe({
            next: (response) => {
              const preferences = fromApi(response);
              patchState(store, {preferences});
              applyThemeToDocument(preferences.theme);
            },
            error: () => undefined,
          });
        return;
      }

      const preferences: UserPreferences = {...store.preferences(), ...changes};
      patchState(store, {preferences});
      storage.save(preferences);
    };

    const updateAccountPreferences = (partial: Partial<AccountPreferences>): void => {
      const accounts: AccountPreferences = {...store.accountsPreferences(), ...partial};
      commit({accounts});
    };

    const updateMovementPreferences = (partial: Partial<MovementPreferences>): void => {
      const movements: MovementPreferences = {...store.movementPreferences(), ...partial};
      commit({movements});
    };

    return {
      loadPreferences: loadFromStorage,
      hydrateFromApi,
      watchSession,
      setTheme(theme: AppTheme): void {
        commit({theme});
        applyThemeToDocument(theme);
      },
      dismissPwaBanner(): void {
        commit({pwaBannerDismissedAt: new Date().toISOString()});
      },
      updatePreferences(changes: Partial<UserPreferences>): void {
        commit(changes);
        applyThemeToDocument(store.theme());
      },
      updateAccountPreferences,
      toggleHideBalance(): void {
        updateAccountPreferences({hideBalance: !store.hideBalance()});
      },
      updateMovementPreferences,
      toggleHideReversal(): void {
        updateMovementPreferences({hideReversal: !store.hideReversal()});
      },
    };
  }),
  withHooks({
    onInit(store) {
      if (inject(AuthTokenStore).isAuthenticated()) {
        store.hydrateFromApi();
      } else {
        store.loadPreferences();
      }
      store.watchSession();

      window.matchMedia(SYSTEM_DARK_MEDIA_QUERY).addEventListener('change', () => {
        applyThemeToDocument(store.theme());
      });
    },
  }),
  withDevtools('UserPreferencesStore'),
);
