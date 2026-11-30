import {Routes} from '@angular/router';
import {authGuard} from './core/guards/auth.guard';
import {authRoutes} from './features/auth/auth.routes';

export const routes: Routes = [
  {path: '', redirectTo: 'dashboard', pathMatch: 'full'},
  ...authRoutes,
  {
    path: 'dashboard',
    title: 'Resumen',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: 'movements',
    title: 'Movimientos',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/movements/movements.component').then((m) => m.MovementsComponent),
  },
  {
    path: 'accounts',
    title: 'Cuentas',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/accounts/accounts.component').then((m) => m.AccountsComponent),
  },
  {
    path: 'scheduled',
    title: 'Programados',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/scheduled/scheduled-transactions.component').then(
        (m) => m.ScheduledTransactionsComponent,
      ),
  },
  {
    path: 'accounts/:id',
    title: 'Detalle de cuenta',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/accounts/detail/account-detail.component').then(
        (m) => m.AccountDetailComponent,
      ),
  },
  {
    path: 'settings',
    title: 'Ajustes',
    canActivate: [authGuard],
    loadChildren: () => import('./features/settings/settings.routes').then((m) => m.settingsRoutes),
  },
  // Redirects are resolved before guards; the target section is protected.
  {path: 'preferences', redirectTo: 'settings/theme'},
  {path: 'logs', redirectTo: 'settings/changelog'},
  {path: '**', redirectTo: 'dashboard'},
];
