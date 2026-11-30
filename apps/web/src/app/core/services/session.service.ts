import {Injectable, inject, signal} from '@angular/core';
import {Router} from '@angular/router';
import type {AuthResponse, UserResponse} from '@peco/contracts';
import {Observable, catchError, finalize, of, shareReplay, tap, throwError} from 'rxjs';
import {AuthApiService} from '../api/auth-api.service';
import {SESSION_STORAGE_KEY} from '../constants/session-storage-key.constant';
import type {AuthTokenState} from '../models/auth-token-state.model';
import {AuthTokenStore} from '../stores/auth-token.store';
import {SessionStateService} from './session-state.service';

interface PersistedSession extends AuthTokenState {
  user: UserResponse | null;
}

/** Reads the persisted session defensively; malformed payloads are ignored. */
const readPersistedSession = (): PersistedSession | null => {
  if (typeof sessionStorage === 'undefined') return null;

  let raw: string | null;
  try {
    raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;

    const candidate = parsed as Partial<PersistedSession>;
    if (typeof candidate.accessToken !== 'string' || typeof candidate.refreshToken !== 'string') {
      return null;
    }

    return {
      accessToken: candidate.accessToken,
      refreshToken: candidate.refreshToken,
      expiresIn: typeof candidate.expiresIn === 'number' ? candidate.expiresIn : 0,
      refreshExpiresIn:
        typeof candidate.refreshExpiresIn === 'number' ? candidate.refreshExpiresIn : 0,
      user: candidate.user && typeof candidate.user.publicId === 'string' ? candidate.user : null,
    };
  } catch {
    return null;
  }
};

const toTokenState = (auth: AuthResponse): AuthTokenState => ({
  accessToken: auth.accessToken,
  refreshToken: auth.refreshToken,
  expiresIn: auth.expiresIn,
  refreshExpiresIn: auth.refreshExpiresIn,
});

/** Owns the auth session: token pair, user, rotation, revocation and invalidation. */
@Injectable({providedIn: 'root'})
export class SessionService {
  private readonly tokenStore = inject(AuthTokenStore);
  private readonly authApi = inject(AuthApiService);
  private readonly router = inject(Router);
  private readonly events = inject(SessionStateService);
  private readonly userState = signal<UserResponse | null>(null);
  private inFlightRefresh: Observable<AuthResponse> | null = null;

  readonly isAuthenticated = this.tokenStore.isAuthenticated;
  readonly hasRefreshToken = this.tokenStore.hasRefreshToken;
  readonly user = this.userState.asReadonly();

  constructor() {
    const persisted = readPersistedSession();
    if (persisted) {
      this.tokenStore.setTokens(persisted);
      this.userState.set(persisted.user);
    }
  }

  get accessToken(): string | null {
    return this.tokenStore.accessToken();
  }

  get refreshToken(): string | null {
    return this.tokenStore.refreshToken();
  }

  /** Commits a login/register/refresh response and persists it for this tab. */
  signIn(auth: AuthResponse): void {
    const wasAuthenticated = this.isAuthenticated();
    const tokens = toTokenState(auth);
    this.tokenStore.setTokens(tokens);
    this.userState.set(auth.user);
    this.persist(tokens);

    if (!wasAuthenticated) this.events.notifySignedIn();
  }

  /** Updates the cached profile after `PATCH /users/me`. */
  setUser(user: UserResponse): void {
    this.userState.set(user);
    this.persistCurrent();
  }

  /** Clears local session state without contacting the API. */
  signOut(): void {
    this.tokenStore.clear();
    this.userState.set(null);
    this.removePersisted();
    this.events.notifySignedOut();
  }

  /** Revokes the active refresh row on the server before clearing the session. */
  logout(): Observable<void> {
    const refreshToken = this.refreshToken;
    if (!refreshToken) {
      this.signOut();
      return of(void 0);
    }

    return this.authApi.logout({refreshToken}).pipe(
      tap(() => this.signOut()),
      catchError((error: unknown) => {
        this.invalidate();
        return throwError(() => error);
      }),
    );
  }

  /** Clears the session and returns to the public login page. */
  invalidate(): void {
    this.signOut();
    void this.router.navigateByUrl('/login');
  }

  /** Rotates the pair once, even when several requests fail with 401 together. */
  refreshTokens(): Observable<AuthResponse> {
    const refreshToken = this.refreshToken;
    if (!refreshToken) return throwError(() => new Error('No active refresh token.'));

    if (!this.inFlightRefresh) {
      this.inFlightRefresh = this.authApi.refresh({refreshToken}).pipe(
        tap((auth) => this.signIn(auth)),
        catchError((error: unknown) => {
          this.invalidate();
          return throwError(() => error);
        }),
        finalize(() => {
          this.inFlightRefresh = null;
        }),
        shareReplay({bufferSize: 1, refCount: false}),
      );
    }

    return this.inFlightRefresh;
  }

  private persistCurrent(): void {
    const accessToken = this.tokenStore.accessToken();
    const refreshToken = this.tokenStore.refreshToken();
    if (!accessToken || !refreshToken) return;

    this.persist({
      accessToken,
      refreshToken,
      expiresIn: this.tokenStore.expiresIn(),
      refreshExpiresIn: this.tokenStore.refreshExpiresIn(),
    });
  }

  private persist(tokens: AuthTokenState): void {
    if (typeof sessionStorage === 'undefined') return;
    try {
      const payload: PersistedSession = {...tokens, user: this.userState()};
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Storage can be unavailable in private browsing; the in-memory state still works.
    }
  }

  private removePersisted(): void {
    if (typeof sessionStorage === 'undefined') return;
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Nothing to clean up when storage is unavailable.
    }
  }
}
