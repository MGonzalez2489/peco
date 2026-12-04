import {ChangeDetectionStrategy, Component, computed, effect, inject, signal} from '@angular/core';
import {Movement} from '@core/models';
import {GlobalPeriodStore} from '@core/stores/global-period.store';
import {MovementsStore} from '@core/stores/movements.store';
import {ReportsStore} from '@core/stores/reports.store';
import {UserPreferencesStore} from '@core/stores/user-preferences.store';
import {calculateMovementTotals, toPeriod} from '@core/utils';
import {AppIconComponent, ConfirmModalComponent, MovementListComponent} from '@shared/components';
import {PrivacyCurrencyPipe} from '@shared/pipes/privacy-currency.pipe';
import {FiltroMovimientosModalComponent} from './components/filtro-movimientos-modal/filtro-movimientos-modal.component';
import {MovementDetailModalComponent} from './components/movement-detail-modal/movement-detail-modal.component';
import {MovementFormModalComponent} from './components/movement-form-modal.component';
import {MovementsProgressionChartComponent} from './components/movements-progression-chart/movements-progression-chart.component';

@Component({
  selector: 'app-movements',
  imports: [
    PrivacyCurrencyPipe,
    MovementListComponent,
    MovementDetailModalComponent,
    MovementFormModalComponent,
    FiltroMovimientosModalComponent,
    MovementsProgressionChartComponent,
    AppIconComponent,
    ConfirmModalComponent,
  ],
  templateUrl: './movements.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MovementsComponent {
  readonly movementsStore = inject(MovementsStore);
  private readonly globalPeriodStore = inject(GlobalPeriodStore);
  private readonly reportsStore = inject(ReportsStore);
  private readonly userPreferencesStore = inject(UserPreferencesStore);

  readonly selectedMovement = signal<Movement | null>(null);
  readonly isMovementDetailOpen = signal(false);
  readonly filtersOpen = signal(false);
  readonly isEditFormOpen = signal(false);
  readonly editingMovement = signal<Movement | null>(null);
  readonly movementToDelete = signal<Movement | null>(null);

  readonly selectedPeriodKey = this.globalPeriodStore.selectedPeriodKey;
  readonly selectedPeriod = computed(() => {
    const [year, month] = this.selectedPeriodKey().split('-').map(Number);
    return {year, month};
  });
  readonly isPastPeriod = computed(() => this.selectedPeriodKey() < toPeriod(new Date()));

  readonly reportProgressionPoints = computed(() => {
    const report = this.reportsStore.movementProgression();
    return report?.period === this.selectedPeriodKey()
      ? this.reportsStore.movementProgressionPoints()
      : null;
  });

  readonly filteredMovements = this.movementsStore.filteredMovements;
  readonly filteredTotals = computed(() =>
    calculateMovementTotals(this.movementsStore.filteredMovements()),
  );
  readonly activeFilterCount = this.movementsStore.activeFilterCount;

  constructor() {
    effect(() => {
      const period = this.selectedPeriodKey();
      this.movementsStore.filters();
      this.movementsStore.loadMovementsForPeriod(period);
    });

    effect(() => {
      const period = this.selectedPeriodKey();
      const excludeReversals = this.userPreferencesStore.hideReversal();
      this.reportsStore.loadMovementsProgression(period, excludeReversals);
    });
  }

  openMovementDetail(movement: Movement): void {
    this.selectedMovement.set(movement);
    this.isMovementDetailOpen.set(true);
  }

  closeMovementDetail(): void {
    this.isMovementDetailOpen.set(false);
  }

  openEditMovement(movement: Movement): void {
    this.isMovementDetailOpen.set(false);
    this.selectedMovement.set(null);
    this.editingMovement.set(movement);
    this.isEditFormOpen.set(true);
  }

  closeEditMovement(): void {
    this.isEditFormOpen.set(false);
    this.editingMovement.set(null);
  }

  requestDeleteMovement(movement: Movement): void {
    if (this.isPastPeriod()) return;
    this.movementToDelete.set(movement);
  }

  confirmDeleteMovement(): void {
    const movement = this.movementToDelete();
    if (!movement) return;
    this.movementsStore.deleteMovement(movement.id).subscribe((deleted) => {
      if (!deleted) return;
      this.movementToDelete.set(null);
      this.isMovementDetailOpen.set(false);
      this.selectedMovement.set(null);
    });
  }

  cancelDeleteMovement(): void {
    this.movementToDelete.set(null);
  }
}
