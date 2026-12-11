const {
    QUESTION_TYPES,
    OPTION_TYPES,
    SCORED_TYPES,
    MIN_OPTIONS,
    MAX_OPTIONS,
    validateSurveyForPublish,
    validateQuestion,
    resolveSurveyStatus,
    scoreAnswer,
    computeReport,
    groupAreas,
    MIN_AREA_RESPONSES,
    reserveComments,
} = require('../../../src/utils/hrSurveyScoring');

const opts = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, text: `Op ${i + 1}`, score: i }));
const mcq = (extra = {}) => ({ id: 1, statement: 'P', type: 'opcion multiple', required: true, options: opts(3), ...extra });
const scale = (extra = {}) => ({ id: 2, statement: 'E', type: 'scale', required: true, scaleMin: 1, scaleMax: 5, ...extra });
const texto = (extra = {}) => ({ id: 3, statement: 'T', type: 'texto', required: false, ...extra });
const survey = (extra = {}) => ({
    startsAt: '2026-11-01',
    endsAt: '2026-11-30',
    positionIds: [1],
    questions: [mcq()],
    ...extra,
});

describe('hrSurveyScoring', () => {
    it('expone las constantes', () => {
        expect(QUESTION_TYPES).toEqual(['opcion multiple', 'lista', 'scale', 'texto', 'texto largo']);
        expect(OPTION_TYPES).toEqual(['opcion multiple', 'lista']);
        expect(SCORED_TYPES).toEqual(['opcion multiple', 'lista', 'scale']);
        expect(MIN_OPTIONS).toBe(2);
        expect(MAX_OPTIONS).toBe(10);
    });

    describe('validateSurveyForPublish', () => {
        it('acepta una encuesta válida, incluido texto sin opciones', () => {
            expect(validateSurveyForPublish(survey())).toBeNull();
            expect(validateSurveyForPublish(survey({ questions: [texto()] }))).toBeNull();
        });
        it('rechaza 0 cargos', () => {
            expect(validateSurveyForPublish(survey({ positionIds: [] }))).toEqual(expect.any(String));
        });
        it('rechaza 0 preguntas', () => {
            expect(validateSurveyForPublish(survey({ questions: [] }))).toEqual(expect.any(String));
        });
        it('rechaza startsAt > endsAt', () => {
            expect(validateSurveyForPublish(survey({ startsAt: '2026-12-01' }))).toEqual(expect.any(String));
        });
        it('rechaza fechas inválidas', () => {
            expect(validateSurveyForPublish(survey({ startsAt: 'garbage' }))).toBe('Fecha inválida');
            expect(validateSurveyForPublish(survey({ endsAt: '2026-13-45' }))).toBe('Fecha inválida');
        });
        it('rechaza opción múltiple con 1 u 11 opciones', () => {
            expect(validateSurveyForPublish(survey({ questions: [mcq({ options: opts(1) })] }))).toEqual(expect.any(String));
            expect(validateSurveyForPublish(survey({ questions: [mcq({ options: opts(11) })] }))).toEqual(expect.any(String));
        });
        it('rechaza una opción sin score numérico', () => {
            const options = opts(3);
            options[1].score = null;
            expect(validateSurveyForPublish(survey({ questions: [mcq({ options })] }))).toEqual(expect.any(String));
        });
        it('rechaza escala con min >= max o max > 10', () => {
            expect(validateSurveyForPublish(survey({ questions: [scale({ scaleMin: 3, scaleMax: 3 })] }))).toEqual(expect.any(String));
            expect(validateSurveyForPublish(survey({ questions: [scale({ scaleMax: 11 })] }))).toEqual(expect.any(String));
        });
    });

    describe('validateQuestion', () => {
        it('rechaza un puntaje fuera de DECIMAL(6,2)', () => {
            const options = opts(2);
            options[0].score = 10000;
            expect(validateQuestion(mcq({ options }))).toEqual(expect.any(String));
            options[0].score = -10000;
            expect(validateQuestion(mcq({ options }))).toEqual(expect.any(String));
            options[0].score = 9999.99;
            expect(validateQuestion(mcq({ options }))).toBeNull();
        });
        it('rechaza puntajes true o []', () => {
            [true, []].forEach((score) => {
                const options = opts(2);
                options[0].score = score;
                expect(validateQuestion(mcq({ options }))).toEqual(expect.any(String));
            });
        });
        it('acepta score como string decimal', () => {
            const options = opts(2).map((o) => ({ ...o, score: '3.50' }));
            expect(validateQuestion(mcq({ options }))).toBeNull();
        });
        it('rechaza tipo inválido y enunciado vacío', () => {
            expect(validateQuestion(mcq({ type: 'otro' }))).toEqual(expect.any(String));
            expect(validateQuestion(mcq({ statement: '  ' }))).toEqual(expect.any(String));
        });
    });

    describe('resolveSurveyStatus', () => {
        const base = { active: true, startsAt: '2026-11-01', endsAt: '2026-11-30' };
        it.each([
            ['2026-10-31', 'scheduled'],
            ['2026-11-01', 'open'],
            ['2026-11-30', 'open'],
            ['2026-12-01', 'closed'],
        ])('hoy %s -> %s', (today, expected) => {
            expect(resolveSurveyStatus(base, today)).toBe(expected);
        });
        it('inactiva siempre es draft', () => {
            expect(resolveSurveyStatus({ ...base, active: false }, '2026-11-15')).toBe('draft');
        });
    });

    describe('scoreAnswer', () => {
        const bad = expect.objectContaining({ statusCode: 400 });
        it('lanza si la opción es de otra pregunta', () => {
            expect(() => scoreAnswer(mcq(), { questionId: 1, optionId: 99 })).toThrow(bad);
        });
        it('lanza si falta la opción', () => {
            expect(() => scoreAnswer(mcq(), { questionId: 1 })).toThrow(bad);
        });
        it('lanza si la escala está fuera de rango o no es entera', () => {
            expect(() => scoreAnswer(scale(), { questionId: 2, value: 6 })).toThrow(bad);
            expect(() => scoreAnswer(scale(), { questionId: 2, value: 0 })).toThrow(bad);
            expect(() => scoreAnswer(scale(), { questionId: 2, value: 2.5 })).toThrow(bad);
        });
        it('lanza si el valor de la escala es true', () => {
            expect(() => scoreAnswer(scale(), { questionId: 2, value: true })).toThrow(bad);
        });
        it('acepta escala válida', () => {
            expect(scoreAnswer(scale(), { questionId: 2, value: 4 })).toEqual({ optionId: null, score: 4, text: null });
        });
        it('usa el score de la opción e ignora el del cliente', () => {
            const r = scoreAnswer(mcq(), { questionId: 1, optionId: 3, score: 100 });
            expect(r).toEqual({ optionId: 3, score: 2, text: null });
        });
        it('coerciona score string de la BD', () => {
            const q = mcq({ options: [{ id: 1, text: 'a', score: '4.50' }, { id: 2, text: 'b', score: '1.00' }] });
            expect(scoreAnswer(q, { questionId: 1, optionId: 1 }).score).toBe(4.5);
        });
        it('texto devuelve text y score null', () => {
            expect(scoreAnswer(texto(), { questionId: 3, text: ' hola ' })).toEqual({ optionId: null, score: null, text: 'hola' });
        });
    });

    describe('computeReport', () => {
        const questions = [
            { id: 2, type: 'scale', scaleMin: 1, scaleMax: 5, category: 'Liderazgo' },
            { id: 3, type: 'lista', options: [{ score: 0 }, { score: 2 }], category: null },
        ];
        const response = (staffType, scale, option) => ({
            staffType,
            answers: [{ questionId: 2, score: scale }, { questionId: 3, score: option }],
        });
        const groups = [{ id: 'administrativo', name: 'Administrativo' }, { id: 'operativo', name: 'Operativo' }];
        const dimensions = [{ key: 'staffType', groups, keysOf: (entry) => [entry.staffType] }];

        it('normaliza a 1-5, enmascara grupos de menos de 3 respuestas y manda lo no clasificado aparte', () => {
            const report = computeReport({
                questions,
                dimensions,
                members: [
                    { staffType: 'operativo', responded: true },
                    { staffType: 'operativo', responded: true },
                    { staffType: 'operativo', responded: true },
                    { staffType: 'administrativo', responded: false },
                    { staffType: null, responded: true },
                ],
                responses: [response('operativo', 5, 2), response('operativo', 4, 2), response('operativo', 3, 0), response(null, 2, 0)],
            });

            // Opción con puntajes 0-2 pasa a 1-5: 2 -> 5, 0 -> 1.
            expect(report.questions.map((q) => q.average)).toEqual([3.5, 3]);
            expect(report.overall).toMatchObject({ invited: 5, responded: 4, responses: 4, masked: false });
            expect(report.categories).toEqual([{ name: 'Liderazgo', questions: 1, average: 3.5 }]);

            const { groups: rows, byQuestion } = report.dimensions.staffType;
            expect(rows.map(({ id, invited, responded, responses, masked }) => ({ id, invited, responded, responses, masked }))).toEqual([
                { id: 'operativo', invited: 3, responded: 3, responses: 3, masked: false },
                { id: 'administrativo', invited: 1, responded: 0, responses: 0, masked: true },
                { id: 'none', invited: 1, responded: 1, responses: 1, masked: true },
            ]);
            expect(rows[0].average).toBe(3.83);
            expect(byQuestion[2]).toEqual({ operativo: 4, administrativo: null, none: null });
        });

        it('cuenta una respuesta en cada empresa del colaborador y enmascara todo con menos de 3 respuestas', () => {
            const companies = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }];
            const report = computeReport({
                questions,
                dimensions: [{ key: 'company', groups: companies, keysOf: (entry) => entry.companyIds ?? [] }],
                members: [{ companyIds: [1, 2], responded: true }],
                responses: [{ companyIds: [1, 2], answers: [{ questionId: 2, score: 5 }] }],
            });

            expect(report.dimensions.company.groups.map(({ id, responses }) => [id, responses])).toEqual([[1, 1], [2, 1]]);
            expect(report.overall).toMatchObject({ masked: true, average: null });
        });

        it('devuelve los comentarios sin datos del puesto y los oculta con menos de 3 respuestas', () => {
            const withText = [scale(), texto()];
            const answer = (text) => ({ departamentId: 9, answers: [{ questionId: 2, score: 4 }, { questionId: 3, text }] });
            const report = computeReport({
                questions: withText,
                dimensions: [],
                members: [],
                responses: [answer('bien'), answer('   '), answer('mal')],
            });
            const comments = report.questions.find((q) => q.questionId === 3);
            expect(comments).toMatchObject({ statement: 'T', type: 'texto', comments: [{ text: 'bien', group: null }, { text: 'mal', group: null }] });
            expect(report.questions.find((q) => q.questionId === 2).comments).toBeUndefined();

            const few = computeReport({ questions: withText, dimensions: [], members: [], responses: [answer('bien')] });
            expect(few.questions.find((q) => q.questionId === 3).comments).toEqual([]);
        });
    });

    describe('reserveComments', () => {
        const of = (group, count) => Array.from({ length: count }, (_, index) => ({ text: `${group} ${index}`, group }));
        const comments = [...of('Hotelería', 5), ...of('Fuera de la flota', 2), ...of('Otras áreas', 4)];

        it('a quien no es gerencia le quita los grupos con 4 comentarios o menos y le dice cuántos hay', () => {
            const result = reserveComments(comments, false);
            expect(result.comments).toHaveLength(5);
            expect(result.comments.every(({ group, reserved }) => group === 'Hotelería' && !reserved)).toBe(true);
            expect(result.reserved).toEqual([{ group: 'Fuera de la flota', count: 2 }, { group: 'Otras áreas', count: 4 }]);
        });

        it('a gerencia le deja todos, marcando los reservados', () => {
            const result = reserveComments(comments, true);
            expect(result.comments).toHaveLength(11);
            expect(result.comments.filter(({ reserved }) => reserved).map(({ group }) => group))
                .toEqual(['Fuera de la flota', 'Fuera de la flota', 'Otras áreas', 'Otras áreas', 'Otras áreas', 'Otras áreas']);
            expect(result.reserved).toEqual([]);
        });
    });

    describe('groupAreas', () => {
        const areas = [{ id: 1, name: 'Hotelería' }, { id: 2, name: 'Cubierta' }, { id: 3, name: 'Mantenimiento' }, { id: 4, name: 'Cocina' }];
        const countOf = (counts) => (id) => counts[id] ?? 0;

        it('keeps areas with at least 5 responses on their own', () => {
            expect(MIN_AREA_RESPONSES).toBe(5);
            const { visible, others } = groupAreas(areas.slice(0, 2), countOf({ 1: 8, 2: 5 }));
            expect(visible.map(({ name }) => name)).toEqual(['Cubierta', 'Hotelería']);
            expect(others).toBeNull();
        });

        it('merges small areas into "Otras áreas"', () => {
            const { visible, others } = groupAreas(areas, countOf({ 1: 8, 2: 6, 3: 3, 4: 2 }));
            expect(visible.map(({ name }) => name)).toEqual(['Cubierta', 'Hotelería']);
            expect(others).toEqual({ id: 'others', name: 'Otras áreas', areaIds: [4, 3], names: ['Cocina', 'Mantenimiento'] });
        });

        it('adds the smallest visible area when "Otras áreas" would have 1 to 4 responses', () => {
            const { visible, others } = groupAreas(areas.slice(0, 3), countOf({ 1: 8, 2: 6, 3: 2 }));
            expect(visible.map(({ name }) => name)).toEqual(['Hotelería']);
            expect(others.names).toEqual(['Cubierta', 'Mantenimiento']);
        });

        it('leaves an area without responses in "Otras áreas" without pulling visible ones', () => {
            const { visible, others } = groupAreas(areas.slice(0, 3), countOf({ 1: 8, 2: 6 }));
            expect(visible).toHaveLength(2);
            expect(others.names).toEqual(['Mantenimiento']);
        });
    });

    it('masks overall and dimensions below a custom minimum', () => {
        const q = scale();
        const responses = [4, 4, 4].map((score) => ({ area: 'a', answers: [{ questionId: 2, score }] }));
        const report = computeReport({
            questions: [q],
            members: [],
            responses,
            dimensions: [{ key: 'area', groups: [{ id: 'a', name: 'A' }], keysOf: (entry) => [entry.area], minResponses: 5 }],
        });
        expect(report.overall.masked).toBe(false);
        expect(report.dimensions.area.groups[0].masked).toBe(true);
        expect(computeReport({ questions: [q], members: [], responses, dimensions: [], minResponses: 5 }).overall.masked).toBe(true);
    });
});
