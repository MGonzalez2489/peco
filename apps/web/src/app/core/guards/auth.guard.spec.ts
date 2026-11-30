import {signal} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot} from '@angular/router';
import {SessionService} from '../services/session.service';
import {authGuard} from './auth.guard';

const runGuard = () =>
  TestBed.runInInjectionContext(() =>
    authGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
  );

describe('authGuard', () => {
  const authenticated = signal(false);

  beforeEach(() => {
    authenticated.set(false);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {provide: SessionService, useValue: {isAuthenticated: authenticated}},
      ],
    });
  });

  it('allows navigation when the session is active', () => {
    authenticated.set(true);

    expect(runGuard()).toBe(true);
  });

  it('redirects an anonymous visitor to the login page', () => {
    const result = runGuard();
    const router = TestBed.inject(Router);

    expect(result).toEqual(router.createUrlTree(['/login']));
  });
});
