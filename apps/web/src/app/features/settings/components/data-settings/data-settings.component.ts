import {ChangeDetectionStrategy, Component, inject, signal} from '@angular/core';
import {finalize} from 'rxjs';
import type {UserDataExport} from '@peco/contracts';
import {UsersApiService} from '@core/api/users-api.service';
import {ApiErrorPresenterService} from '@core/services/api-error-presenter.service';
import {buildBackupFilename} from '@core/utils/build-backup-filename.util';

/** Server-backed data export; import and reset are no longer client actions. */
@Component({
  selector: 'app-data-settings',
  imports: [],
  template: `
    <section aria-labelledby="data-settings-title" class="space-y-4">
      <div>
        <h2
          id="data-settings-title"
          class="hidden text-lg font-bold tracking-tight text-slate-900 md:block dark:text-white"
        >
          Datos y copias
        </h2>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Descarga una copia de tus datos desde el servidor en formato JSON.
        </p>
      </div>

      <div
        class="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
      >
        <div class="p-4">
          <h3 class="text-sm font-semibold text-slate-900 dark:text-white">Exportar información</h3>
          <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Incluye tu perfil, preferencias, cuentas, movimientos y programaciones.
          </p>
          <button
            type="button"
            (click)="exportData()"
            [disabled]="exporting()"
            class="mt-3 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/30 transition hover:bg-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-slate-900"
          >
            <span aria-hidden="true">📥</span>
            {{ exporting() ? 'Preparando…' : 'Descargar mis datos' }}
          </button>
          @if (errorMessage()) {
            <p role="alert" class="mt-2 text-sm font-medium text-rose-600 dark:text-rose-400">
              {{ errorMessage() }}
            </p>
          }
        </div>
      </div>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DataSettingsComponent {
  private readonly usersApi = inject(UsersApiService);
  private readonly errorPresenter = inject(ApiErrorPresenterService);

  protected readonly exporting = signal(false);
  protected readonly errorMessage = signal('');

  protected exportData(): void {
    this.errorMessage.set('');
    this.exporting.set(true);
    this.usersApi
      .exportData()
      .pipe(finalize(() => this.exporting.set(false)))
      .subscribe({
        next: (data) => this.download(data),
        error: (error: unknown) => {
          this.errorPresenter.present(error);
          this.errorMessage.set('No se pudo descargar la copia. Inténtalo de nuevo.');
        },
      });
  }

  private download(data: UserDataExport): void {
    const payload = JSON.stringify(data, null, 2);
    const url = URL.createObjectURL(new Blob([payload], {type: 'application/json'}));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = buildBackupFilename(new Date());
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }
}
