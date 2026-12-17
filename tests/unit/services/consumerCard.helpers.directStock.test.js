jest.mock('../../../src/models/operations/inventory/product.models', () => ({}));
jest.mock('../../../src/models/operations/inventory/stock.models', () => ({ findOne: jest.fn() }));
jest.mock('../../../src/models/operations/inventory/transaction.models', () => ({ create: jest.fn() }));
jest.mock('../../../src/utils/database', () => ({}));

const Stock = require('../../../src/models/operations/inventory/stock.models');
const Transaction = require('../../../src/models/operations/inventory/transaction.models');
const { deductDirectStock } = require('../../../src/services/bar/consumerCard.helpers');

describe('deductDirectStock', () => {
    const tx = { LOCK: { UPDATE: 'UPDATE' } };

    beforeEach(() => jest.clearAllMocks());

    it('un servicio sin producto de bodega (descorche) no toca inventario', async () => {
        await deductDirectStock(99, { id: 8, productId: null }, { quantity: 1 }, 3, 'C-1', tx);

        expect(Stock.findOne).not.toHaveBeenCalled();
        expect(Transaction.create).not.toHaveBeenCalled();
    });

    it('un producto con bodega descuenta su stock y registra el movimiento', async () => {
        const stock = { quantity: 5, save: jest.fn() };
        Stock.findOne.mockResolvedValue(stock);

        await deductDirectStock(99, { id: 5, productId: 40 }, { quantity: 2 }, 3, 'C-1', tx);

        expect(stock.quantity).toBe(3);
        expect(stock.save).toHaveBeenCalled();
        expect(Transaction.create).toHaveBeenCalledWith(
            expect.objectContaining({ productId: 40, quantity: 2, type: 'BAR_CONSUMPTION' }),
            expect.anything(),
        );
    });

    it('un producto con bodega sin stock sigue fallando', async () => {
        Stock.findOne.mockResolvedValue(null);

        await expect(deductDirectStock(99, { id: 5, productId: 40 }, { quantity: 1 }, 3, 'C-1', tx))
            .rejects.toThrow('Stock not found');
    });
});
