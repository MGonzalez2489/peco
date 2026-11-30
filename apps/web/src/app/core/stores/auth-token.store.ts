import {computed} from '@angular/core';
import {patchState, signalStore, withComputed, withMethods, withState} from '@ngrx/signals';
import {AuthTokenState} from '../models/auth-token-state.model';

const INITIAL_STATE: AuthTokenState = {
  accessToken: null,
  refreshToken: null,
  expiresIn: 0,
  refreshExpiresIn: 0,
};

/** In-memory token state owned exclusively by `SessionService`. */
export const AuthTokenStore = signalStore(
  {providedIn: 'root'},
  withState(INITIAL_STATE),
  withComputed(({accessToken, refreshToken}) => ({
    isAuthenticated: computed(() => !!accessToken()),
    hasRefreshToken: computed(() => !!refreshToken()),
  })),
  withMethods((store) => ({
    setTokens(tokens: AuthTokenState): void {
      patchState(store, {...tokens});
    },
    clear(): void {
      patchState(store, INITIAL_STATE);
    },
  })),
);
