const { Router } = require('express');
const HrSurveyController = require('../../controllers/rrhh/hrSurveys.controller');
const HrSurveyResponseController = require('../../controllers/rrhh/hrSurveyResponses.controller');
const { uploadHrSurveyQuestionsMatrix } = require('../../utils/uploadConfiguration');

const router = Router();
const { guard, requireAccess } = require('../../middlewares/access.middleware');
const { GERENCIA } = require('../../utils/accessCatalog');

const requireRRHH = guard(['rrhh.surveys'], { reads: true, legacyRoles: ['admin', 'rrhh', 'psicologos'] });
// Gerencia solo lee: el listado y los resultados (sin crear, editar ni reiniciar).
const requireList = requireAccess([['rrhh.surveys', 'view']], ['admin', 'rrhh', 'psicologos', ...GERENCIA]);
// Ver resultados y reiniciar respuestas es un permiso aparte: no lo tenía todo el que gestiona encuestas.
// Psicología ve los resultados pero no reinicia respuestas (borra datos).
const requireResults = requireAccess([['rrhh.surveys', 'results']], ['admin', 'rrhh', 'psicologos', ...GERENCIA]);
const requireReset = requireAccess([['rrhh.surveys', 'results']], ['admin', 'rrhh']);

// Las rutas fijas (/questions/*, y luego /me y /:survey_id/results) van antes de /:survey_id.

/**
 * @openapi
 * /hr-surveys/questions/template:
 *   get:
 *     summary: Descargar la matriz de Excel para cargar preguntas de una encuesta
 *     tags: [HrSurveys]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Archivo .xlsx con encabezados, ejemplos e instrucciones
 */
router.get('/questions/template', requireRRHH, HrSurveyController.downloadQuestionsTemplate);

/**
 * @openapi
 * /hr-surveys/questions/import:
 *   post:
 *     summary: Leer una matriz de Excel y devolver sus preguntas (no guarda nada)
 *     tags: [HrSurveys]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: "{ questions: [{ statement, type, required, scaleMin, scaleMax, options }], errors: [{ row, message }] }"
 *       400:
 *         description: Archivo faltante, ilegible o sin preguntas
 */
router.post('/questions/import', requireRRHH, uploadHrSurveyQuestionsMatrix, HrSurveyController.importQuestions);

/**
 * @openapi
 * /hr-surveys/me:
 *   get:
 *     summary: Listar las encuestas del colaborador autenticado (asignadas a su cargo o ya respondidas)
 *     tags: [HrSurveys]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Lista de encuestas (id, name, description, startsAt, endsAt, status, answered)
 */
// Portal del colaborador: sin guardia de rol (solo verifyToken, aplicado al montar).
router.get('/me', HrSurveyResponseController.listMine);

/**
 * @openapi
 * /hr-surveys/me/{survey_id}:
 *   get:
 *     summary: Obtener una encuesta para responderla (las opciones no incluyen puntaje)
 *     tags: [HrSurveys]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: survey_id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Encuesta con sus preguntas y el indicador answered
 *       404:
 *         description: Encuesta no visible para el colaborador
 */
router.get('/me/:survey_id', HrSurveyResponseController.getMineDetail);

/**
 * @openapi
 * /hr-surveys/me/{survey_id}/responses:
 *   post:
 *     summary: Enviar la respuesta anónima del colaborador
 *     tags: [HrSurveys]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: survey_id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [answers]
 *             properties:
 *               answers:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     questionId: { type: string }
 *                     optionId: { type: string }
 *                     value: { type: integer }
 *                     text: { type: string }
 *     responses:
 *       200:
 *         description: "{ ok: true }"
 *       400:
 *         description: Encuesta no abierta o respuestas inválidas
 *       403:
 *         description: Usuario inactivo, sin departamento o encuesta no asignada a su cargo
 *       409:
 *         description: Ya respondiste esta encuesta
 */
router.post('/me/:survey_id/responses', HrSurveyResponseController.submit);

/**
 * @openapi
 * /hr-surveys:
 *   get:
 *     summary: Listar las encuestas con estado, cargos y participación
 *     tags: [HrSurveys]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Lista de encuestas (id, name, startsAt, endsAt, active, status, positions, responded, assigned)
 *   post:
 *     summary: Crear una encuesta (borrador o publicada)
 *     tags: [HrSurveys]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name: { type: string }
 *               description: { type: string }
 *               startsAt: { type: string, format: date }
 *               endsAt: { type: string, format: date }
 *               active: { type: boolean }
 *               positionIds:
 *                 type: array
 *                 items: { type: string }
 *               questions:
 *                 type: array
 *                 items: { type: object }
 *     responses:
 *       201:
 *         description: Encuesta creada
 *       400:
 *         description: Datos inválidos (al publicar se exigen fechas, cargos y preguntas válidas)
 */
router.get('/', requireList, HrSurveyController.getAll);
router.post('/', requireRRHH, HrSurveyController.create);

/**
 * @openapi
 * /hr-surveys/{survey_id}/results:
 *   get:
 *     summary: Resultados agregados y anónimos de una encuesta (roles admin y rrhh)
 *     tags: [HrSurveys]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: survey_id
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: companyId
 *         schema:
 *           type: string
 *         description: Filtra todo (comentarios incluidos) a una empresa. No se combina con departamentId.
 *       - in: query
 *         name: departamentId
 *         schema:
 *           type: string
 *         description: Un departamento de report.departaments (con al menos 5 respuestas) u "others".
 *     responses:
 *       200:
 *         description: "{ survey, report: { overall, categories, companies, departaments, questions: [{ questionId, statement, type, category, average, count, dist, comments? }], byCompany: { groups, byQuestion }, byDepartament: { groups, byQuestion } } }. Los departamentos con menos de 5 respuestas van juntos en 'Otros departamentos'; cada comentario es { text, departament, reserved }; por pregunta, los departamentos con 4 comentarios o menos solo los ven gerencia y admin (el resto recibe reservedComments: [{ departament, count }]); con menos de 5 respuestas no hay promedios ni comentarios."
 *       400:
 *         description: Empresa y departamento a la vez, o un departamento que va dentro de "Otros departamentos"
 *       403:
 *         description: Rol no autorizado (solo admin y rrhh)
 *       404:
 *         description: Encuesta no encontrada
 */
router.get('/:survey_id/results', requireResults, HrSurveyController.getResults);

/**
 * @openapi
 * /hr-surveys/{survey_id}:
 *   get:
 *     summary: Obtener una encuesta con sus preguntas y cargos
 *     tags: [HrSurveys]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: survey_id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Encuesta encontrada
 *       404:
 *         description: Encuesta no encontrada
 *   put:
 *     summary: Actualizar una encuesta (con respuestas solo nombre, descripción, cierre y cargos nuevos)
 *     tags: [HrSurveys]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: survey_id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Encuesta actualizada
 *       400:
 *         description: Datos inválidos o cambio no permitido por tener respuestas
 *   delete:
 *     summary: Eliminar una encuesta sin respuestas
 *     tags: [HrSurveys]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: survey_id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Encuesta eliminada
 *       400:
 *         description: La encuesta ya tiene respuestas
 */
/**
 * @openapi
 * /hr-surveys/{survey_id}/reset:
 *   post:
 *     summary: Reiniciar la encuesta (borra respuestas y participación; roles admin y rrhh)
 *     tags: [HrSurveys]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: survey_id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Reiniciada
 *       404:
 *         description: No encontrada
 */
router.post('/:survey_id/reset', requireReset, HrSurveyController.resetResponses);

router.get('/:survey_id', requireRRHH, HrSurveyController.getById);
router.put('/:survey_id', requireRRHH, HrSurveyController.update);
router.delete('/:survey_id', requireRRHH, HrSurveyController.remove);

module.exports = router;
