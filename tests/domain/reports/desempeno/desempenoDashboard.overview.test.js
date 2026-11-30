const { bootTestApp, shutdownTestApp } = require('../../../helpers/testApp');
const { createCompanyWithYacht } = require('../../../helpers/staffFixtures');
const { setUpdatedAt } = require('../../../helpers/dateFixtures');
const Form = require('../../../../src/models/operations/surveys/form.models');
const FormQuestion = require('../../../../src/models/operations/surveys/formQuestion.models');
const FormRespond = require('../../../../src/models/operations/surveys/formRespond.models');
const FormAnswers = require('../../../../src/models/operations/surveys/formAnswers.models');
const { getOverview } = require('../../../../src/services/reports/desempenoDashboard.services');

beforeAll(async () => {
    await bootTestApp();
}, 60000);

afterAll(async () => {
    await shutdownTestApp();
});

describe('desempenoDashboard.services getOverview', () => {
    it('computes compliance % and average calificación per year from real evaluation rows', async () => {
        const { company } = await createCompanyWithYacht('Overview Test Co', 'Overview Yacht');
        const form = await Form.create({ name: 'Form Overview', positions: [] });
        const question = await FormQuestion.create({ formId: form.id, title: 'Pregunta 1', type: 'scale' });

        const completada = await FormRespond.create({
            companyId: company.id,
            formId: form.id,
            state: 'Completada',
            evaluator: 'Eval Overview',
            evaluated: 'Evaluado Overview',
            expirationDate: new Date('2025-01-15'),
        });
        await setUpdatedAt('form_responds', completada.id, '2025-01-10T12:00:00');
        await FormAnswers.create({ respuestaId: completada.id, questionId: question.id, answer: '5', score: 5 });

        const caducada = await FormRespond.create({
            companyId: company.id,
            formId: form.id,
            state: 'Caducada',
            evaluator: 'Eval Overview',
            evaluated: 'Evaluado Overview 2',
            expirationDate: new Date('2025-01-20'),
        });
        await setUpdatedAt('form_responds', caducada.id, '2025-01-12T12:00:00');

        const result = await getOverview();
        const year2025 = result.kpisByYear.find((k) => k.year === 2025);

        expect(year2025).toBeDefined();
        expect(year2025.completadas).toBeGreaterThanOrEqual(1);
        expect(year2025.caducadas).toBeGreaterThanOrEqual(1);
        expect(year2025.compliancePercent).toBe(Math.round((year2025.completadas / (year2025.completadas + year2025.caducadas)) * 100));

        const series2025 = result.monthlyCalificacion.series.find((s) => s.name === '2025');
        expect(series2025).toBeDefined();
        expect(series2025.data[0]).not.toBeNull(); // enero, 1-indexed monthIndex -> array index 0
    });

    it('filters by yate when provided', async () => {
        const { company } = await createCompanyWithYacht('Overview Filter Co', 'Filtered Yacht Overview');
        const form = await Form.create({ name: 'Form Overview Filter', positions: [] });
        const respond = await FormRespond.create({
            companyId: company.id,
            formId: form.id,
            state: 'Completada',
            evaluator: 'Eval Filter',
            evaluated: 'Evaluado Filter',
            expirationDate: new Date('2025-03-01'),
        });
        await setUpdatedAt('form_responds', respond.id, '2025-03-01T12:00:00');

        const matched = await getOverview('Filtered Yacht Overview');
        const unmatched = await getOverview('Yacht That Does Not Exist');

        expect(matched.years).toContain(2025);
        expect(unmatched.years).not.toContain(2025);
    });

    it('computes avgByYate and surfaces recentEvaluations / topEvaluados for the fleet card + activity panels', async () => {
        const { company } = await createCompanyWithYacht('Overview Panels Co', 'Panels Yacht');
        const form = await Form.create({ name: 'Form Overview Panels', positions: [] });
        const question = await FormQuestion.create({ formId: form.id, title: 'Pregunta 1', type: 'scale' });

        const older = await FormRespond.create({
            companyId: company.id,
            formId: form.id,
            state: 'Completada',
            evaluator: 'Eval Panels',
            evaluated: 'Evaluado Older',
            expirationDate: new Date('2025-05-10'),
        });
        await setUpdatedAt('form_responds', older.id, '2025-05-01T09:00:00');
        await FormAnswers.create({ respuestaId: older.id, questionId: question.id, answer: '4', score: 4 });

        const newer = await FormRespond.create({
            companyId: company.id,
            formId: form.id,
            state: 'Caducada',
            evaluator: 'Eval Panels',
            evaluated: 'Evaluado Newer',
            expirationDate: new Date('2025-05-20'),
        });
        await setUpdatedAt('form_responds', newer.id, '2025-05-15T09:00:00');

        const result = await getOverview();

        const panelsYate = result.avgByYate.find((entry) => entry.yate === 'Panels Yacht');
        expect(panelsYate).toBeDefined();
        expect(panelsYate.completadas).toBeGreaterThanOrEqual(1);
        expect(panelsYate.caducadas).toBeGreaterThanOrEqual(1);
        expect(panelsYate.porAnio.map((entry) => entry.year)).toEqual(result.years);
        expect(panelsYate.porAnio.reduce((sum, entry) => sum + entry.completadas, 0)).toBe(panelsYate.completadas);

        expect(result.recentEvaluations[0].evaluado).toBe('Evaluado Newer');
        expect(result.recentEvaluations.some((row) => row.evaluado === 'Evaluado Older')).toBe(true);

        expect(result.topEvaluados.some((row) => row.evaluado === 'Evaluado Older')).toBe(true);
        expect(result.topEvaluados.every((row) => row.evaluado !== 'Evaluado Newer')).toBe(true);
    });
});
