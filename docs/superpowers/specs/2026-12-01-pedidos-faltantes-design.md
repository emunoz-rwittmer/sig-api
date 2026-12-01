# Pedidos: ingresos parciales, faltantes y novedades

## Por qué
El proveedor suele entregar menos de lo pedido. Hoy cada ítem se ingresa una sola vez y "Finalizar proceso"
exige que no quede nada en espera, así que el pedido queda abierto esperando los faltantes. Se quiere cerrar
el pedido con las diferencias registradas, avisar por correo con un PDF y poder completar o dar de baja los
faltantes después.

## Objetivos
- Ingresar un ítem en varias entregas (parciales).
- Finalizar el pedido aunque haya faltantes.
- Si al finalizar hay faltantes: correo con PDF de novedades al responsable del pedido, cc Edwin y Belén.
- Botón "Novedades" en el pedido: ver los faltantes y descargar el mismo PDF.
- Después de finalizar: "Ingresar faltante" o "Marcar no entregado" por ítem.
- Lo no entregado queda registrado (no se modifica la cantidad pedida) para el historial con el proveedor.

## No objetivos
- Tabla nueva de entregas: el detalle por entrega ya vive en `Transactions` (fecha, usuario, cantidad).
- Reenviar correo cuando se resuelven faltantes.
- Notas/motivo por "no entregado".

## Enfoques
- **A (elegido): dos columnas en `order_items`.** `quantity` = recibido acumulado, nueva `undelivered_quantity`.
  Menos código, sin migrar datos.
- B: tabla de entregas por ítem. Más historial dentro del pedido pero duplica las transacciones de bodega.

## Diseño
**Datos.** `order_items.undelivered_quantity INT NOT NULL DEFAULT 0` (migración SQL manual, como las demás).
`faltante = originalQuantity − quantity − undeliveredQuantity` (mínimo 0). Si `originalQuantity` es null se usa `quantity`.

**Estados de ítem.** `en espera` (nada recibido) → `parcial` (recibido, faltante > 0) → `ingresado` (faltante 0,
contando lo no entregado).

**Ingreso (`productEntryInWarehouse`).**
- Primer ingreso (`en espera`): `quantity` = lo ingresado (corrige el bug actual: hoy no se guardaba lo recibido).
- Siguientes ingresos: `quantity += ingresado`.
- `referenceId` = `ORDER_ITEM_{id}` el primero, `ORDER_ITEM_{id}_{n}` los siguientes (n = nº de transacciones previas + 1).
- Estado recalculado con la fórmula de faltante.
- Si el pedido está `Distribuido` y entra un faltante, vuelve a `Procesado` (queda algo por despachar).

**Marcar no entregado.** `PUT /orders/items/:item_id/undelivered` → `undeliveredQuantity += faltante`, estado `ingresado`.
Permiso `inventory.orders` `process`.

**Finalizar.** Ya no bloquea por `parcial`; sí sigue bloqueando por ítems `en espera` (nunca tocados): el usuario
debe ingresarlos o marcarlos no entregados. Al pasar a `Procesado`, si hay ítems con faltante, el API envía el correo con el PDF.

**Novedades.** `GET /orders/:order_id/novelties-pdf` devuelve el PDF (pdfkit): cabecera del pedido (empresa, nombre,
guía, fecha, responsable), tabla SKU / producto / pedido / recibido / no entregado / faltante, totales. Incluye ítems
con faltante > 0 o no entregado > 0. El mismo generador se usa para el adjunto del correo.
En el front, botón "Novedades" (visible si hay novedades) abre un modal con la tabla y "Descargar PDF".

**Front (`ProcessOrder.jsx`).** Filtro y badge para `parcial`; la cantidad editable por defecto es el faltante;
acciones "Ingresar" / "Marcar no entregado" disponibles en ítems con faltante aunque el pedido esté `Procesado`.
`dispatch-summary` cuenta como ingresado todo ítem que no esté `en espera`.

## Decisiones mías (revisables)
- Ítems nunca tocados siguen bloqueando el cierre, para no cerrar pedidos por descuido.
- El PDF se genera en el API (no jsPDF) porque el correo lo necesita del lado servidor.
- `inventoryCleanup.js` no se toca: un pedido con parciales no se auto-procesa.
