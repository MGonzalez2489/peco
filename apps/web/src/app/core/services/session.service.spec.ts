import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {Router} from '@angular/router';
import type {AuthResponse} from '@peco/contracts';
import {provideApiTesting} from '../api/api-testing.providers';
import {SESSION_STORAGE_KEY} from '../constants/session-storage-key.constant';
import {SessionService} from './session.service';

const BASE_URL = 'https://api.example.com/api';

const authResponse = (accessToken: string, refreshToken: string): AuthResponse =>
  ({
    user: {publicId: 'user-1'},
    accessToken,
    refreshToken,
    expiresIn: 900,
    refreshExpiresIn: 3600,
  }) as unknown as AuthResponse;

const unauthorizedEnvelope = {
  data: null,
  error: {
    statusCode: 401,
    code: 'UNAUTHORIZED',
    message: 'No autorizado.',
    correlationId: 'cid-401',
  },
};

describe('SessionService', () => {
  let httpTesting: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  const setup = (): SessionService => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({providers: [provideApiTesting()]});
    httpTesting = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    return TestBed.inject(SessionService);
  };

  beforeEach(() => sessionStorage.clear());

  afterEach(() => {
    sessionStorage.clear();
    httpTesting?.verify();
    vi.restoreAllMocks();
  });

  it('commits and persists a login response', () => {
    const service = setup();

    service.signIn(authResponse('access-token', 'refresh-token'));

    expect(service.accessToken).toBe('access-token');
    expect(service.refreshToken).toBe('refresh-token');
    expect(service.isAuthenticated()).toBe(true);
    expect(JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY) ?? '{}')).toMatchObject({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });
  });

  it('restores a persisted pair on startup', () => {
    sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        accessToken: 'persisted-access',
        refreshToken: 'persisted-refresh',
        expiresIn: 900,
        refreshExpiresIn: 3600,
      }),
    );

    const service = setup();

    expect(service.accessToken).toBe('persisted-access');
    expect(service.hasRefreshToken()).toBe(true);
  });

  it('ignores a corrupt persisted payload', () => {
    sessionStorage.setItem(SESSION_STORAGE_KEY, '{not json');

    const service = setup();

    expect(service.isAuthenticated()).toBe(false);
    expect(service.hasRefreshToken()).toBe(false);
  });

  it('shares a single refresh request between concurrent callers', () => {
    const service = setup();
    service.signIn(authResponse('old-access', 'old-refresh'));
    let first: AuthResponse | undefined;
    let second: AuthResponse | undefined;

    service.refreshTokens().subscribe((auth) => (first = auth));
    service.refreshTokens().subscribe((auth) => (second = auth));

    const refresh = httpTesting.expectOne(`${BASE_URL}/auth/refresh`);
    expect(refresh.request.body).toEqual({refreshToken: 'old-refresh'});
    httpTesting.expectNone(`${BASE_URL}/auth/refresh`);
    refresh.flush({data: authResponse('new-access', 'new-refresh'), error: null});

    expect(first?.accessToken).toBe('new-access');
    expect(second?.accessToken).toBe('new-access');
    expect(service.accessToken).toBe('new-access');
    expect(service.refreshToken).toBe('new-refresh');
  });

  it('clears the session and navigates to login when the refresh fails', () => {
    const service = setup();
    service.signIn(authResponse('old-access', 'old-refresh'));

    service.refreshTokens().subscribe({error: () => undefined});
    httpTesting.expectOne(`${BASE_URL}/auth/refresh`).flush(unauthorizedEnvelope, {
      status: 401,
      statusText: 'Unauthorized',
    });

    expect(service.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('revokes the active refresh token on logout and clears the session', () => {
    const service = setup();
    service.signIn(authResponse('access-token', 'active-refresh'));
    let completed = false;

    service.logout().subscribe({complete: () => (completed = true)});
    const request = httpTesting.expectOne(`${BASE_URL}/auth/logout`);
    expect(request.request.body).toEqual({refreshToken: 'active-refresh'});
    request.flush(null, {status: 204, statusText: 'No Content'});

    expect(completed).toBe(true);
    expect(service.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('clears the session locally without contacting the API', () => {
    const service = setup();
    service.signIn(authResponse('access-token', 'refresh-token'));

    service.signOut();

    expect(service.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    httpTesting.expectNone(`${BASE_URL}/auth/logout`);
    expect(navigate).not.toHaveBeenCalled();
  });
});
