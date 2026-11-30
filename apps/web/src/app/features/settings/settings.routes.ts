import {Routes} from '@angular/router';
import {settingsHubGuard} from './guards/settings-hub.guard';
import {SettingsComponent} from './settings.component';

export const settingsRoutes: Routes = [
  {
    path: '',
    component: SettingsComponent,
    children: [
      {
        path: '',
        title: 'Ajustes',
        canActivate: [settingsHubGuard],
        loadComponent: () =>
          import('./components/settings-hub/settings-hub.component').then(
            (m) => m.SettingsHubComponent,
          ),
      },
      {path: 'appearance', redirectTo: 'theme', pathMatch: 'full'},
      {path: 'preferences', redirectTo: 'theme', pathMatch: 'full'},
      {path: 'data-backup', redirectTo: 'data', pathMatch: 'full'},
      {
        path: 'account',
        title: 'Mi cuenta',
        loadComponent: () =>
          import('./components/account-settings/account-settings.component').then(
            (m) => m.AccountSettingsComponent,
          ),
      },
      {
        path: 'theme',
        title: 'Preferencias',
        loadComponent: () =>
          import('./components/user-preferences-settings/user-preferences-settings.component').then(
            (m) => m.UserPreferencesSettingsComponent,
          ),
      },
      {
        path: 'categories',
        title: 'Categorías',
        loadComponent: () =>
          import('./components/categories-settings/categories-settings.component').then(
            (m) => m.CategoriesSettingsComponent,
          ),
      },
      {
        path: 'data',
        title: 'Datos y copias',
        loadComponent: () =>
          import('./components/data-settings/data-settings.component').then(
            (m) => m.DataSettingsComponent,
          ),
      },
      {
        path: 'changelog',
        title: 'Novedades y cambios',
        loadComponent: () =>
          import('./components/changelog-settings/changelog-settings.component').then(
            (m) => m.ChangelogSettingsComponent,
          ),
      },
    ],
  },
];
