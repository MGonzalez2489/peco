import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {provideHttpClient, withInterceptors} from '@angular/common/http';
import {provideRouter} from '@angular/router';

import {routes} from './app.routes';
import {provideServiceWorker} from '@angular/service-worker';
import {API_INTERCEPTORS} from './core/constants/api-interceptors.constant';
import {provideApiConfiguration} from './core/api/api-config.provider';
import {provideAppIcons} from './core/icons/app-icons.provider';
import {SessionService} from './core/services/session.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors(API_INTERCEPTORS)),
    provideApiConfiguration(),
    // Restores the persisted token pair before guards and stores run.
    provideAppInitializer(() => {
      inject(SessionService);
    }),
    provideRouter(routes),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideAppIcons(),
  ],
};
