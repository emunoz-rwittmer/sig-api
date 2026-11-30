const { Router } = require('express');
const excelReports = require ('../../controllers/reports');
const desempenoDashboard = require('../../controllers/reports/desempenoDashboard.controller');
const authJwt = require('../../middlewares/auth.middleware');
const router = Router();

const DESEMPENO_DASHBOARD_ROLES = ['admin', 'psicologos', 'rrhh', 'gerencia_gps', 'gerencia_uio'];
const { guard } = require('../../middlewares/access.middleware');
const desempenoGuard = guard(['evaluations'], { reads: true, legacyRoles: DESEMPENO_DASHBOARD_ROLES });

/**
 * @openapi
 * /reports/order/{order_id}:
 *   get:
 *     summary: Generar el reporte Excel de una orden
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: order_id
 *         required: true
 *         schema:
 *           type: string
 *         description: ID de orden codificado (hashids)
 *     responses:
 *       200:
 *         description: Archivo Excel generado
 *         content:
 *           application/vnd.openxmlformats-officedocument.spreadsheetml.sheet:
 *             schema:
 *               type: string
 *               format: binary
 *       400:
 *         description: La orden no tiene items
 *       404:
 *         description: Orden no encontrada
 */
router.get('/order/:order_id', authJwt.verifyToken, excelReports.generateOrderExcel);

/**
 * @openapi
 * /reports/stockWarehouse:
 *   post:
 *     summary: Generar el reporte Excel de stock de una bodega
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [warehouseName, products]
 *             properties:
 *               warehouseName:
 *                 type: string
 *               products:
 *                 type: array
 *                 items:
 *                   type: object
 *     responses:
 *       200:
 *         description: Archivo Excel generado
 *         content:
 *           application/vnd.openxmlformats-officedocument.spreadsheetml.sheet:
 *             schema:
 *               type: string
 *               format: binary
 *       400:
 *         description: products es requerido
 */
router.post('/stockWarehouse', authJwt.verifyToken, excelReports.generateStockExcel);

/**
 * @openapi
 * /reports/transactions/stock/{stock_id}:
 *   get:
 *     summary: Generar el reporte Excel de transacciones de un stock
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: stock_id
 *         required: true
 *         schema:
 *           type: string
 *         description: ID de stock codificado (hashids)
 *     responses:
 *       200:
 *         description: Archivo Excel generado
 *         content:
 *           application/vnd.openxmlformats-officedocument.spreadsheetml.sheet:
 *             schema:
 *               type: string
 *               format: binary
 *       404:
 *         description: Stock no encontrado
 */
router.get('/transactions/stock/:stock_id', authJwt.verifyToken, excelReports.generateTransactionsExcel);

/**
 * @openapi
 * /reports/transactions/history:
 *   get:
 *     summary: Excel del historial de transacciones de inventario (hojas Resumen, Detalle y Por producto)
 *     description: Acepta los mismos filtros que GET /transactions/history, sin paginación.
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: from, schema: { type: string, format: date-time } }
 *       - { in: query, name: to, schema: { type: string, format: date-time } }
 *       - { in: query, name: movements, schema: { type: string } }
 *       - { in: query, name: warehouseId, schema: { type: string } }
 *       - { in: query, name: warehouseFromId, schema: { type: string } }
 *       - { in: query, name: warehouseToId, schema: { type: string } }
 *       - { in: query, name: userId, schema: { type: string } }
 *       - { in: query, name: productId, schema: { type: string } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: sortOrder, schema: { type: string, enum: [asc, desc] } }
 *     responses:
 *       200:
 *         description: Archivo Excel generado
 *         content:
 *           application/vnd.openxmlformats-officedocument.spreadsheetml.sheet:
 *             schema:
 *               type: string
 *               format: binary
 *       400:
 *         description: Filtro inválido o el resultado supera el tope de filas exportables
 */
router.get('/transactions/history', authJwt.verifyToken, excelReports.generateTransactionHistoryExcel);

/**
 * @openapi
 * /reports/evaluations/generalReport/{company_id}:
 *   get:
 *     summary: Generar el reporte Excel general de evaluaciones de una compañía
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: company_id
 *         required: true
 *         schema:
 *           type: string
 *         description: ID de compañía codificado (hashids)
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Archivo Excel generado
 *         content:
 *           application/vnd.openxmlformats-officedocument.spreadsheetml.sheet:
 *             schema:
 *               type: string
 *               format: binary
 *       400:
 *         description: No hay registros
 */
router.get('/evaluations/generalReport/:company_id', authJwt.verifyToken, excelReports.generateGeneralReportEvaluations);

/**
 * @openapi
 * /reports/evaluations/reportByEmployed:
 *   post:
 *     summary: Generar el reporte Excel de evaluaciones de un empleado
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [reportingEvaluationsByCrewState, dataForReport]
 *             properties:
 *               reportingEvaluationsByCrewState:
 *                 type: object
 *               dataForReport:
 *                 type: object
 *     responses:
 *       200:
 *         description: Archivo Excel generado
 *         content:
 *           application/vnd.openxmlformats-officedocument.spreadsheetml.sheet:
 *             schema:
 *               type: string
 *               format: binary
 *       400:
 *         description: dataForReport.averageReviews es requerido
 */
router.post('/evaluations/reportByEmployed', authJwt.verifyToken, excelReports.generatReportEvaluationsByEmployed);

/**
 * @openapi
 * /reports/comentCards/generateReport/{yacht_id}:
 *   get:
 *     summary: Generar el reporte Excel de comment cards de un yate
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: yacht_id
 *         required: true
 *         schema:
 *           type: string
 *         description: ID de yate codificado (hashids)
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Archivo Excel generado
 *         content:
 *           application/vnd.openxmlformats-officedocument.spreadsheetml.sheet:
 *             schema:
 *               type: string
 *               format: binary
 *       400:
 *         description: No hay registros
 */
router.get('/comentCards/generateReport/:yacht_id', authJwt.verifyToken, excelReports.generateReportComentCards);

/**
 * @openapi
 * /reports/desempeno/overview:
 *   get:
 *     summary: KPIs y tendencias mensuales de desempeño de tripulación por año
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: yate
 *         schema:
 *           type: string
 *         description: Nombre del yate para filtrar (opcional, sin filtro = todos)
 *     responses:
 *       200:
 *         description: KPIs por año, promedio por yate, últimas evaluaciones, top 5 evaluados mejor calificados y series mensuales de calificación/compliance
 *       403:
 *         description: Token no proporcionado o rol no autorizado
 */
router.get('/desempeno/overview', authJwt.verifyToken, desempenoGuard, desempenoDashboard.getDesempenoOverview);

/**
 * @openapi
 * /reports/desempeno/yates:
 *   get:
 *     summary: Promedio de calificación por yate y detalle mensual de un yate
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: yate
 *         schema:
 *           type: string
 *         description: Nombre del yate para filtrar los KPIs y series mensuales (opcional)
 *       - in: query
 *         name: anio
 *         schema:
 *           type: string
 *         description: Año para filtrar los KPIs, comparativas de flota (avgByYate/radar) y series mensuales (opcional)
 *     responses:
 *       200:
 *         description: Años disponibles y KPIs por año (según yate), promedio por yate, radar comparativo por competencia (top 6 más frecuentes) por yate — ambos acotados por año si se filtra —, KPIs y series mensuales acotados por yate y año
 *       403:
 *         description: Token no proporcionado o rol no autorizado
 */
router.get('/desempeno/yates', authJwt.verifyToken, desempenoGuard, desempenoDashboard.getDesempenoYates);

/**
 * @openapi
 * /reports/desempeno/personas:
 *   get:
 *     summary: KPIs, series mensuales y promedios por yate, calificación por evaluado y compliance por evaluador, con comentarios de texto libre
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: yate
 *         schema:
 *           type: string
 *       - in: query
 *         name: evaluado
 *         schema:
 *           type: string
 *       - in: query
 *         name: funcion
 *         schema:
 *           type: string
 *       - in: query
 *         name: area
 *         schema:
 *           type: string
 *       - in: query
 *         name: anio
 *         schema:
 *           type: integer
 *         description: Año para filtrar (opcional). Si se omite, los datos de distintos años se combinan en el mismo mes — se recomienda siempre pasar este filtro en producción.
 *       - in: query
 *         name: tipoEvaluacion
 *         schema:
 *           type: string
 *           enum: [liderazgo, administrativa]
 *         description: Filtra por el tipo de formulario de evaluación (Form.isAdministrative — false = liderazgo, true = administrativa/operaciones). Opcional; se omite = ambos tipos combinados.
 *       - in: query
 *         name: cumplimiento
 *         schema:
 *           type: string
 *           enum: [evaluador]
 *         description: Con `evaluador`, el cumplimiento (kpis, kpisByYear, porEvaluado, monthlyCompliance) se mide sobre las evaluaciones que la persona tenía que responder, no las que recibió. La calificación no cambia.
 *     responses:
 *       200:
 *         description: Años disponibles y kpisByYear (acotados por yate/función/área/tipoEvaluacion, nunca por año ni evaluado — tendencia año a año del conjunto seleccionado); porEvaluado/avgByYate/monthlyCalificacionByYate (ranking y comparativas, acotados también por año si se filtra, pero nunca por evaluado — el resto de personas/yates siguen visibles aunque haya una selección); kpis (con calificacionMax/calificacionMin), monthlyCalificacion/monthlyCompliance, porEvaluadorMensual/porEvaluadorTrimestre y comentarios de texto libre (estos sí acotados por evaluado — el "drill-down" del filtro completo; comentarios limitado a los 30 más recientes).
 *       403:
 *         description: Token no proporcionado o rol no autorizado
 */
router.get('/desempeno/personas', authJwt.verifyToken, desempenoGuard, desempenoDashboard.getDesempenoPersonas);

/**
 * @openapi
 * /reports/desempeno/preguntas:
 *   get:
 *     summary: Desglose de calificación por pregunta/competencia, con series mensuales generales y por función
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: evaluado
 *         schema:
 *           type: string
 *       - in: query
 *         name: funcion
 *         schema:
 *           type: string
 *       - in: query
 *         name: anio
 *         schema:
 *           type: integer
 *         description: Año para filtrar (opcional). porMes y porFuncionMes ya separan cada año en su propia fila, así que omitirlo no mezcla años.
 *       - in: query
 *         name: tipoEvaluacion
 *         schema:
 *           type: string
 *           enum: [liderazgo, administrativa, operativa]
 *         description: Solo las preguntas de ese tipo de formulario (opcional; mismo criterio que /personas).
 *     responses:
 *       200:
 *         description: Competencias + desglose mensual (porMes), desglose mensual por función (porFuncionMes) y por evaluador (porEvaluador)
 *       403:
 *         description: Token no proporcionado o rol no autorizado
 */
router.get('/desempeno/preguntas', authJwt.verifyToken, desempenoGuard, desempenoDashboard.getDesempenoPreguntas);

/**
 * @openapi
 * /reports/desempeno/colaborador:
 *   get:
 *     summary: Resumen de un colaborador para Seguimiento (promedio por pregunta/competencia, fortaleza/oportunidad, historial de evaluaciones)
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: evaluado
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: anio
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Promedio por pregunta/competencia, fortaleza/oportunidad de mejora e historial de evaluaciones individuales
 *       403:
 *         description: Token no proporcionado o rol no autorizado
 */
router.get('/desempeno/colaborador', authJwt.verifyToken, desempenoGuard, desempenoDashboard.getDesempenoColaborador);

// Cumplimiento del bono de desempeño (criterios en bonoDesempeno.services.js).
router.get('/bono-desempeno', authJwt.verifyToken, desempenoGuard, desempenoDashboard.getBonoCumplimiento);
router.get('/bono-desempeno/excel', authJwt.verifyToken, desempenoGuard, excelReports.generateBonoExcel);
/**
 * @openapi
 * /reports/bono-desempeno/incidentes:
 *   get:
 *     summary: Memos e incumplimientos de reglamento de un año, con persona, cargo, quién lo registró y cuándo
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: anio
 *         schema:
 *           type: integer
 *         description: Año de la fecha del memo (por defecto el actual).
 *     responses:
 *       200:
 *         description: Lista ordenada del más reciente al más antiguo
 */
router.get('/bono-desempeno/incidentes', authJwt.verifyToken, desempenoGuard, desempenoDashboard.listBonoIncidents);
router.post('/bono-desempeno/incidentes', authJwt.verifyToken, desempenoGuard, desempenoDashboard.createBonoIncident);
router.delete('/bono-desempeno/incidentes/:id', authJwt.verifyToken, desempenoGuard, desempenoDashboard.deleteBonoIncident);

module.exports = router;
