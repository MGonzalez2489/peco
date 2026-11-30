import {HttpErrorResponse, HttpInterceptorFn, HttpRequest} from '@angular/common/http';
import {inject} from '@angular/core';
import {catchError, switchMap, throwError} from 'rxjs';
import {ApiClientError} from '../models/api-client-error.model';
import {SessionService} from '../services/session.service';
import {SKIP_AUTH} from './contexts/skip-auth.context';
import {SKIP_AUTO_REFRESH} from './contexts/skip-auto-refresh.context';

const withAccessToken = (
  request: HttpRequest<unknown>,
  accessToken: string,
  retried: boolean,
): HttpRequest<unknown> =>
  request.clone({
    setHeaders: {Authorization: `Bearer ${accessToken}`},
    context: retried ? request.context.set(SKIP_AUTO_REFRESH, true) : request.context,
  });

/** Attaches the bearer token and delegates a single 401 rotation to the session. */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(SessionService);

  if (request.context.get(SKIP_AUTH)) {
    return next(request);
  }

  const accessToken = session.accessToken;
  const sent = accessToken ? withAccessToken(request, accessToken, false) : request;

  return next(sent).pipe(
    catchError((error: unknown) => {
      const status =
        error instanceof ApiClientError
          ? error.statusCode
          : error instanceof HttpErrorResponse
            ? error.status
            : 0;

      if (status !== 401 || request.context.get(SKIP_AUTO_REFRESH) || !session.hasRefreshToken()) {
        return throwError(() => error);
      }

      return session
        .refreshTokens()
        .pipe(switchMap((auth) => next(withAccessToken(request, auth.accessToken, true))));
    }),
  );
};
