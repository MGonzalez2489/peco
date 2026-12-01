import {ComponentFixture, TestBed} from '@angular/core/testing';
import {FormGroup} from '@angular/forms';
import {ACCOUNT_TYPE_MAP} from '@core/constants/account-type-map.constant';
import {provideAppIcons} from '@core/icons/app-icons.provider';
import {Account} from '@core/models';
import {AccountsStore} from '@core/stores/accounts.store';
import {AccountType} from '@core/types';
import {of} from 'rxjs';
import {AccountFormModalComponent} from './account-form-modal.component';

const buildAccount = (overrides: Partial<Account> = {}): Account => ({
  id: 'account-1',
  name: 'Cuenta',
  currentBalance: 0,
  type: 'CASH',
  includeInTotal: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  version: 0,
  ...overrides,
});

describe('AccountFormModalComponent', () => {
  let fixture: ComponentFixture<AccountFormModalComponent>;
  let createAccount: ReturnType<typeof vi.fn>;
  let updateAccount: ReturnType<typeof vi.fn>;

  const native = (): HTMLElement => fixture.nativeElement as HTMLElement;

  const open = async (account: Account | null = null): Promise<void> => {
    fixture.componentRef.setInput('account', account);
    fixture.componentRef.setInput('isOpen', true);
    TestBed.flushEffects();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const setText = (selector: string, value: string): void => {
    const input = native().querySelector<HTMLInputElement>(selector);
    if (!input) throw new Error(`${selector} must be rendered`);

    input.value = value;
    input.dispatchEvent(new Event('input', {bubbles: true}));
    fixture.detectChanges();
  };

  const selectType = (value: AccountType): void => {
    const trigger = native().querySelector<HTMLButtonElement>('#cat-type');
    if (!trigger) throw new Error('type select must be rendered');

    trigger.click();
    fixture.detectChanges();

    const expectedLabel = ACCOUNT_TYPE_MAP[value].name;
    const options = Array.from(native().querySelectorAll<HTMLLIElement>('[role="option"]'));
    const option = options.find((item) => item.textContent?.includes(expectedLabel));
    if (!option) throw new Error(`type option "${expectedLabel}" must be rendered`);

    option.click();
    fixture.detectChanges();
  };

  const submit = (): void => {
    const button = native().querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!button) throw new Error('submit button must be rendered');

    button.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    createAccount = vi.fn(
      (dto: Parameters<InstanceType<typeof AccountsStore>['createAccount']>[0]) =>
        of(buildAccount({name: dto.name, type: dto.type, currentBalance: dto.initialBalance})),
    );
    updateAccount = vi.fn((id: string, changes: Record<string, unknown>) =>
      of(buildAccount({id, ...changes})),
    );

    TestBed.configureTestingModule({
      imports: [AccountFormModalComponent],
      providers: [
        provideAppIcons(),
        {provide: AccountsStore, useValue: {createAccount, updateAccount}},
      ],
    });

    fixture = TestBed.createComponent(AccountFormModalComponent);
    fixture.detectChanges();
  });

  it('submits a negative initial balance in integer cents for credit accounts', async () => {
    await open();
    setText('#cat-name', 'Tarjeta de crédito');
    selectType('CREDIT');
    setText('#cat-balance', '-1500');
    setText('#cat-credit-limit', '15000');
    submit();

    expect(createAccount).toHaveBeenCalledTimes(1);
    expect(createAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Tarjeta de crédito',
        type: 'CREDIT',
        initialBalance: -150000,
        creditLimit: 1500000,
        targetGoal: undefined,
      }),
    );
  });

  it('does not submit an invalid credit account without a credit limit', async () => {
    await open();
    setText('#cat-name', 'Tarjeta de crédito');
    selectType('CREDIT');
    setText('#cat-balance', '-1500');
    submit();

    expect(createAccount).not.toHaveBeenCalled();
    expect(native().querySelector('#cat-credit-limit')?.classList).toContain('border-rose-400');
  });

  it('submits a savings goal in integer cents and hides the credit limit', async () => {
    await open();
    setText('#cat-name', 'Cuenta de ahorro');
    selectType('SAVINGS');
    setText('#cat-balance', '500');
    setText('#cat-goal', '2000');

    expect(native().querySelector('#cat-credit-limit')).toBeNull();
    expect(native().querySelector('#cat-goal')).not.toBeNull();

    submit();

    expect(createAccount).toHaveBeenCalledWith(
      expect.objectContaining({targetGoal: 200000, creditLimit: undefined}),
    );
  });

  it('prefills the credit limit when editing a credit account', async () => {
    const account = buildAccount({
      id: 'credit-1',
      name: 'Tarjeta de crédito',
      type: 'CREDIT',
      currentBalance: -50000,
      creditLimit: 1200000,
      version: 3,
    });

    await open(account);

    const input = native().querySelector<HTMLInputElement>('#cat-credit-limit');
    expect(input?.value).toContain('12,000.00');

    const form = (fixture.componentInstance as unknown as {form: FormGroup}).form;
    expect(form.controls['creditLimit'].value).toBe(12000);
  });

  it('keeps the balance read-only and sends only metadata plus version when editing', async () => {
    const account = buildAccount({
      id: 'savings-1',
      name: 'Ahorro',
      type: 'SAVINGS',
      currentBalance: 100000,
      version: 4,
    });

    await open(account);

    const balance = native().querySelector<HTMLInputElement>('#cat-balance');
    expect(balance?.disabled).toBe(true);
    expect(native().textContent).toContain(
      'El saldo se actualiza al registrar movimientos; no se puede editar desde aquí.',
    );

    setText('#cat-name', 'Vacaciones');
    submit();

    expect(updateAccount).toHaveBeenCalledTimes(1);
    const [id, changes] = updateAccount.mock.calls[0] as [string, Record<string, unknown>];
    expect(id).toBe(account.id);
    expect(changes).toMatchObject({name: 'Vacaciones', version: 4});
    expect(changes).not.toHaveProperty('currentBalance');
    expect(createAccount).not.toHaveBeenCalled();
  });

  it('keeps the typed negative value so the rule can be explained', async () => {
    await open();
    setText('#cat-name', 'Cuenta de débito');
    selectType('DEBIT');
    setText('#cat-balance', '-100');

    const form = (fixture.componentInstance as unknown as {form: FormGroup}).form;
    expect(form.controls['initialBalance'].value).toBe(-100);
    expect(form.controls['initialBalance'].hasError('negativeBalance')).toBe(true);
  });

  it('rejects a negative balance for non-credit accounts', async () => {
    await open();
    setText('#cat-name', 'Cuenta de débito');
    selectType('DEBIT');

    const form = (fixture.componentInstance as unknown as {form: FormGroup}).form;
    form.controls['initialBalance'].setValue(-100);
    form.controls['initialBalance'].markAsTouched();
    fixture.detectChanges();

    expect(form.controls['initialBalance'].hasError('negativeBalance')).toBe(true);
    expect(native().textContent).toContain(
      'Solo las tarjetas de crédito pueden registrar un saldo inicial negativo',
    );

    submit();
    expect(createAccount).not.toHaveBeenCalled();
  });

  it('selects the whole amount when the balance input receives focus', async () => {
    await open();

    const input = native().querySelector<HTMLInputElement>('#cat-balance');
    if (!input) throw new Error('balance input must be rendered');

    input.dispatchEvent(new FocusEvent('focus', {bubbles: true}));

    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
  });

  it('defaults an empty amount back to 0 on blur', async () => {
    await open();

    const input = native().querySelector<HTMLInputElement>('#cat-balance');
    const nameInput = native().querySelector<HTMLInputElement>('#cat-name');
    if (!input || !nameInput) throw new Error('balance and name inputs must be rendered');

    setText('#cat-balance', '');
    input.focus();
    nameInput.focus();

    expect(input.value).toBe('0.00');
  });

  it('starts with a zero balance and focuses the name field when opened', async () => {
    await open();

    const form = (fixture.componentInstance as unknown as {form: FormGroup}).form;
    expect(form.controls['initialBalance'].value).toBe(0);

    const nameInput = native().querySelector<HTMLInputElement>('#cat-name');
    if (!nameInput) throw new Error('name input must be rendered');

    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(document.activeElement).toBe(nameInput);
  });

  it('submits an excluded-from-total account through the store', async () => {
    await open();
    setText('#cat-name', 'Fondo de emergencia');
    setText('#cat-balance', '100');

    const switches = native().querySelectorAll<HTMLButtonElement>('button[role="switch"]');
    const includeSwitch = Array.from(switches).find((button) =>
      button.textContent?.includes('Incluir en el saldo disponible'),
    );
    if (!includeSwitch) throw new Error('include in total switch must be rendered');

    includeSwitch.click();
    fixture.detectChanges();
    expect(includeSwitch.getAttribute('aria-checked')).toBe('false');

    submit();

    expect(createAccount).toHaveBeenCalledWith(
      expect.objectContaining({name: 'Fondo de emergencia', includeInTotal: false}),
    );
  });
});
