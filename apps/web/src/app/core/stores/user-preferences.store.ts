import {DestroyRef, computed, inject} from '@angular/core';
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

/**
 * Server-backed preferences for authenticated sessions. Signed-out sessions
 * keep the defaults in memory so no preference is ever persisted on device.
 */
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
    const api = inject(PreferencesApiService);
    const tokens = inject(AuthTokenStore);
    const events = inject(SessionStateService);
    const destroyRef = inject(DestroyRef);

    const applyPreferences = (preferences: UserPreferences): void => {
      patchState(store, {preferences});
      applyThemeToDocument(preferences.theme);
    };

    const resetToDefaults = (): void => {
      patchState(store, {isLoading: false});
      applyPreferences(DEFAULT_USER_PREFERENCES);
    };

    const loadPreferences = (): void => {
      if (!tokens.isAuthenticated()) {
        resetToDefaults();
        return;
      }

      patchState(store, {isLoading: true});
      api.get().subscribe({
        next: (response) => {
          patchState(store, {isLoading: false});
          applyPreferences(fromApi(response));
        },
        error: () => patchState(store, {isLoading: false}),
      });
    };

    const watchSession = (): void => {
      events.signedIn$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => loadPreferences());
      events.signedOut$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => resetToDefaults());
    };

    const commit = (changes: Partial<UserPreferences>): void => {
      applyPreferences({...store.preferences(), ...changes});

      if (!tokens.isAuthenticated()) return;

      const body: UpdatePreferencesRequest = changes;
      api.update(body).subscribe({
        next: (response) => applyPreferences(fromApi(response)),
        error: () => undefined,
      });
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
      loadPreferences,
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
      store.loadPreferences();
      store.watchSession();

      window.matchMedia(SYSTEM_DARK_MEDIA_QUERY).addEventListener('change', () => {
        applyThemeToDocument(store.theme());
      });
    },
  }),
  withDevtools('UserPreferencesStore'),
);
