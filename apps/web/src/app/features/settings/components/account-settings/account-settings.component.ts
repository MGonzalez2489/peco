import {ChangeDetectionStrategy, Component, effect, inject, signal} from '@angular/core';
import {FormBuilder, ReactiveFormsModule} from '@angular/forms';
import {Router} from '@angular/router';
import {finalize} from 'rxjs';
import {UsersApiService} from '@core/api/users-api.service';
import {AUTH_VALIDATORS} from '@core/constants';
import {ApiErrorPresenterService} from '@core/services/api-error-presenter.service';
import {SessionService} from '@core/services/session.service';
import {authControlError} from '@core/utils';
import {AppIconComponent} from '@shared/components/app-icon/app-icon.component';
import {ConfirmModalComponent} from '@shared/components/confirm-modal/confirm-modal.component';

/** Account lifecycle actions backed by the authenticated user endpoints. */
@Component({
  selector: 'app-account-settings',
  imports: [ReactiveFormsModule, AppIconComponent, ConfirmModalComponent],
  templateUrl: './account-settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountSettingsComponent {
  private readonly fb = inject(FormBuilder);
  private readonly usersApi = inject(UsersApiService);
  private readonly session = inject(SessionService);
  private readonly errorPresenter = inject(ApiErrorPresenterService);
  private readonly router = inject(Router);

  protected readonly errorFor = authControlError;
  protected readonly email = this.session.user()?.email ?? '';
  protected readonly savingProfile = signal(false);
  protected readonly changingPassword = signal(false);
  protected readonly deletingAccount = signal(false);
  protected readonly profileSaved = signal(false);
  protected readonly passwordChanged = signal(false);
  protected readonly showDeleteConfirm = signal(false);

  protected readonly profileForm = this.fb.group({
    name: this.fb.control(this.session.user()?.name ?? '', {
      nonNullable: true,
      validators: AUTH_VALIDATORS.name,
    }),
  });

  protected readonly passwordForm = this.fb.group({
    currentPassword: this.fb.control('', {
      nonNullable: true,
      validators: AUTH_VALIDATORS.password,
    }),
    newPassword: this.fb.control('', {
      nonNullable: true,
      validators: AUTH_VALIDATORS.password,
    }),
  });

  protected readonly deleteForm = this.fb.group({
    password: this.fb.control('', {
      nonNullable: true,
      validators: AUTH_VALIDATORS.password,
    }),
  });

  constructor() {
    effect(() => {
      const user = this.session.user();
      if (user) this.profileForm.patchValue({name: user.name}, {emitEvent: false});
    });
  }

  protected saveProfile(): void {
    this.profileSaved.set(false);
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }

    this.savingProfile.set(true);
    this.usersApi
      .updateProfile({name: this.profileForm.getRawValue().name.trim()})
      .pipe(finalize(() => this.savingProfile.set(false)))
      .subscribe({
        next: (user) => {
          this.session.setUser(user);
          this.profileSaved.set(true);
        },
        error: (error: unknown) => this.errorPresenter.present(error),
      });
  }

  protected changePassword(): void {
    this.passwordChanged.set(false);
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    this.changingPassword.set(true);
    const {currentPassword, newPassword} = this.passwordForm.getRawValue();
    this.usersApi
      .changePassword({currentPassword, newPassword})
      .pipe(finalize(() => this.changingPassword.set(false)))
      .subscribe({
        next: () => {
          this.passwordForm.reset();
          this.passwordChanged.set(true);
        },
        error: (error: unknown) => this.errorPresenter.present(error),
      });
  }

  protected requestDelete(): void {
    if (this.deleteForm.invalid) {
      this.deleteForm.markAllAsTouched();
      return;
    }
    this.showDeleteConfirm.set(true);
  }

  protected cancelDelete(): void {
    this.showDeleteConfirm.set(false);
  }

  protected confirmDelete(): void {
    if (this.deleteForm.invalid) return;

    this.showDeleteConfirm.set(false);
    this.deletingAccount.set(true);
    this.usersApi
      .deleteUser({password: this.deleteForm.getRawValue().password})
      .pipe(finalize(() => this.deletingAccount.set(false)))
      .subscribe({
        next: () => {
          this.session.signOut();
          void this.router.navigateByUrl('/login');
        },
        error: (error: unknown) => this.errorPresenter.present(error),
      });
  }

  protected logout(): void {
    this.session.logout().subscribe({
      next: () => void this.router.navigateByUrl('/login'),
      error: (error: unknown) => {
        this.errorPresenter.present(error);
        void this.router.navigateByUrl('/login');
      },
    });
  }
}
