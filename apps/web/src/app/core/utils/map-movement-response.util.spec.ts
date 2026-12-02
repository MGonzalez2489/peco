import {AccountTypeEnum, CategoryApplyTypeEnum, MovementTypeEnum} from '@peco/enums';
import {mapMovementResponse} from './map-movement-response.util';

describe('mapMovementResponse', () => {
  it('maps public ids, nulls and server flags to the web model', () => {
    const movement = mapMovementResponse({
      publicId: 'm-1',
      type: MovementTypeEnum.EXPENSE.toString(),
      amount: 1200,
      date: '2026-12-01T12:00:00.000Z',
      note: null,
      account: {
        publicId: 'a-1',
        name: 'Cash',
        type: AccountTypeEnum.CASH.toString(),
        color: null,
        icon: null,
      },
      targetAccount: null,
      category: {
        publicId: 'c-1',
        name: 'food',
        displayName: 'Food',
        color: '#fff',
        icon: 'utensils',
        applyType: CategoryApplyTypeEnum.EXPENSE.toString(),
      },
      isReversal: false,
      isReversed: true,
      reversalOfPublicId: null,
      replacesPublicId: null,
      isCanceled: false,
      scheduledTransactionPublicId: null,
      version: 3,
      createdAt: '2026-12-01T12:00:00.000Z',
      updatedAt: '2026-12-01T12:00:00.000Z',
    });

    expect(movement).toMatchObject({
      id: 'm-1',
      accountId: 'a-1',
      categoryId: 'c-1',
      note: undefined,
      targetAccountId: undefined,
      isReversed: true,
      version: 3,
    });
  });
});
