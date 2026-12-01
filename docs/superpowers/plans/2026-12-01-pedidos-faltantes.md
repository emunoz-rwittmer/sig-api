# Pedidos: parciales, faltantes y novedades — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ingresar ítems de pedido en varias entregas, cerrar con faltantes, marcar no entregado, y avisar por correo con PDF de novedades.

**Architecture:** Nueva columna `order_items.undelivered_quantity`; `quantity` = recibido acumulado. Una función pura `itemShortfall` decide faltante/estado. PDF con pdfkit en el API, usado por endpoint y por el correo. Front: `ProcessOrder.jsx` + modal de novedades.

**Tech Stack:** Express + Sequelize (MySQL), jest + supertest, pdfkit, SendGrid; React + antd + RTK, vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-pedidos-faltantes-design.md`

## Global Constraints
- Ramas `feat/pedidos-faltantes` en interno-api e interno-react, base `trunk`.
- Estados de ítem exactos: `en espera`, `parcial`, `ingresado`.
- `referenceId`: `ORDER_ITEM_{id}` el primero, `ORDER_ITEM_{id}_{n}` los siguientes.
- Correo: to = email del responsable (Staff `userId`), cc = `RECIPIENTS.edwin`, `RECIPIENTS.belen`.
- jest del API siempre en comando propio, sin `DB_NAME` exportado, con `--testTimeout=120000` (borra la base de `DB_NAME`).

## Review Focus
- Doble clic en "Ingresar" sobre un ítem completo → 400, stock intacto (test existente de duplicado se conserva).
- Ingreso posterior mayor al faltante → 400 (el sobrante solo se acepta en el primer ingreso).
- `originalQuantity` null (pedidos viejos) → faltante 0, nunca NaN.
- Fallo de SendGrid/PDF al finalizar → el pedido igual queda `Procesado` (correo fire-and-forget con catch).
- Pedido `Distribuido` que recibe un faltante → vuelve a `Procesado`.

---

### Task 1: Columna + regla de faltante

**Files:**
- Create: `docs/superpowers/specs/2026-12-01-order-items-undelivered-migration.sql`
- Modify: `src/models/operations/orders/orderItems.models.js`
- Create: `src/utils/orderShortfall.js`, Test: `tests/unit/utils/orderShortfall.test.js`

**Interfaces:**
- Produces: `itemShortfall(item) -> number` (≥0; `originalQuantity ?? quantity` − `quantity` − `undeliveredQuantity`); `itemStatus(item) -> 'parcial'|'ingresado'` (para ítems ya recibidos). Modelo: `undeliveredQuantity` INTEGER NOT NULL default 0, field `undelivered_quantity`.

- [ ] SQL: `ALTER TABLE order_items ADD COLUMN undelivered_quantity INT NOT NULL DEFAULT 0;`
- [ ] Tests: `{original:10, qty:8, und:0}`→2/parcial; `{10,8,2}`→0/ingresado; `{10,12,0}`→0/ingresado; `{null,5,0}`→0.
- [ ] Implementar, `npx jest tests/unit/utils/orderShortfall.test.js` PASS, commit.

### Task 2: Ingresos parciales

**Files:**
- Modify: `src/controllers/operations/inventory/transactions.controller.js:57` (referenceId sale del servicio)
- Modify: `src/services/operations/inventory/transactions.services.js:14-130`
- Test: `tests/domain/operations-inventory-transactions/transactions.test.js`

**Interfaces:** Consumes Task 1. Servicio: con `orderItem` bloqueado, si `en espera` → `quantity = ingresado`; si `parcial` → exige `ingresado <= itemShortfall` (si no, AppError 400) y `quantity += ingresado`; si `ingresado` → AppError 400 `'El ítem ya está ingresado completo'`. `referenceId` = `ORDER_ITEM_{id}` + (`_${count+1}` si ya hay transacciones con ese prefijo). Estado = `itemStatus`. Si el pedido está `Distribuido` → `Procesado`. Leer el orderItem antes de tocar stock.

- [ ] Tests: ingreso 6 de 10 → item `parcial`, quantity 6; segundo ingreso 4 → `ingresado`, quantity 10, dos transacciones (`ORDER_ITEM_{id}`, `ORDER_ITEM_{id}_2`); segundo ingreso 5 con faltante 4 → 400 y stock igual; test de duplicado existente (5 de 10 dos veces) pasa a: primer 200, segundo 200 y `ingresado`, tercero 400 con stock igual. Pedido `Distribuido` + ingreso faltante → `Procesado`.
- [ ] Implementar, correr la suite de transacciones PASS, commit.

### Task 3: Marcar no entregado + finalizar + dispatch-summary

**Files:**
- Modify: `src/services/operations/orders/orders.services.js`, `src/controllers/operations/orders/orders.controller.js`, `src/routes/operations/orders/order.routes.js`
- Test: `tests/domain/operations-orders/orders.test.js`

**Interfaces:** Produces `PUT /api/orders/items/:item_id/undelivered` (permiso `[ORDERS,'process']`) → `undeliveredQuantity += itemShortfall`, status `ingresado`; 400 si faltante 0. `getOrderById` agrega `undeliveredQuantity` a attributes. `getDispatchSummary`: cuenta entered si `status !== 'en espera'`. `updateOrder`: si `data.status === 'Procesado'` y algún ítem tiene faltante → `sendEmailOrderNovelties(orderId)` (Task 4) sin await, con catch.

- [ ] Tests: undelivered 6/10 → und 4, `ingresado`; sobre ítem completo → 400; sin JWT 403; summary cuenta ítem `parcial`; finalizar con faltante llama al mock `sendEmailOrderNovelties` una vez, sin faltante no lo llama.
- [ ] Implementar (mock de mailer ya existe en el test: agregar la función), PASS, commit.

### Task 4: PDF de novedades + correo

**Files:**
- Create: `src/services/operations/orders/orderNoveltiesPDF.js`
- Modify: `src/mails/mailOrder.js` (`htmlOrderNovelties(order)`), `src/mails/mailer.js` (`sendEmailOrderNovelties`), controller/routes de orders (`GET /:order_id/novelties-pdf`)
- Test: `tests/domain/operations-orders/orders.test.js`

**Interfaces:** `buildOrderNoveltiesPDF(orderId) -> Promise<{ buffer: Buffer, order, rows }>`; rows = ítems con faltante > 0 o no entregado > 0: sku, producto, pedido, recibido, no entregado, faltante. PDF A4 pdfkit al estilo de `passengerInvoicePDF.services.js` (colores de marca, cabecera con empresa, pedido, guía, fecha, responsable; tabla con filas alternadas; totales). Endpoint responde `application/pdf`, 404 si no existe el pedido. `sendEmailOrderNovelties(orderId)` arma buffer, to responsable, cc edwin+belen, asunto `Pedido {name}: novedades de recepción`, adjunto `Novedades_{name}.pdf` (base64).

- [ ] Tests: GET novelties-pdf → 200, content-type pdf, body empieza con `%PDF`; pedido inexistente → 404.
- [ ] Implementar, PASS, commit. Generar un PDF de ejemplo y revisarlo visualmente.

### Task 5: Front — ProcessOrder + Novedades

**Files (interno-react):**
- Modify: `src/store/slices/operations/inventory/orders.slice.jsx` (`markUndeliveredThunk`, `downloadNoveltiesPdfThunk` o fetch blob directo)
- Modify: `src/containers/operations/inventary/orders/ProcessOrder.jsx`
- Create: `src/containers/operations/inventary/orders/orderShortfall.js` + `.test.js` (misma regla que Task 1)
- Create: `src/containers/operations/inventary/orders/components/NoveltiesModal.jsx`

**Interfaces:** Consumes endpoints de Tasks 2-4.
- Ítem `en espera`: igual que hoy. Ítem `parcial` (aunque el pedido esté `Procesado`): cantidad editable con valor inicial = faltante, botones "Ingresar faltante" y "Marcar no entregado" (Swal de confirmación). Tras cada acción: `getOrderThunk` (no ocultar filas para parciales).
- Finalizar: bloquea solo por `en espera`; si hay faltantes, el Swal lo avisa ("Se enviará un correo con N novedades").
- Badge/filtro `parcial` (variant `warning`), texto fila "Faltan X · no entregado Y".
- Botón "Novedades (N)" en PageHeader si N>0 → `NoveltiesModal` con tabla y "Descargar PDF".

- [ ] Tests vitest de `orderShortfall`; `npx vitest run` PASS; `npx eslint` de archivos tocados; `npm run build` OK.
- [ ] Probar en navegador contra API local de pruebas (puerto 5631, front 5199), commit.

### Task 6: Cierre
- [ ] `graphify update .` en ambos repos; push, PRs a `trunk` (el usuario mergea); recordar correr el SQL en producción antes del deploy del API.
