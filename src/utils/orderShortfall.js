// Faltante de un ítem de pedido: lo pedido menos lo recibido y lo marcado como no entregado.
// Sin cantidad original (pedidos viejos) se toma lo recibido, o sea sin faltante.
const itemShortfall = (item) => {
    const received = Number(item.quantity) || 0;
    const ordered = item.originalQuantity == null ? received : Number(item.originalQuantity) || 0;
    return Math.max(ordered - received - (Number(item.undeliveredQuantity) || 0), 0);
};

// Estado de un ítem que ya tuvo al menos un ingreso.
const itemStatus = (item) => (itemShortfall(item) > 0 ? 'parcial' : 'ingresado');

module.exports = { itemShortfall, itemStatus };
