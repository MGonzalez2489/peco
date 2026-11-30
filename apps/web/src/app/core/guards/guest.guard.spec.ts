import {signal} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot} from '@angular/router';
import {SessionService} from '../services/session.service';
import {guestGuard} from './guest.guard';

const runGuard = () =>
  TestBed.runInInjectionContext(() =>
    guestGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
  );

describe('guestGuard', () => {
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

  it('allows anonymous visitors on auth pages', () => {
    expect(runGuard()).toBe(true);
  });

  it('redirects an authenticated user to the dashboard', () => {
    authenticated.set(true);
    const result = runGuard();
    const router = TestBed.inject(Router);

    expect(result).toEqual(router.createUrlTree(['/dashboard']));
  });
});
