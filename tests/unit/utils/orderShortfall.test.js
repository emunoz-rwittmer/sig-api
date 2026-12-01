const { itemShortfall, itemStatus } = require('../../../src/utils/orderShortfall');

const item = (originalQuantity, quantity, undeliveredQuantity) => ({ originalQuantity, quantity, undeliveredQuantity });

describe('itemShortfall / itemStatus', () => {
    it('recibido parcial deja faltante y estado parcial', () => {
        expect(itemShortfall(item(10, 8, 0))).toBe(2);
        expect(itemStatus(item(10, 8, 0))).toBe('parcial');
    });

    it('lo no entregado cierra el faltante', () => {
        expect(itemShortfall(item(10, 8, 2))).toBe(0);
        expect(itemStatus(item(10, 8, 2))).toBe('ingresado');
    });

    it('un sobrante no genera faltante negativo', () => {
        expect(itemShortfall(item(10, 12, 0))).toBe(0);
        expect(itemStatus(item(10, 12, 0))).toBe('ingresado');
    });

    it('sin cantidad original no hay faltante (pedidos viejos)', () => {
        expect(itemShortfall(item(null, 5, 0))).toBe(0);
        expect(itemShortfall(item(undefined, 5, undefined))).toBe(0);
    });
});
