const request = require('supertest');
const { bootTestApp, shutdownTestApp } = require('../../helpers/testApp');
const { createAuthenticatedUser, TEST_USER } = require('../../helpers/auth');
const { createAssignablePosition, createCompanyWithYacht } = require('../../helpers/staffFixtures');
const Staff = require('../../../src/models/catalogs/staff.models');
const StaffCompany = require('../../../src/models/catalogs/staffCompany.models');
const Yacht = require('../../../src/models/catalogs/yacht.models');
const Roles = require('../../../src/models/catalogs/roles.models');
const Users = require('../../../src/models/catalogs/user.models');
const HrSurveyResponse = require('../../../src/models/rrhh/hrSurveyResponse.models');
const HrSurveyAnswer = require('../../../src/models/rrhh/hrSurveyAnswer.models');
const Utils = require('../../../src/utils/Utils');
const XLSX = require('xlsx');

let app;
let adminToken;
let rrhhToken;

beforeAll(async () => {
    app = await bootTestApp();
    adminToken = await createAuthenticatedUser(app);

    const role = await Roles.create({ name: 'rrhh' });
    const email = 'rrhh-results@example.com';
    await Users.create({
        firstName: 'Rrhh',
        lastName: 'Results',
        email,
        password: TEST_USER.password,
        roleId: role.id,
        active: true,
    });
    const login = await request(app).post('/api/auth/login').send({ email, password: TEST_USER.password });
    if (login.status !== 200) throw new Error(`No se pudo autenticar rrhh: ${JSON.stringify(login.body)}`);
    rrhhToken = login.body.token;
}, 60000);

afterAll(async () => {
    await shutdownTestApp();
});

const bearer = (token) => ({ Authorization: `Bearer ${token}` });

// Descarga el Excel de resultados y devuelve { status, sheets: { nombre: [[celdas]] } }.
async function downloadExcel(surveyHash, query = '') {
    const response = await request(app)
        .get(`/api/hr-surveys/${surveyHash}/results/excel${query}`)
        .set(bearer(rrhhToken))
        .buffer(true)
        .parse((res, callback) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => callback(null, Buffer.concat(chunks)));
        });
    if (response.status !== 200) return { status: response.status };
    const workbook = XLSX.read(response.body, { type: 'buffer' });
    const sheets = Object.fromEntries(workbook.SheetNames.map((name) => [
        name, XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: null }),
    ]));
    return { status: 200, sheets, text: JSON.stringify(sheets) };
}

let staffCounter = 0;
async function createStaffFixture(position) {
    staffCounter += 1;
    // email es STRING(50) y único: corto y con contador.
    return Staff.create({
        firstName: 'TEST_AUTOMATED',
        lastName: `HrSurveysRes${staffCounter}`,
        email: `hsr-${staffCounter}-${Date.now() % 1e8}@example.com`,
        cellPhone: '0966666666',
        password: 'Sup3rSecret!',
        departamentId: position.departamentId,
        positionId: position.id,
        contractType: 'Fijo',
        active: true,
    });
}

async function loginStaff(staff) {
    const response = await request(app)
        .post('/api/auth/login_staffs')
        .send({ email: staff.email, password: 'Sup3rSecret!' });
    if (response.status !== 200 || !response.body.token) {
        throw new Error(`No se pudo autenticar el staff de prueba: ${JSON.stringify(response.body)}`);
    }
    return response.body.token;
}

const surveyQuestions = () => [
    {
        statement: '¿Cómo calificas el clima laboral?',
        type: 'opcion multiple',
        required: true,
        options: [{ text: 'Bueno', score: 5 }, { text: 'Malo', score: 1 }],
    },
    { statement: 'Satisfacción general', type: 'scale', required: true, scaleMin: 1, scaleMax: 5 },
    { statement: 'Comentarios', type: 'texto largo', required: false },
];

async function submitAs(staff, surveyHash, { choice, scale, comment }) {
    const token = await loginStaff(staff);
    const detail = await request(app).get(`/api/hr-surveys/me/${surveyHash}`).set(bearer(token));
    expect(detail.status).toBe(200);
    const [q1, q2, q3] = detail.body.questions;
    const answers = [
        { questionId: q1.id, optionId: q1.options.find((option) => option.text === choice).id },
        { questionId: q2.id, value: scale },
        { questionId: q3.id, ...(comment ? { text: comment } : {}) },
    ];
    const response = await request(app)
        .post(`/api/hr-surveys/me/${surveyHash}/responses`)
        .set(bearer(token))
        .send({ answers });
    expect(response.status).toBe(200);
}

async function setup() {
    const p1 = await createAssignablePosition('Cocina');
    const p2 = await createAssignablePosition('Cubierta');
    const s1 = await createStaffFixture(p1);
    const s2 = await createStaffFixture(p1);
    const pending = await createStaffFixture(p1);
    const s3 = await createStaffFixture(p2);
    const created = await request(app)
        .post('/api/hr-surveys')
        .set(bearer(adminToken))
        .send({
            name: 'Clima laboral',
            startsAt: '2020-01-01',
            endsAt: '2099-12-31',
            active: true,
            positionIds: [Utils.encode(p1.id), Utils.encode(p2.id)],
            questions: surveyQuestions(),
        });
    expect(created.status).toBe(201);
    const surveyHash = created.body.surveyId;

    await submitAs(s1, surveyHash, { choice: 'Bueno', scale: 4, comment: 'Todo bien' });
    await submitAs(s2, surveyHash, { choice: 'Malo', scale: 2 });
    await submitAs(s3, surveyHash, { choice: 'Bueno', scale: 5 });
    return { p1, p2, s1, s2, s3, pending, surveyHash };
}

describe('HR surveys results', () => {
    it('tabulates averages and comments with hashed ids and nothing about who answered', async () => {
        const { surveyHash } = await setup();

        const response = await request(app).get(`/api/hr-surveys/${surveyHash}/results`).set(bearer(rrhhToken));
        expect(response.status).toBe(200);

        expect(response.body.survey).toEqual({
            id: surveyHash,
            name: 'Clima laboral',
            startsAt: '2020-01-01',
            endsAt: '2099-12-31',
            status: 'open',
        });
        expect(Object.keys(response.body)).toEqual(['survey', 'report']);
        expect(Object.keys(response.body.report.byCompany)).toEqual(['groups', 'byQuestion']);

        const [choice, scale, comments] = response.body.report.questions;
        expect(Utils.decode(choice.questionId)).toBeGreaterThan(0);
        expect(choice).toMatchObject({ statement: '¿Cómo calificas el clima laboral?', type: 'opcion multiple', average: 3.67, count: 3 });
        expect(scale.average).toBe(3.67);
        // Sin empresas no se sabe su área ("Sin clasificar") y es un solo comentario: rrhh solo ve cuántos hay.
        expect(comments).toMatchObject({
            statement: 'Comentarios', type: 'texto largo', comments: [], reservedComments: [{ group: 'Sin clasificar', count: 1 }],
        });
        expect(JSON.stringify(response.body)).not.toMatch(/departament|position|staffType|yacht/i);
    });

    it('never leaks staff ids or response/answer uuids', async () => {
        const { s1, s2, s3, surveyHash } = await setup();
        const response = await request(app).get(`/api/hr-surveys/${surveyHash}/results`).set(bearer(rrhhToken));
        expect(response.status).toBe(200);

        const json = JSON.stringify(response.body);
        const uuids = [
            ...(await HrSurveyResponse.findAll({ attributes: ['id'] })).map((row) => row.id),
            ...(await HrSurveyAnswer.findAll({ attributes: ['id'] })).map((row) => row.id),
        ];
        expect(uuids.length).toBeGreaterThan(0);
        uuids.forEach((uuid) => expect(json).not.toContain(uuid));
        expect(json).not.toMatch(/staffId|responseId|"answers"/);
        [s1, s2, s3].forEach((staff) => {
            expect(json).not.toContain(staff.email);
        });
    });

    it('filtering by company shows only that company, even for staff who also belong to another', async () => {
        const position = await createAssignablePosition('Multiempresa');
        const { company: rolf } = await createCompanyWithYacht('Rolf Test', 'Yate Rolf Test');
        const { company: jhony } = await createCompanyWithYacht('Jhony Test', 'Yate Jhony Test');
        const onlyJhony = await Promise.all([1, 2, 3].map(() => createStaffFixture(position)));
        const both = await Promise.all([1, 2, 3].map(() => createStaffFixture(position)));
        await StaffCompany.bulkCreate([
            ...onlyJhony.map((staff) => ({ staffId: staff.id, companyId: jhony.id })),
            ...both.flatMap((staff) => [{ staffId: staff.id, companyId: jhony.id }, { staffId: staff.id, companyId: rolf.id }]),
        ]);
        const created = await request(app).post('/api/hr-surveys').set(bearer(adminToken)).send({
            name: 'Por empresa', startsAt: '2020-01-01', endsAt: '2099-12-31', active: true,
            positionIds: [Utils.encode(position.id)], questions: surveyQuestions(),
        });
        expect(created.status).toBe(201);
        for (const staff of onlyJhony) await submitAs(staff, created.body.surveyId, { choice: 'Malo', scale: 1, comment: 'Solo Jhony' });
        for (const staff of both) await submitAs(staff, created.body.surveyId, { choice: 'Bueno', scale: 5, comment: 'Ambas' });

        const results = (companyId) => request(app)
            .get(`/api/hr-surveys/${created.body.surveyId}/results${companyId ? `?companyId=${Utils.encode(companyId)}` : ''}`)
            .set(bearer(rrhhToken));
        const groupNames = (body) => body.report.byCompany.groups.filter((group) => group.invited).map((group) => group.name);

        const all = await results();
        expect(groupNames(all.body).sort()).toEqual(['Jhony Test', 'Rolf Test']);

        const filtered = await results(jhony.id);
        expect(filtered.status).toBe(200);
        expect(filtered.body.report.overall.responses).toBe(6);
        // Antes salía también "Rolf Test" (los 3 que están en ambas) y parecía mejor valorada dentro de Jhony.
        expect(groupNames(filtered.body)).toEqual(['Jhony Test']);
        expect(filtered.body.report.byCompany.groups[0].average).toBe(filtered.body.report.overall.average);
        const commentsOf = (body) => body.report.questions.find((question) => question.comments).comments.map(({ text }) => text);
        expect(commentsOf(all.body).sort()).toEqual(['Ambas', 'Ambas', 'Ambas', 'Solo Jhony', 'Solo Jhony', 'Solo Jhony']);

        // Los comentarios también respetan el filtro: en Rolf solo están los de quienes son de Rolf.
        const rolfOnly = await results(rolf.id);
        expect(rolfOnly.body.report.overall.responses).toBe(3);
        // Son 3 comentarios del mismo grupo: rrhh no los lee, el admin del panel sí.
        expect(commentsOf(rolfOnly.body)).toEqual([]);
        expect(rolfOnly.body.report.questions.find((question) => question.comments).reservedComments).toEqual([{ group: 'Multiempresa', count: 3 }]);
        const asAdmin = await request(app)
            .get(`/api/hr-surveys/${created.body.surveyId}/results?companyId=${Utils.encode(rolf.id)}`)
            .set(bearer(adminToken));
        expect(commentsOf(asAdmin.body)).toEqual(['Ambas', 'Ambas', 'Ambas']);
    });

    describe('fleet areas', () => {
        // Hotelería repartida en dos yates, Cubierta en uno, Mantenimiento chico y una agencia sin yate.
        async function areaSetup() {
            const hotel = await createAssignablePosition('Hotelería');
            const deck = await createAssignablePosition('Cubierta');
            const engine = await createAssignablePosition('Mantenimiento');
            const sales = await createAssignablePosition('Ventas');
            const { company: yachtA } = await createCompanyWithYacht('Flota A', 'Yate A');
            const { company: yachtB } = await createCompanyWithYacht('Flota B', 'Yate B');
            const { company: agency } = await createCompanyWithYacht('Agencia', 'Sin uso');
            await Yacht.destroy({ where: { companyId: agency.id } });

            const make = async (position, company, n) => {
                const staffs = await Promise.all(Array.from({ length: n }, () => createStaffFixture(position)));
                await StaffCompany.bulkCreate(staffs.map((staff) => ({ staffId: staff.id, companyId: company.id })));
                return staffs;
            };
            const groups = [
                [await make(hotel, yachtA, 3), 'Bueno', 5, 'Hotel'],
                [await make(hotel, yachtB, 3), 'Bueno', 5, 'Hotel'],
                [await make(deck, yachtA, 5), 'Malo', 1, 'Cubierta'],
                [await make(engine, yachtB, 2), 'Malo', 1, 'Máquinas'],
                [await make(sales, agency, 5), 'Bueno', 4, 'Agencia'],
            ];
            const created = await request(app).post('/api/hr-surveys').set(bearer(adminToken)).send({
                name: 'Por área', startsAt: '2020-01-01', endsAt: '2099-12-31', active: true,
                positionIds: [hotel, deck, engine, sales].map(({ id }) => Utils.encode(id)),
                questions: surveyQuestions(),
            });
            expect(created.status).toBe(201);
            for (const [staffs, choice, scale, comment] of groups) {
                for (const staff of staffs) await submitAs(staff, created.body.surveyId, { choice, scale, comment });
            }
            return { surveyHash: created.body.surveyId, hotel, deck, engine, sales, agency };
        }

        const results = (surveyHash, query = '') => request(app)
            .get(`/api/hr-surveys/${surveyHash}/results${query}`)
            .set(bearer(rrhhToken));

        it('groups only the fleet by area, joining every yacht, and leaves companies without a yacht out', async () => {
            const { surveyHash, hotel, engine, sales } = await areaSetup();
            const all = await results(surveyHash);
            expect(all.status).toBe(200);

            const { areas, byArea, overall } = all.body.report;
            expect(overall.responses).toBe(18);
            // Mantenimiento (2) no se ve sola y arrastra a Cubierta (5), la menor visible.
            expect(areas).toEqual([
                { id: Utils.encode(hotel.departamentId), name: 'Hotelería' },
                { id: 'others', name: 'Otras áreas', includes: ['Cubierta', 'Mantenimiento'] },
            ]);
            expect(byArea.groups.map(({ name, responses }) => [name, responses])).toEqual([['Hotelería', 6], ['Otras áreas', 7]]);
            expect(JSON.stringify(all.body)).not.toContain('Ventas');

            const hotelOnly = await results(surveyHash, `?areaId=${Utils.encode(hotel.departamentId)}`);
            expect(hotelOnly.status).toBe(200);
            expect(hotelOnly.body.report.overall.responses).toBe(6);
            expect(hotelOnly.body.report.byCompany.groups).toEqual([]);
            expect(hotelOnly.body.report.byArea.groups).toEqual([]);
            expect(hotelOnly.body.report.questions.find((question) => question.comments).comments)
                .toEqual(Array(6).fill({ text: 'Hotel', group: 'Hotelería', reserved: false }));

            const othersOnly = await results(surveyHash, '?areaId=others');
            expect(othersOnly.body.report.overall.responses).toBe(7);

            expect((await results(surveyHash, `?areaId=${Utils.encode(engine.departamentId)}`)).status).toBe(400);
            expect((await results(surveyHash, `?areaId=${Utils.encode(sales.departamentId)}`)).status).toBe(400);
        });

        it('exports the same cuts to the styled Excel', async () => {
            const { surveyHash, hotel, agency } = await areaSetup();

            const all = await downloadExcel(surveyHash);
            expect(all.status).toBe(200);
            expect(Object.keys(all.sheets)).toEqual(['Resumen', 'Por pregunta', 'Comentarios']);
            const resumen = all.sheets.Resumen;
            expect(resumen[1][1]).toBe('Por área · Todas las empresas');
            const rowOf = (rows, first) => rows.find((row) => row[0] === first);
            expect(rowOf(resumen, 'COMPARACIÓN ENTRE EMPRESAS')).toBeTruthy();
            expect(rowOf(resumen, 'COMPARACIÓN ENTRE ÁREAS DE LA FLOTA')).toBeTruthy();
            expect(rowOf(resumen, 'Hotelería').slice(0, 5)).toEqual(['Hotelería', 6, 6, 100, 5]);
            expect(rowOf(resumen, 'Otras áreas').slice(0, 3)).toEqual(['Otras áreas', 7, 7]);
            expect(resumen.some((row) => String(row[0]).includes('"Otras áreas" junta Cubierta, Mantenimiento'))).toBe(true);
            expect(all.text).not.toContain('Ventas');
            const header = all.sheets['Por pregunta'][5];
            expect(header).toEqual(expect.arrayContaining(['Pregunta', 'Promedio', 'Agencia', 'Área: Hotelería', 'Área: Otras áreas']));

            const hotelOnly = await downloadExcel(surveyHash, `?areaId=${Utils.encode(hotel.departamentId)}`);
            expect(hotelOnly.sheets.Resumen[1][1]).toBe('Por área · Área Hotelería (flota)');
            expect(rowOf(hotelOnly.sheets.Resumen, 'COMPARACIÓN ENTRE EMPRESAS')).toBeUndefined();
            expect(hotelOnly.sheets.Comentarios.slice(6).map((row) => row.slice(1, 4))).toEqual(Array(6).fill(['Hotelería', 'Hotel', 'Todos']));
            expect(hotelOnly.sheets['Por pregunta'][5]).not.toContain('Agencia');

            expect((await downloadExcel(surveyHash, `?companyId=${Utils.encode(agency.id)}&areaId=${Utils.encode(hotel.departamentId)}`)).status).toBe(400);
        });

        it('does not combine company and area', async () => {
            const { surveyHash, hotel, agency } = await areaSetup();
            const response = await results(surveyHash, `?companyId=${Utils.encode(agency.id)}&areaId=${Utils.encode(hotel.departamentId)}`);
            expect(response.status).toBe(400);

            const byCompany = await results(surveyHash, `?companyId=${Utils.encode(agency.id)}`);
            expect(byCompany.status).toBe(200);
            expect(byCompany.body.report.overall.responses).toBe(5);
            expect(byCompany.body.report.byArea.groups).toEqual([]);
        });
    });

    it('hides comments of a company with fewer than 3 responses', async () => {
        const position = await createAssignablePosition('Pocas');
        const { company } = await createCompanyWithYacht('Pocas Test', 'Yate Pocas Test');
        const staffs = await Promise.all([1, 2].map(() => createStaffFixture(position)));
        await StaffCompany.bulkCreate(staffs.map((staff) => ({ staffId: staff.id, companyId: company.id })));
        const created = await request(app).post('/api/hr-surveys').set(bearer(adminToken)).send({
            name: 'Pocas', startsAt: '2020-01-01', endsAt: '2099-12-31', active: true,
            positionIds: [Utils.encode(position.id)], questions: surveyQuestions(),
        });
        for (const staff of staffs) await submitAs(staff, created.body.surveyId, { choice: 'Malo', scale: 1, comment: 'Me reconocerían' });

        const response = await request(app)
            .get(`/api/hr-surveys/${created.body.surveyId}/results?companyId=${Utils.encode(company.id)}`)
            .set(bearer(rrhhToken));
        expect(response.status).toBe(200);
        expect(response.body.report.overall.masked).toBe(true);
        expect(response.body.report.questions.find((question) => question.comments).comments).toEqual([]);
        expect(JSON.stringify(response.body)).not.toContain('Me reconocerían');

        const excel = await downloadExcel(created.body.surveyId, `?companyId=${Utils.encode(company.id)}`);
        expect(excel.status).toBe(200);
        expect(excel.text).not.toContain('Me reconocerían');
        expect(excel.text).toContain('Los comentarios no se muestran: pocas respuestas');
    });

    it('groups the comments by fleet area and keeps small groups for gerencia', async () => {
        const { surveyHash } = await (async () => {
            const hotel = await createAssignablePosition('Hotelería');
            const deck = await createAssignablePosition('Cubierta');
            const sales = await createAssignablePosition('Ventas');
            const { company: yacht } = await createCompanyWithYacht('Flota C', 'Yate C');
            const { company: agency } = await createCompanyWithYacht('Agencia C', 'Sin uso');
            await Yacht.destroy({ where: { companyId: agency.id } });
            const make = async (position, company, n) => {
                const staffs = await Promise.all(Array.from({ length: n }, () => createStaffFixture(position)));
                await StaffCompany.bulkCreate(staffs.map((staff) => ({ staffId: staff.id, companyId: company.id })));
                return staffs;
            };
            const hotelStaff = await make(hotel, yacht, 5);
            const deckStaff = await make(deck, yacht, 5);
            const salesStaff = await make(sales, agency, 2);
            const created = await request(app).post('/api/hr-surveys').set(bearer(adminToken)).send({
                name: 'Comentarios por área', startsAt: '2020-01-01', endsAt: '2099-12-31', active: true,
                positionIds: [hotel, deck, sales].map(({ id }) => Utils.encode(id)), questions: surveyQuestions(),
            });
            for (const staff of hotelStaff) await submitAs(staff, created.body.surveyId, { choice: 'Bueno', scale: 5, comment: 'Hotel' });
            for (const [index, staff] of deckStaff.entries()) {
                await submitAs(staff, created.body.surveyId, { choice: 'Malo', scale: 2, ...(index < 2 ? { comment: 'Cubierta' } : {}) });
            }
            for (const staff of salesStaff) await submitAs(staff, created.body.surveyId, { choice: 'Bueno', scale: 4, comment: 'Agencia' });
            return { surveyHash: created.body.surveyId };
        })();

        const commentsFor = async (token) => (await request(app).get(`/api/hr-surveys/${surveyHash}/results`).set(bearer(token)))
            .body.report.questions.find((question) => question.comments);

        const asRrhh = await commentsFor(rrhhToken);
        expect(asRrhh.comments).toEqual(Array(5).fill({ text: 'Hotel', group: 'Hotelería', reserved: false }));
        expect(asRrhh.reservedComments).toEqual([{ group: 'Cubierta', count: 2 }, { group: 'Fuera de la flota', count: 2 }]);

        const asAdmin = await commentsFor(adminToken);
        expect(asAdmin.comments).toHaveLength(9);
        expect(asAdmin.comments.filter(({ reserved }) => reserved).map(({ group }) => group).sort())
            .toEqual(['Cubierta', 'Cubierta', 'Fuera de la flota', 'Fuera de la flota']);

        const excel = await downloadExcel(surveyHash);
        expect(excel.text).not.toContain('"Agencia"');
        expect(excel.text).toContain('Cubierta: 2 comentarios reservados para Gerencia.');
    });

    it('lets gerencia read the list and the results with the reserved comments, but not manage surveys', async () => {
        const { surveyHash } = await setup();
        const role = await Roles.create({ name: 'gerencia_uio' });
        const email = 'gerencia-results@example.com';
        await Users.create({ firstName: 'Gerencia', lastName: 'Results', email, password: TEST_USER.password, roleId: role.id, active: true });
        const login = await request(app).post('/api/auth/login').send({ email, password: TEST_USER.password });
        expect(login.status).toBe(200);
        const token = login.body.token;

        expect((await request(app).get('/api/hr-surveys').set(bearer(token))).status).toBe(200);
        const results = await request(app).get(`/api/hr-surveys/${surveyHash}/results`).set(bearer(token));
        expect(results.status).toBe(200);
        const comments = results.body.report.questions.find((question) => question.comments);
        expect(comments.comments).toEqual([{ text: 'Todo bien', group: 'Sin clasificar', reserved: true }]);
        expect(comments.reservedComments).toEqual([]);
        const excel = await request(app).get(`/api/hr-surveys/${surveyHash}/results/excel`).set(bearer(token));
        expect(excel.status).toBe(200);

        expect((await request(app).post('/api/hr-surveys').set(bearer(token)).send({ name: 'No' })).status).toBe(403);
        expect((await request(app).get(`/api/hr-surveys/${surveyHash}`).set(bearer(token))).status).toBe(403);
        expect((await request(app).post(`/api/hr-surveys/${surveyHash}/reset`).set(bearer(token))).status).toBe(403);
    });

    it('lets admin see the results too', async () => {
        const { surveyHash } = await setup();
        const response = await request(app).get(`/api/hr-surveys/${surveyHash}/results`).set(bearer(adminToken));
        expect(response.status).toBe(200);
        expect(response.body.survey.id).toBe(surveyHash);
    });

    it('lets psicologos see the results but not reset the responses', async () => {
        const { surveyHash } = await setup();
        const role = await Roles.create({ name: 'psicologos' });
        const email = 'psico-results@example.com';
        await Users.create({
            firstName: 'Psico',
            lastName: 'Results',
            email,
            password: TEST_USER.password,
            roleId: role.id,
            active: true,
        });
        const login = await request(app).post('/api/auth/login').send({ email, password: TEST_USER.password });
        expect(login.status).toBe(200);

        const results = await request(app).get(`/api/hr-surveys/${surveyHash}/results`).set(bearer(login.body.token));
        expect(results.status).toBe(200);
        const reset = await request(app).post(`/api/hr-surveys/${surveyHash}/reset`).set(bearer(login.body.token));
        expect(reset.status).toBe(403);
        expect(await HrSurveyResponse.count({ where: { surveyId: Utils.decode(surveyHash) } })).toBe(3);
    });

    it('returns 404 for an unknown survey and empty data for a draft', async () => {
        const missing = await request(app).get(`/api/hr-surveys/${Utils.encode(987654)}/results`).set(bearer(rrhhToken));
        expect(missing.status).toBe(404);

        const draft = await request(app).post('/api/hr-surveys').set(bearer(adminToken)).send({
            name: 'Borrador', questions: surveyQuestions(),
        });
        expect(draft.status).toBe(201);
        const response = await request(app).get(`/api/hr-surveys/${draft.body.surveyId}/results`).set(bearer(rrhhToken));
        expect(response.status).toBe(200);
        expect(response.body.survey.status).toBe('draft');
        expect(response.body.report.overall.responses).toBe(0);
        expect(response.body.report.questions[0].average).toBeNull();
    });
});
