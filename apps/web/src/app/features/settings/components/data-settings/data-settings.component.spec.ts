import {TestBed} from '@angular/core/testing';
import {of} from 'rxjs';
import {UsersApiService} from '@core/api/users-api.service';
import type {UserDataExport} from '@peco/contracts';
import {DataSettingsComponent} from './data-settings.component';

const exportedData: UserDataExport = {
  exportedAt: '2026-01-01T00:00:00.000Z',
  schemaVersion: 1,
  user: {
    publicId: 'user-1',
    email: 'user@example.com',
    name: 'Usuario',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
  },
  preferences: {
    theme: 'light',
    pwaBannerDismissedAt: null,
    accounts: {hideBalance: false},
    movements: {hideReversal: true},
  },
  accounts: [],
  categories: [],
  movements: [],
  scheduledTransactions: [],
  scheduledExecutions: [],
  periodSnapshots: [],
};

describe('DataSettingsComponent', () => {
  let usersApi: {exportData: ReturnType<typeof vi.fn>};

  beforeEach(() => {
    usersApi = {exportData: vi.fn().mockReturnValue(of(exportedData))};
    TestBed.configureTestingModule({
      imports: [DataSettingsComponent],
      providers: [{provide: UsersApiService, useValue: usersApi}],
    });
  });

  it('downloads the server export without exposing import or reset actions', () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:export');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const fixture = TestBed.createComponent(DataSettingsComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).not.toContain('Restaurar datos');
    expect(compiled.textContent).not.toContain('Restablecer todos los datos');

    (
      Array.from(compiled.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Descargar mis datos'),
      ) as HTMLButtonElement
    ).click();

    expect(usersApi.exportData).toHaveBeenCalledTimes(1);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
  });
});
