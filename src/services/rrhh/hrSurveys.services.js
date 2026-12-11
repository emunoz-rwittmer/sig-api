const dayjs = require('dayjs');
const { Op, fn, col, literal } = require('sequelize');
const db = require('../../utils/database');
const Staff = require('../../models/catalogs/staff.models');
const Departaments = require('../../models/catalogs/departament.models');
const StaffCompany = require('../../models/catalogs/staffCompany.models');
const Company = require('../../models/catalogs/company.models');
const Positions = require('../../models/catalogs/positions.models');
const Yacht = require('../../models/catalogs/yacht.models');
const HrSurvey = require('../../models/rrhh/hrSurvey.models');
const HrSurveyPosition = require('../../models/rrhh/hrSurveyPosition.models');
const HrSurveyQuestion = require('../../models/rrhh/hrSurveyQuestion.models');
const HrSurveyOption = require('../../models/rrhh/hrSurveyOption.models');
const HrSurveyParticipation = require('../../models/rrhh/hrSurveyParticipation.models');
const HrSurveyResponse = require('../../models/rrhh/hrSurveyResponse.models');
const HrSurveyAnswer = require('../../models/rrhh/hrSurveyAnswer.models');
const {
    validateSurveyForPublish, resolveSurveyStatus, computeReport, isValidDay,
    groupAreas, reserveComments, MIN_AREA_RESPONSES, OTHER_AREAS,
} = require('../../utils/hrSurveyScoring');

// Grupo de comentarios de quien no está en ninguna empresa con yate, y de respuestas sin empresas
// (anteriores a que se guardaran).
const OUTSIDE_FLEET = 'Fuera de la flota';
const UNKNOWN_GROUP = 'Sin clasificar';
const AppError = require('../../errors/AppError');
const { byDisplayOrder } = require('../../utils/displayOrder');

const DATE_FORMAT = 'YYYY-MM-DD';
const DRAFT_NAME = 'Encuesta sin título';
const LOCKED_MESSAGE = 'La encuesta ya tiene respuestas: solo puedes cambiar nombre, descripción, fecha de cierre o agregar cargos';

const POSITIONS_INCLUDE = {
    model: HrSurveyPosition,
    as: 'positions',
    include: [{
        model: Positions,
        as: 'position',
        attributes: ['id', 'name', 'departamentId'],
        include: [{ model: Departaments, as: 'departament', attributes: ['id', 'name'] }],
    }],
};

const FULL_INCLUDE = [
    POSITIONS_INCLUDE,
    { model: HrSurveyQuestion, as: 'questions', include: [{ model: HrSurveyOption, as: 'options' }] },
];

const toDay = (value) => dayjs(value).format(DATE_FORMAT);
const draftName = (name) => String(name ?? '').trim() || DRAFT_NAME;
const sortByOrder = (list) => [...(list ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
const nullableText = (value) => String(value ?? '').trim() || null;
const nullableNumber = (value) => (value === undefined || value === null || value === '' ? null : Number(value));

// Forma comparable de una pregunta, igual para lo guardado y para el payload.
const normalizeQuestion = (question) => ({
    statement: String(question.statement ?? ''),
    type: question.type ?? null,
    required: question.required === undefined ? true : Boolean(question.required),
    scaleMin: nullableNumber(question.scaleMin),
    scaleMax: nullableNumber(question.scaleMax),
    category: nullableText(question.category),
    options: (question.options ?? []).map((option) => ({
        text: String(option.text ?? ''),
        score: Number(option.score),
    })),
});

const toQuestionInput = (question) => normalizeQuestion({
    ...question.dataValues,
    options: sortByOrder(question.options),
});

const sameQuestions = (payloadQuestions, storedQuestions) => (
    JSON.stringify(payloadQuestions.map(normalizeQuestion))
    === JSON.stringify(sortByOrder(storedQuestions).map(toQuestionInput))
);

// `checkExpired`: solo al publicar (transición a activa), nunca al editar una ya publicada.
function assertPublishable({ startsAt, endsAt, positionIds, questions }, { checkExpired = false } = {}) {
    const validationError = validateSurveyForPublish({ startsAt, endsAt, positionIds, questions });
    if (validationError) throw new AppError(validationError, 400);
    if (checkExpired && toDay(endsAt) < dayjs().format(DATE_FORMAT)) {
        throw new AppError('La fecha de cierre ya pasó', 400);
    }
}

function assertName(name) {
    if (!String(name ?? '').trim()) throw new AppError('La encuesta debe tener un nombre', 400);
}

async function createQuestions(surveyId, questions, transaction) {
    for (let index = 0; index < questions.length; index += 1) {
        const input = questions[index];
        // Un borrador puede guardarse incompleto: se rellenan los NOT NULL con valores neutros.
        const question = await HrSurveyQuestion.create({
            surveyId,
            statement: String(input.statement ?? ''),
            type: input.type ?? 'texto',
            required: input.required === undefined ? true : Boolean(input.required),
            scaleMin: nullableNumber(input.scaleMin),
            scaleMax: nullableNumber(input.scaleMax),
            category: nullableText(input.category),
            sortOrder: index,
        }, { transaction });

        const options = input.options ?? [];
        if (options.length) {
            await HrSurveyOption.bulkCreate(
                options.map((option, optionIndex) => ({
                    questionId: question.id,
                    text: String(option.text ?? ''),
                    score: Number.isFinite(Number(option.score)) ? Number(option.score) : 0,
                    sortOrder: optionIndex,
                })),
                { transaction },
            );
        }
    }
}

const createPositions = (surveyId, positionIds, transaction) => HrSurveyPosition.bulkCreate(
    [...new Set(positionIds)].map((positionId) => ({ surveyId, positionId })),
    { transaction },
);

const toPositionDto = (entry) => ({
    id: entry.positionId,
    name: entry.position?.name ?? null,
    departament: entry.position?.departament?.name ?? null,
});

/** Participaciones registradas = personas que respondieron. */
async function countResponses(surveyId) {
    return HrSurveyParticipation.count({ where: { surveyId } });
}

/**
 * Personal activo hoy en los cargos asignados que todavía no participó, agrupado
 * por su departamento (los resultados se tabulan por departamento).
 * Devuelve Map<departamentId, n>; el personal sin departamento no puede responder y no cuenta.
 */
async function countAssignedPending(surveyId, positionIds, field = 'departamentId') {
    const result = new Map();
    if (!positionIds.length) return result;

    const rows = await Staff.findAll({
        attributes: [field, [fn('COUNT', col('id')), 'total']],
        where: {
            active: true,
            positionId: positionIds,
            departamentId: { [Op.ne]: null },
            id: { [Op.notIn]: literal(`(SELECT staff_id FROM hr_survey_participations WHERE survey_id = ${Number(surveyId)})`) },
        },
        group: [field],
        raw: true,
    });
    rows.forEach((row) => result.set(row[field], Number(row.total)));
    return result;
}

const includesCompany = (entry, companyId) => (entry.companyIds ?? []).includes(companyId);

// Invitados de la encuesta: quienes ya participaron y el personal activo pendiente de los cargos asignados.
async function loadMembers(surveyId, positionIds) {
    const [participations, pending] = await Promise.all([
        HrSurveyParticipation.findAll({
            where: { surveyId },
            attributes: ['companyIds', 'departamentId'],
            raw: true,
        }),
        positionIds.length ? Staff.findAll({
            attributes: ['id', 'departamentId'],
            where: {
                active: true,
                positionId: positionIds,
                departamentId: { [Op.ne]: null },
                id: { [Op.notIn]: literal(`(SELECT staff_id FROM hr_survey_participations WHERE survey_id = ${Number(surveyId)})`) },
            },
            include: [{ model: StaffCompany, as: 'companies', attributes: ['companyId'] }],
        }) : [],
    ]);
    return [
        ...participations.map((row) => ({ ...row, responded: true })),
        ...pending.map((staff) => ({
            companyIds: staff.companies.map(({ companyId }) => companyId),
            departamentId: staff.departamentId,
            responded: false,
        })),
    ];
}

// Flota = empresas que tienen un yate. Las demás (oficinas, agencia) no entran al corte por área.
async function loadFleetCompanyIds() {
    const rows = await Yacht.findAll({ attributes: ['companyId'], raw: true });
    return new Set(rows.map(({ companyId }) => companyId));
}

/**
 * Áreas de la flota: el departamento de quienes están en alguna empresa con yate, juntando todos los
 * yates (nunca por yate). Las áreas chicas se juntan en "Otras áreas" (ver groupAreas).
 */
async function buildAreas(fleetMembers, fleetResponses) {
    const counts = new Map();
    fleetResponses.forEach(({ departamentId }) => counts.set(departamentId, (counts.get(departamentId) ?? 0) + 1));
    const ids = [...new Set([...fleetMembers, ...fleetResponses].map(({ departamentId }) => departamentId).filter(Boolean))];
    const departaments = ids.length
        ? await Departaments.findAll({ where: { id: ids }, attributes: ['id', 'name'], raw: true })
        : [];
    const { visible, others } = groupAreas(departaments, (id) => counts.get(id) ?? 0);
    const areaOf = (entry) => (others?.areaIds.includes(entry.departamentId) ? OTHER_AREAS : entry.departamentId);
    const groups = [...visible, ...(others ? [{ id: others.id, name: others.name }] : [])];
    const areas = [
        ...visible.map(({ id, name }) => ({ id, name })),
        ...(others ? [{ id: others.id, name: others.name, includes: others.names }] : []),
    ];
    return { groups, areas, areaOf, mergedIds: others?.areaIds ?? [] };
}

/**
 * Reporte de la encuesta. Dos cortes que nunca se cruzan:
 * - Empresa: todas las empresas. `companyId` filtra toda la población (y los comentarios) a esa empresa.
 * - Área: solo la flota (empresas con yate), por departamento y juntando todos los yates. `areaId`
 *   filtra a esa área de la flota. Las empresas sin yate no entran a este corte.
 * Empresa y área no se combinan, y no hay cortes por cargo, yate ni tipo de personal: con grupos
 * tan chicos se adivina quién respondió.
 * Los comentarios van agrupados por área de la flota ("Otras áreas" incluida) o "Fuera de la flota".
 * Por pregunta, un grupo con 4 comentarios o menos solo lo ven gerencia y admin (`canSeeReserved`).
 */
async function buildReport({ survey, responses, companyId, areaId, canSeeReserved = false }) {
    if (companyId && areaId) throw new AppError('Empresa y área no se combinan: elige solo una', 400);

    let members = await loadMembers(survey.id, survey.positions.map((entry) => entry.positionId));

    const companyIds = [...new Set([...members, ...responses].flatMap((entry) => entry.companyIds ?? []))];
    const companies = companyIds.length
        ? (await Company.findAll({ where: { id: companyIds }, attributes: ['id', 'name'] }))
            .map(({ id, name }) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name))
        : [];

    const fleetIds = await loadFleetCompanyIds();
    const inFleet = (entry) => (entry.companyIds ?? []).some((id) => fleetIds.has(id));
    const fleetMembers = members.filter(inFleet);
    const fleetResponses = responses.filter(inFleet);
    const { groups: areaGroups, areas, areaOf, mergedIds } = await buildAreas(fleetMembers, fleetResponses);
    const questions = sortByOrder(survey.questions);
    const areaName = new Map(areaGroups.map(({ id, name }) => [id, name]));
    const commentGroupOf = (entry) => {
        if (!entry.companyIds?.length) return UNKNOWN_GROUP;
        return inFleet(entry) ? areaName.get(areaOf(entry)) ?? UNKNOWN_GROUP : OUTSIDE_FLEET;
    };
    const withReserved = (report) => ({
        ...report,
        questions: report.questions.map((question) => {
            if (!question.comments) return question;
            const { comments, reserved } = reserveComments(question.comments, canSeeReserved);
            return { ...question, comments, reservedComments: reserved };
        }),
    });

    if (areaId) {
        if (mergedIds.includes(areaId)) {
            throw new AppError('Esa área tiene pocas respuestas para verse sola: está dentro de "Otras áreas"', 400);
        }
        if (!areaGroups.some(({ id }) => id === areaId)) throw new AppError('Área no disponible en esta encuesta', 400);
        const inArea = (entry) => areaOf(entry) === areaId;
        const report = computeReport({
            questions,
            members: fleetMembers.filter(inArea),
            responses: fleetResponses.filter(inArea),
            dimensions: [],
            minResponses: MIN_AREA_RESPONSES,
            commentGroupOf,
        });
        return { ...withReserved(report), companies, areas };
    }

    let scoped = responses;
    if (companyId) {
        members = members.filter((member) => includesCompany(member, companyId));
        scoped = responses.filter((response) => includesCompany(response, companyId));
    }
    // Con una empresa elegida, quien también está en otra no debe aparecer en el grupo de esa otra.
    const scopedCompanyIds = (entry) => (companyId ? [companyId] : entry.companyIds ?? []);
    const visibleCompanies = companyId ? companies.filter(({ id }) => id === companyId) : companies;

    const report = computeReport({
        questions,
        members,
        responses: scoped,
        dimensions: [{ key: 'company', groups: visibleCompanies, keysOf: scopedCompanyIds }],
        commentGroupOf,
    });
    if (companyId) return { ...withReserved(report), companies, areas };

    // La comparación por área se calcula solo sobre la flota, sin quienes no están en una empresa con yate.
    const { area } = computeReport({
        questions,
        members: fleetMembers,
        responses: fleetResponses,
        dimensions: [{ key: 'area', groups: areaGroups, keysOf: (entry) => [areaOf(entry)], minResponses: MIN_AREA_RESPONSES }],
    }).dimensions;
    return { ...withReserved(report), dimensions: { ...report.dimensions, area }, companies, areas };
}

const withStatus = (survey) => resolveSurveyStatus({
    active: survey.active,
    startsAt: survey.startsAt,
    endsAt: survey.endsAt,
});

class HrSurveyService {
    static async getAll() {
        const surveys = await HrSurvey.findAll({
            include: [POSITIONS_INCLUDE],
            order: [...byDisplayOrder('hr_survey'), ['createdAt', 'DESC']],
        });

        return Promise.all(surveys.map(async (survey) => {
            const positionIds = survey.positions.map((entry) => entry.positionId);
            const [responded, pending] = await Promise.all([
                countResponses(survey.id),
                countAssignedPending(survey.id, positionIds),
            ]);
            const pendingTotal = [...pending.values()].reduce((sum, value) => sum + value, 0);
            return {
                id: survey.id,
                name: survey.name,
                displayOrder: survey.displayOrder,
                startsAt: survey.startsAt,
                endsAt: survey.endsAt,
                active: survey.active,
                status: withStatus(survey),
                positions: survey.positions.map(toPositionDto),
                responded,
                assigned: responded + pendingTotal,
            };
        }));
    }

    static async getById(id) {
        const survey = await HrSurvey.findByPk(id, {
            include: FULL_INCLUDE,
            order: [
                [{ model: HrSurveyQuestion, as: 'questions' }, 'sortOrder', 'ASC'],
                [{ model: HrSurveyQuestion, as: 'questions' }, { model: HrSurveyOption, as: 'options' }, 'sortOrder', 'ASC'],
            ],
        });
        if (!survey) throw new AppError('Encuesta no encontrada', 404);

        survey.dataValues.status = withStatus(survey);
        survey.dataValues.responded = await countResponses(id);
        return survey;
    }

    /**
     * Tabulación agregada. Los ids salen crudos (el controlador los codifica) y nunca
     * se devuelven ids de respuestas ni de personas.
     */
    static async getResults(id, { companyId, areaId, canSeeReserved = false } = {}) {
        const survey = await HrSurvey.findByPk(id, {
            include: FULL_INCLUDE,
            order: [
                [{ model: HrSurveyQuestion, as: 'questions' }, 'sortOrder', 'ASC'],
                [{ model: HrSurveyQuestion, as: 'questions' }, { model: HrSurveyOption, as: 'options' }, 'sortOrder', 'ASC'],
            ],
        });
        if (!survey) throw new AppError('Encuesta no encontrada', 404);

        const responseRows = await HrSurveyResponse.findAll({
            where: { surveyId: id },
            attributes: ['id', 'companyIds', 'departamentId'],
            include: [{ model: HrSurveyAnswer, as: 'answers', attributes: ['questionId', 'score', 'text'] }],
        });
        const responses = responseRows.map((response) => ({
            companyIds: response.companyIds,
            departamentId: response.departamentId,
            answers: response.answers.map(({ questionId, score, text }) => ({ questionId, score, text })),
        }));

        const report = await buildReport({ survey, responses, companyId, areaId, canSeeReserved });

        return { survey: { ...survey.toJSON(), status: withStatus(survey) }, report };
    }

    static async create(data) {
        const active = data.active === true;
        assertName(data.name);
        if (active) {
            assertPublishable({
                startsAt: data.startsAt,
                endsAt: data.endsAt,
                positionIds: data.positionIds,
                questions: data.questions,
            }, { checkExpired: true });
        }

        return db.transaction(async (transaction) => {
            const survey = await HrSurvey.create({
                name: draftName(data.name),
                description: data.description ?? null,
                displayOrder: data.displayOrder ?? null,
                startsAt: data.startsAt ?? null,
                endsAt: data.endsAt ?? null,
                active,
            }, { transaction });

            if (data.positionIds?.length) await createPositions(survey.id, data.positionIds, transaction);
            await createQuestions(survey.id, data.questions ?? [], transaction);
            return survey;
        });
    }

    static async update(id, data) {
        const survey = await HrSurvey.findByPk(id, { include: FULL_INCLUDE });
        if (!survey) throw new AppError('Encuesta no encontrada', 404);

        const responded = await countResponses(id);
        if (responded > 0) return HrSurveyService.updateLocked(survey, data);

        if (data.name !== undefined) assertName(data.name);
        const active = data.active !== undefined ? data.active : survey.active;
        const next = {
            // undefined conserva la fecha; null la limpia (borrador sin fechas).
            startsAt: data.startsAt === undefined ? survey.startsAt : data.startsAt,
            endsAt: data.endsAt === undefined ? survey.endsAt : data.endsAt,
            positionIds: data.positionIds ?? survey.positions.map((entry) => entry.positionId),
            questions: data.questions ?? sortByOrder(survey.questions).map(toQuestionInput),
        };
        // Se valida el estado final: un `{ active: true }` suelto no publica un borrador incompleto.
        if (active) assertPublishable(next, { checkExpired: !survey.active });

        return db.transaction(async (transaction) => {
            await survey.update({
                name: data.name !== undefined ? draftName(data.name) : survey.name,
                description: data.description !== undefined ? data.description : survey.description,
                displayOrder: data.displayOrder !== undefined ? data.displayOrder : survey.displayOrder,
                startsAt: next.startsAt,
                endsAt: next.endsAt,
                active,
            }, { transaction });

            if (data.positionIds) {
                await HrSurveyPosition.destroy({ where: { surveyId: id }, transaction });
                await createPositions(id, data.positionIds, transaction);
            }

            if (data.questions) {
                // Reemplazo completo, como en inducciones: el formulario reenvía el set entero.
                const stored = await HrSurveyQuestion.findAll({ where: { surveyId: id }, transaction });
                await HrSurveyOption.destroy({ where: { questionId: stored.map((question) => question.id) }, transaction });
                await HrSurveyQuestion.destroy({ where: { surveyId: id }, transaction });
                await createQuestions(id, data.questions, transaction);
            }

            return survey;
        });
    }

    // Con respuestas, solo se aceptan nombre, descripción, cierre y cargos nuevos.
    static async updateLocked(survey, data) {
        const reject = () => { throw new AppError(LOCKED_MESSAGE, 400); };

        if (data.startsAt !== undefined && (data.startsAt === null || toDay(data.startsAt) !== toDay(survey.startsAt))) reject();
        if (data.active !== undefined && Boolean(data.active) !== survey.active) reject();
        if (data.questions !== undefined && !sameQuestions(data.questions, survey.questions)) reject();

        const currentIds = survey.positions.map((entry) => entry.positionId);
        const requestedIds = data.positionIds !== undefined ? [...new Set(data.positionIds)] : currentIds;
        if (currentIds.some((positionId) => !requestedIds.includes(positionId))) reject();

        const endsAt = data.endsAt === undefined ? survey.endsAt : data.endsAt;
        if (!isValidDay(endsAt)) throw new AppError('Fecha inválida', 400);
        if (toDay(endsAt) < toDay(survey.startsAt)) {
            throw new AppError('La fecha de fin no puede ser anterior a la de inicio', 400);
        }
        if (data.name !== undefined) assertName(data.name);

        return db.transaction(async (transaction) => {
            await survey.update({
                name: data.name !== undefined ? draftName(data.name) : survey.name,
                description: data.description !== undefined ? data.description : survey.description,
                displayOrder: data.displayOrder !== undefined ? data.displayOrder : survey.displayOrder,
                endsAt,
            }, { transaction });

            const newIds = requestedIds.filter((positionId) => !currentIds.includes(positionId));
            if (newIds.length) await createPositions(survey.id, newIds, transaction);
            return survey;
        });
    }

    /**
     * Reinicia la encuesta: borra respuestas anónimas, sus respuestas por
     * pregunta y la participación del personal, para que todos vuelvan a
     * responder. La encuesta, sus preguntas y cargos se conservan.
     */
    static async resetResponses(id) {
        const survey = await HrSurvey.findByPk(id);
        if (!survey) throw new AppError('Encuesta no encontrada', 404);

        return db.transaction(async (transaction) => {
            const responseIds = (await HrSurveyResponse.findAll({
                where: { surveyId: id }, attributes: ['id'], transaction,
            })).map((response) => response.id);
            if (responseIds.length) {
                await HrSurveyAnswer.destroy({ where: { responseId: responseIds }, transaction });
            }
            const responses = await HrSurveyResponse.destroy({ where: { surveyId: id }, transaction });
            const participations = await HrSurveyParticipation.destroy({ where: { surveyId: id }, transaction });
            return { responses, participations };
        });
    }

    static async remove(id) {
        const survey = await HrSurvey.findByPk(id);
        if (!survey) throw new AppError('Encuesta no encontrada', 404);
        if (await countResponses(id) > 0) {
            throw new AppError('No se puede eliminar una encuesta que ya tiene respuestas', 400);
        }

        // destroy de instancia: dispara los hooks de cascada (preguntas, opciones, etc.).
        await db.transaction(async (transaction) => {
            await survey.destroy({ transaction });
        });
        return 1;
    }
}

HrSurveyService.countResponses = countResponses;
HrSurveyService.countAssignedPending = countAssignedPending;

module.exports = HrSurveyService;
module.exports.countResponses = countResponses;
module.exports.countAssignedPending = countAssignedPending;
