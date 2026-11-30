import {HttpClient} from '@angular/common/http';
import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {Router} from '@angular/router';
import type {AuthResponse} from '@peco/contracts';
import {SESSION_STORAGE_KEY} from '../constants/session-storage-key.constant';
import {SessionService} from '../services/session.service';
import {provideApiTesting} from './api-testing.providers';

const BASE_URL = 'https://api.example.com/api';

const authResponse = (accessToken: string, refreshToken = 'refresh-token'): AuthResponse =>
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

describe('authInterceptor', () => {
  let client: HttpClient;
  let httpTesting: HttpTestingController;
  let session: SessionService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({providers: [provideApiTesting()]});
    client = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => {
    session.signOut();
    sessionStorage.clear();
    httpTesting.verify();
  });

  it('attaches the bearer token to protected requests', () => {
    session.signIn(authResponse('old-token'));

    client.get(`${BASE_URL}/accounts`).subscribe();
    const request = httpTesting.expectOne(`${BASE_URL}/accounts`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer old-token');
    request.flush({data: [], error: null});
  });

  it('rotates the token once and retries the original request', () => {
    session.signIn(authResponse('old-token'));
    let result: unknown[] | undefined;

    client.get<unknown[]>(`${BASE_URL}/accounts`).subscribe((value) => (result = value));
    httpTesting.expectOne(`${BASE_URL}/accounts`).flush(unauthorizedEnvelope, {
      status: 401,
      statusText: 'Unauthorized',
    });

    const refresh = httpTesting.expectOne(`${BASE_URL}/auth/refresh`);
    expect(refresh.request.headers.has('Authorization')).toBe(false);
    expect(refresh.request.body).toEqual({refreshToken: 'refresh-token'});
    refresh.flush({data: authResponse('new-token', 'new-refresh'), error: null});

    const retried = httpTesting.expectOne(`${BASE_URL}/accounts`);
    expect(retried.request.headers.get('Authorization')).toBe('Bearer new-token');
    retried.flush({data: ['ok'], error: null});

    expect(result).toEqual(['ok']);
    expect(session.accessToken).toBe('new-token');
    expect(session.refreshToken).toBe('new-refresh');
  });

  it('clears the session and returns to login when the refresh fails', () => {
    session.signIn(authResponse('old-token'));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    client.get(`${BASE_URL}/accounts`).subscribe({error: () => undefined});
    httpTesting.expectOne(`${BASE_URL}/accounts`).flush(unauthorizedEnvelope, {
      status: 401,
      statusText: 'Unauthorized',
    });

    httpTesting.expectOne(`${BASE_URL}/auth/refresh`).flush(unauthorizedEnvelope, {
      status: 401,
      statusText: 'Unauthorized',
    });

    expect(session.isAuthenticated()).toBe(false);
    expect(session.hasRefreshToken()).toBe(false);
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/login');
  });
});
