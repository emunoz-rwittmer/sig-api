const Staff = require('../../../models/catalogs/staff.models');
const Form = require('../../../models/operations/surveys/form.models');
const FormQuestion = require("../../../models/operations/surveys/formQuestion.models");
const FormRespond = require('../../../models/operations/surveys/formRespond.models')
const db = require('../../../utils/database');

// Opciones como [{ text, score }]; score vacío o no numérico = la opción no puntúa.
const normalizeOptions = (options) => (Array.isArray(options) ? options : []).map((option) => {
    const score = option?.score === '' || option?.score == null ? null : Number(option.score);
    return { text: String(option?.text ?? '').trim(), score: Number.isFinite(score) ? score : null };
});

class FormService {
    static async getAll(includeInactive = false) {
        try {
            const result = await Form.findAll({
                where: includeInactive ? {} : { active: true },
                attributes: ['id', 'name', 'active', 'positions', 'isAdministrative', 'type', 'createdAt'],
            });
            return result;
        } catch (error) {
            throw error;
        }
    }

    static async getFormById(id) {
        try {
            const result = await Form.findOne({
                where: { id },
                attributes: ['id', 'name', 'active', 'positions', 'isAdministrative', 'type', 'createdAt'],
                include: [{
                    model: FormQuestion,
                    as: "preguntas",
                }]
            });
            return result;
        } catch (error) {
            throw error;
        }
    }

    static async createForm(info) {
        const { preguntas = [], data } = info;
        const transaction = await db.transaction();
        try {
            const result = await Form.create(data, { transaction });

            if (!result) {
                throw new Error('No se pudo crear formulario');
            }

            const questions = preguntas.map(pregunta => ({
                ...pregunta,
                formId: result.id,
                options: normalizeOptions(pregunta.options),
            }));

            await FormQuestion.bulkCreate(questions, { transaction });

            await transaction.commit();
            return result;
        } catch (error) {
            await transaction.rollback();
            throw new Error(error.message);
        }
    }

    static async updateForm(info) {
        const { preguntas = [], data, formId } = info;
        const transaction = await db.transaction();

        try {
            await Form.update(
                data,
                {
                    where: { id: formId },
                    transaction,
                }
            );

            if (preguntas && Array.isArray(preguntas)) {
                await Promise.all(
                    preguntas.map(async (pregunta) => {
                        // El atributo del modelo es `options` (columna `opciones`): con
                        // `opciones` Sequelize lo descartaba y las opciones nunca se guardaban.
                        const payload = {
                            title: pregunta.title,
                            type: pregunta.type,
                            required: pregunta.required,
                            questionId: pregunta.questionId,
                            scaleMin: pregunta.scaleMin,
                            scaleMax: pregunta.scaleMax,
                            options: normalizeOptions(pregunta.options),
                            formId: formId,
                        };

                        if (!pregunta.id) {
                            return FormQuestion.create(payload, { transaction });
                        }

                        return FormQuestion.update(
                            payload,
                            {
                                where: { id: pregunta.id },
                                transaction,
                            }
                        );
                    })
                );
            }

            await transaction.commit();
            return true;
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    }

    static async delete(id) {
        try {
            const result = await Form.destroy(id);
            return result;
        } catch (error) {
            throw error;
        }
    }

    static async deleteQuestionForm(questionId) {
        try {
            const result = await FormQuestion.destroy({
                where: { id: questionId }
            })
            return result;
        } catch (error) {
            throw error;
        }
    }

    static async createFormRespond(data) {
        const transaction = await db.transaction();

        try {
            const { formId, companyId, evaluatorIds = [], evaluatedIds = [], expirationDate, periodWeek } = data;

            if (!formId || !evaluatorIds.length || !evaluatedIds.length) {
                throw new Error('Datos incompletos para enviar evaluacion');
            }

            const form = await Form.findOne({
                where: { id: formId },
                transaction
            });

            if (!form) {
                throw new Error(`Formulario con ID ${formId} no encontrado`);
            }

            const [evaluators, evaluateds] = await Promise.all([
                Staff.findAll({
                    where: { id: evaluatorIds },
                    attributes: ['id', 'firstName', 'lastName'],
                    transaction
                }),
                Staff.findAll({
                    where: { id: evaluatedIds },
                    attributes: ['id', 'firstName', 'lastName'],
                    transaction
                }),
            ]);

            if (evaluators.length !== evaluatorIds.length) {
                const foundIds = evaluators.map(e => e.id);
                const missingIds = evaluatorIds.filter(id => !foundIds.includes(id));
                throw new Error(`Evaluadores no encontrados: ${missingIds.join(', ')}`);
            }

            if (evaluateds.length !== evaluatedIds.length) {
                const foundIds = evaluateds.map(e => e.id);
                const missingIds = evaluatedIds.filter(id => !foundIds.includes(id));
                throw new Error(`Evaluados no encontrados: ${missingIds.join(', ')}`);
            }

            const payload = [];

            for (const evaluatedStaff of evaluateds) {
                const evaluatedFullName = `${evaluatedStaff.firstName} ${evaluatedStaff.lastName}`;

                for (const evaluatorStaff of evaluators) {
                    const evaluatorFullName = `${evaluatorStaff.firstName} ${evaluatorStaff.lastName}`;

                    payload.push({
                        formId,
                        state: 'Pendiente',
                        companyId: companyId || null,
                        evaluator: evaluatorFullName,
                        evaluated: evaluatedFullName,
                        expirationDate,
                        periodWeek
                    });
                }
            }

            const result = await FormRespond.bulkCreate(payload, { transaction });

            await transaction.commit();
            return result;

        } catch (error) {
            console.error('Error al crear FormRespond:', error);
            await transaction.rollback();
            throw error;
        }
    }
}

module.exports = FormService;