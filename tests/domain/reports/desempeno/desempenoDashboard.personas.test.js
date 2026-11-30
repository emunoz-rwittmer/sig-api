const { bootTestApp, shutdownTestApp } = require('../../../helpers/testApp');
const { createCompanyWithYacht, createDepartment, createPosition } = require('../../../helpers/staffFixtures');
const { setUpdatedAt } = require('../../../helpers/dateFixtures');
const Form = require('../../../../src/models/operations/surveys/form.models');
const FormQuestion = require('../../../../src/models/operations/surveys/formQuestion.models');
const FormRespond = require('../../../../src/models/operations/surveys/formRespond.models');
const FormAnswers = require('../../../../src/models/operations/surveys/formAnswers.models');
const Staff = require('../../../../src/models/catalogs/staff.models');
const { getPersonas } = require('../../../../src/services/reports/desempenoDashboard.services');

beforeAll(async () => {
    await bootTestApp();
}, 60000);

afterAll(async () => {
    await shutdownTestApp();
});

describe('desempenoDashboard.services getPersonas', () => {
    it('con cumplimiento=evaluador mide lo que la persona respondió, no lo que recibió', async () => {
        const sfx = `${Date.now()}`;
        const { company } = await createCompanyWithYacht(`Cumpl Co ${sfx}`);
        const form = await Form.create({ name: `Form Cumpl ${sfx}`, positions: [] });
        const question = await FormQuestion.create({ formId: form.id, title: 'Pregunta 1', type: 'scale' });
        const capitan = `Capitán Pérez ${sfx}`;
        const mk = async (evaluator, evaluated, state, answer) => {
            const row = await FormRespond.create({
                companyId: company.id, formId: form.id, state, evaluator, evaluated, expirationDate: new Date('2024-03-01'),
            });
            await setUpdatedAt('form_responds', row.id, '2024-03-10T12:00:00');
            if (answer) await FormAnswers.create({ respuestaId: row.id, questionId: question.id, answer, score: Number(answer) });
        };
        // La tripulación evalúa al capitán: 1 completada (5) y 1 caducada.
        await mk(`Tripulante A ${sfx}`, capitan, 'Completada', '5');
        await mk(`Tripulante B ${sfx}`, capitan, 'Caducada');
        // El capitán (escrito sin tilde) evalúa a su tripulación: 3 completadas y 1 caducada.
        const capitanSinTilde = `Capitan Perez ${sfx}`;
        await mk(capitanSinTilde, `Tripulante A ${sfx}`, 'Completada', '4');
        await mk(capitanSinTilde, `Tripulante B ${sfx}`, 'Completada', '4');
        await mk(capitanSinTilde, `Tripulante C ${sfx}`, 'Completada', '4');
        await mk(capitanSinTilde, `Tripulante D ${sfx}`, 'Caducada');

        const recibido = await getPersonas({ anio: 2024, evaluado: capitan });
        expect(recibido.kpis.compliancePercent).toBe(50);

        const propio = await getPersonas({ anio: 2024, evaluado: capitan, cumplimiento: 'evaluador' });
        expect(propio.kpis.compliancePercent).toBe(75);
        expect(propio.kpis.completadas).toBe(3);
        expect(propio.kpis.caducadas).toBe(1);
        expect(propio.kpis.calificacion).toBe(5); // la calificación sigue siendo la recibida
        const fila = propio.porEvaluado.find((r) => r.evaluado === capitan);
        expect(fila.compliancePercent).toBe(75);
        expect(fila.total).toBe(5);
        expect(fila.cumplimientoPorMes).toEqual([{ month: 'marzo', monthIndex: 3, valor: 75 }]);
        expect(fila).toHaveProperty('cargo');
    });

    it('groups calificación by evaluado/mes, compliance by evaluador/mes, and collects free-text comments', async () => {
        const caseSuffix = `${Date.now()}`;
        const { company } = await createCompanyWithYacht(`Personas Co ${caseSuffix}`);
        const form = await Form.create({ name: `Form Personas ${caseSuffix}`, positions: [] });
        const scaleQuestion = await FormQuestion.create({ formId: form.id, title: 'Pregunta 1', type: 'scale' });
        const commentQuestion = await FormQuestion.create({ formId: form.id, title: 'Pregunta 10', type: 'text' });

        const respond = await FormRespond.create({
            companyId: company.id, formId: form.id, state: 'Completada',
            evaluator: `Evaluador Personas ${caseSuffix}`, evaluated: `Evaluado Personas ${caseSuffix}`,
            expirationDate: new Date('2025-06-01'),
        });
        await setUpdatedAt('form_responds', respond.id, '2025-06-15T12:00:00');
        await FormAnswers.create({ respuestaId: respond.id, questionId: scaleQuestion.id, answer: '4', score: 4 });
        await FormAnswers.create({ respuestaId: respond.id, questionId: commentQuestion.id, answer: 'Buen desempeño este mes.' });

        const caducada = await FormRespond.create({
            companyId: company.id, formId: form.id, state: 'Caducada',
            evaluator: `Evaluador Personas ${caseSuffix}`, evaluated: `Evaluado Personas 2 ${caseSuffix}`,
            expirationDate: new Date('2025-06-01'),
        });
        await setUpdatedAt('form_responds', caducada.id, '2025-06-20T12:00:00');

        const result = await getPersonas({ anio: 2025 });

        const evaluadoRow = result.porEvaluado.find((r) => r.evaluado === `Evaluado Personas ${caseSuffix}`);
        expect(evaluadoRow.total).toBe(4);
        expect(evaluadoRow.porMes.find((m) => m.monthIndex === 6).valor).toBe(4);

        const evaluadorRow = result.porEvaluadorMensual.find((r) => r.evaluador === `Evaluador Personas ${caseSuffix}`);
        expect(evaluadorRow.total).toBe(50); // 1 completada + 1 caducada

        const evaluadorTrimestreRow = result.porEvaluadorTrimestre.find((r) => r.evaluador === `Evaluador Personas ${caseSuffix}`);
        expect(evaluadorTrimestreRow.total).toBe(4); // calificación (score), not compliance %
        expect(evaluadorTrimestreRow.porTrimestre.find((t) => t.trimestre === 'Q2').valor).toBe(4);

        expect(result.comentarios).toContainEqual(expect.objectContaining({
            evaluado: `Evaluado Personas ${caseSuffix}`,
            evaluador: `Evaluador Personas ${caseSuffix}`,
            texto: 'Buen desempeño este mes.',
        }));
    });

    it('returns kpisByYear, kpis with max/min, and per-yate breakdowns scoped to the current filter', async () => {
        const caseSuffix = `${Date.now()}`;
        const yachtName = `Personas Kpi Yacht ${caseSuffix}`;
        const { company } = await createCompanyWithYacht(`Personas Kpi Co ${caseSuffix}`, yachtName);
        const form = await Form.create({ name: `Form Personas Kpi ${caseSuffix}`, positions: [] });
        const question = await FormQuestion.create({ formId: form.id, title: 'Pregunta 1', type: 'scale' });

        const high = await FormRespond.create({
            companyId: company.id, formId: form.id, state: 'Completada',
            evaluator: `Evaluador Kpi ${caseSuffix}`, evaluated: `Evaluado Kpi Alto ${caseSuffix}`,
            expirationDate: new Date('2025-08-01'),
        });
        await setUpdatedAt('form_responds', high.id, '2025-08-05T12:00:00');
        await FormAnswers.create({ respuestaId: high.id, questionId: question.id, answer: '5', score: 5 });

        const low = await FormRespond.create({
            companyId: company.id, formId: form.id, state: 'Completada',
            evaluator: `Evaluador Kpi ${caseSuffix}`, evaluated: `Evaluado Kpi Bajo ${caseSuffix}`,
            expirationDate: new Date('2025-08-01'),
        });
        await setUpdatedAt('form_responds', low.id, '2025-08-10T12:00:00');
        await FormAnswers.create({ respuestaId: low.id, questionId: question.id, answer: '2', score: 2 });

        const result = await getPersonas({ yate: yachtName, anio: 2025 });
        const year2025 = result.kpisByYear.find((k) => k.year === 2025);

        expect(year2025.calificacion).toBe(3.5);
        expect(result.kpis.calificacionMax).toBe(5);
        expect(result.kpis.calificacionMin).toBe(2);
        expect(result.avgByYate.find((y) => y.yate === yachtName).calificacion).toBe(3.5);
        expect(result.monthlyCalificacionByYate.find((y) => y.yate === yachtName)).toBeDefined();
    });

    it('filters by area (departamento) resolved from the evaluado staff record', async () => {
        const caseSuffix = `${Date.now()}`;
        const { company } = await createCompanyWithYacht(`Personas Area Co ${caseSuffix}`);
        const department = await createDepartment(`Cubierta ${caseSuffix}`);
        const position = await createPosition(`Marinero ${caseSuffix}`);
        const firstName = `AreaFN${caseSuffix}`;
        const lastName = 'Perez Lopez';
        await Staff.create({
            firstName,
            lastName,
            email: `area-test-${caseSuffix}@example.com`,
            cellPhone: '0966666666',
            password: 'Sup3rSecret!',
            departamentId: department.id,
            positionId: position.id,
            contractType: 'Fijo',
            active: true,
        });
        const evaluatedFullName = `${firstName} ${lastName}`;

        const form = await Form.create({ name: `Form Personas Area ${caseSuffix}`, positions: [] });
        const question = await FormQuestion.create({ formId: form.id, title: 'Pregunta 1', type: 'scale' });
        const respond = await FormRespond.create({
            companyId: company.id, formId: form.id, state: 'Completada',
            evaluator: `Evaluador Area ${caseSuffix}`, evaluated: evaluatedFullName,
            expirationDate: new Date('2025-07-01'),
        });
        await setUpdatedAt('form_responds', respond.id, '2025-07-05T12:00:00');
        await FormAnswers.create({ respuestaId: respond.id, questionId: question.id, answer: '5', score: 5 });

        const matched = await getPersonas({ area: department.name, anio: 2025 });
        const unmatched = await getPersonas({ area: 'Area Que No Existe', anio: 2025 });

        expect(matched.porEvaluado.some((p) => p.evaluado === evaluatedFullName)).toBe(true);
        expect(unmatched.porEvaluado.some((p) => p.evaluado === evaluatedFullName)).toBe(false);
    });

    it('keeps porEvaluado/avgByYate showing everyone (year-scoped only) even when evaluado is selected, and scopes kpis to just that person', async () => {
        const caseSuffix = `${Date.now()}`;
        const { company } = await createCompanyWithYacht(`Personas Toggle Co ${caseSuffix}`);
        const form = await Form.create({ name: `Form Personas Toggle ${caseSuffix}`, positions: [] });
        const question = await FormQuestion.create({ formId: form.id, title: 'Pregunta 1', type: 'scale' });

        const captainA = await FormRespond.create({
            companyId: company.id, formId: form.id, state: 'Completada',
            evaluator: `Eval Toggle ${caseSuffix}`, evaluated: `Capitan A ${caseSuffix}`,
            expirationDate: new Date('2025-09-01'),
        });
        await setUpdatedAt('form_responds', captainA.id, '2025-09-05T12:00:00');
        await FormAnswers.create({ respuestaId: captainA.id, questionId: question.id, answer: '5', score: 5 });

        const captainB = await FormRespond.create({
            companyId: company.id, formId: form.id, state: 'Completada',
            evaluator: `Eval Toggle ${caseSuffix}`, evaluated: `Capitan B ${caseSuffix}`,
            expirationDate: new Date('2025-09-01'),
        });
        await setUpdatedAt('form_responds', captainB.id, '2025-09-10T12:00:00');
        await FormAnswers.create({ respuestaId: captainB.id, questionId: question.id, answer: '3', score: 3 });

        const result = await getPersonas({ evaluado: `Capitan A ${caseSuffix}`, anio: 2025 });

        expect(result.kpis.calificacion).toBe(5); // scoped to Capitan A only
        expect(result.porEvaluado.some((p) => p.evaluado === `Capitan A ${caseSuffix}`)).toBe(true);
        expect(result.porEvaluado.some((p) => p.evaluado === `Capitan B ${caseSuffix}`)).toBe(true); // still visible for comparison

        const rowA = result.porEvaluado.find((p) => p.evaluado === `Capitan A ${caseSuffix}`);
        expect(rowA.compliancePercent).toBe(100);
        expect(rowA.completadas).toBe(1);
    });

    it('filters by tipoEvaluacion (liderazgo -> isAdministrative false, administrativa -> true)', async () => {
        const caseSuffix = `${Date.now()}`;
        const { company } = await createCompanyWithYacht(`Personas Tipo Co ${caseSuffix}`);
        const formLiderazgo = await Form.create({ name: `Form Liderazgo ${caseSuffix}`, positions: [], isAdministrative: false });
        const formAdministrativa = await Form.create({ name: `Form Administrativa ${caseSuffix}`, positions: [], isAdministrative: true });
        const questionLiderazgo = await FormQuestion.create({ formId: formLiderazgo.id, title: 'Pregunta 1', type: 'scale' });
        const questionAdministrativa = await FormQuestion.create({ formId: formAdministrativa.id, title: 'Pregunta 1', type: 'scale' });

        const evalLiderazgo = await FormRespond.create({
            companyId: company.id, formId: formLiderazgo.id, state: 'Completada',
            evaluator: `Eval Tipo ${caseSuffix}`, evaluated: `Capitan Tipo ${caseSuffix}`,
            expirationDate: new Date('2025-10-01'),
        });
        await setUpdatedAt('form_responds', evalLiderazgo.id, '2025-10-01T12:00:00');
        await FormAnswers.create({ respuestaId: evalLiderazgo.id, questionId: questionLiderazgo.id, answer: '5', score: 5 });

        const evalAdministrativa = await FormRespond.create({
            companyId: company.id, formId: formAdministrativa.id, state: 'Completada',
            evaluator: `Eval Tipo ${caseSuffix}`, evaluated: `Capitan Tipo ${caseSuffix}`,
            expirationDate: new Date('2025-10-01'),
        });
        await setUpdatedAt('form_responds', evalAdministrativa.id, '2025-10-02T12:00:00');
        await FormAnswers.create({ respuestaId: evalAdministrativa.id, questionId: questionAdministrativa.id, answer: '3', score: 3 });

        const liderazgo = await getPersonas({ evaluado: `Capitan Tipo ${caseSuffix}`, anio: 2025, tipoEvaluacion: 'liderazgo' });
        const administrativa = await getPersonas({ evaluado: `Capitan Tipo ${caseSuffix}`, anio: 2025, tipoEvaluacion: 'administrativa' });
        const ambas = await getPersonas({ evaluado: `Capitan Tipo ${caseSuffix}`, anio: 2025 });

        expect(liderazgo.kpis.calificacion).toBe(5);
        expect(liderazgo.kpis.completadas).toBe(1);
        expect(administrativa.kpis.calificacion).toBe(3);
        expect(administrativa.kpis.completadas).toBe(1);
        expect(ambas.kpis.calificacion).toBe(4); // ambos formularios combinados
        expect(ambas.kpis.completadas).toBe(2);
    });
});
