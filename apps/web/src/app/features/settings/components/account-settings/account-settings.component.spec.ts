import {WritableSignal, signal} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {Router, provideRouter} from '@angular/router';
import {of} from 'rxjs';
import {UsersApiService} from '@core/api/users-api.service';
import {provideAppIcons} from '@core/icons/app-icons.provider';
import {SessionService} from '@core/services/session.service';
import type {UserResponse} from '@peco/contracts';
import {AccountSettingsComponent} from './account-settings.component';

const user: UserResponse = {
  publicId: 'user-1',
  email: 'user@example.com',
  name: 'Usuario',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('AccountSettingsComponent', () => {
  let usersApi: {
    updateProfile: ReturnType<typeof vi.fn>;
    changePassword: ReturnType<typeof vi.fn>;
    deleteUser: ReturnType<typeof vi.fn>;
  };
  let session: {
    user: WritableSignal<UserResponse | null>;
    setUser: ReturnType<typeof vi.fn>;
    signOut: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    usersApi = {
      updateProfile: vi.fn().mockReturnValue(of(user)),
      changePassword: vi.fn().mockReturnValue(of(void 0)),
      deleteUser: vi.fn().mockReturnValue(of(void 0)),
    };
    session = {
      user: signal<UserResponse | null>(user),
      setUser: vi.fn(),
      signOut: vi.fn(),
      logout: vi.fn().mockReturnValue(of(void 0)),
    };

    await TestBed.configureTestingModule({
      imports: [AccountSettingsComponent],
      providers: [
        provideRouter([]),
        provideAppIcons(),
        {provide: UsersApiService, useValue: usersApi},
        {provide: SessionService, useValue: session},
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  const render = () => {
    const fixture = TestBed.createComponent(AccountSettingsComponent);
    fixture.detectChanges();
    return fixture;
  };

  it('shows the immutable email and the current name', () => {
    const fixture = render();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('user@example.com');
    expect((compiled.querySelector('#account-name') as HTMLInputElement).value).toBe('Usuario');
  });

  it('updates the profile through the API and refreshes the session user', () => {
    const fixture = render();
    const component = fixture.componentInstance as unknown as {
      profileForm: {controls: {name: {setValue(value: string): void}}};
      saveProfile: () => void;
    };
    component.profileForm.controls.name.setValue('Nuevo nombre');
    component.saveProfile();
    fixture.detectChanges();

    expect(usersApi.updateProfile).toHaveBeenCalledWith({name: 'Nuevo nombre'});
    expect(session.setUser).toHaveBeenCalledWith(user);
  });

  it('revokes the session on logout', () => {
    const fixture = render();

    const logoutButton = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent?.includes('Cerrar sesión')) as HTMLButtonElement;
    logoutButton.click();

    expect(session.logout).toHaveBeenCalledTimes(1);
  });
});
