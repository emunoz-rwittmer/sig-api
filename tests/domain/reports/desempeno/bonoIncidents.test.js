const { bootTestApp, shutdownTestApp } = require('../../../helpers/testApp');
const { createDepartment, createPosition } = require('../../../helpers/staffFixtures');
const Staff = require('../../../../src/models/catalogs/staff.models');
const { createIncident, listIncidents } = require('../../../../src/services/reports/bonoDesempeno.services');

beforeAll(async () => {
    await bootTestApp();
}, 60000);

afterAll(async () => {
    await shutdownTestApp();
});

describe('bonoDesempeno listIncidents', () => {
    it('devuelve los memos del año con persona, cargo y quién lo registró', async () => {
        const sfx = `${Date.now()}`;
        const department = await createDepartment(`Cubierta Memo ${sfx}`);
        const position = await createPosition(`Capitán ${sfx}`);
        const staff = await Staff.create({
            firstName: `Memo${sfx}`,
            lastName: 'Prueba Uno',
            email: `memo-${sfx}@example.com`,
            cellPhone: '0966666666',
            password: 'Sup3rSecret!',
            departamentId: department.id,
            positionId: position.id,
            contractType: 'Fijo',
            active: true,
        });

        await createIncident({ staffId: staff.id, kind: 'memo', date: '2022-05-10', description: 'Llegó tarde al zarpe', createdBy: 'Ana RRHH' });
        await createIncident({ staffId: staff.id, kind: 'reglamento', date: '2021-05-10', description: 'Otro año' });

        const result = await listIncidents({ anio: 2022 });
        const mine = result.filter((i) => i.persona === `Memo${sfx} Prueba Uno`);

        expect(mine).toHaveLength(1);
        expect(mine[0]).toMatchObject({
            kind: 'memo',
            date: '2022-05-10',
            description: 'Llegó tarde al zarpe',
            createdBy: 'Ana RRHH',
            cargo: `Capitán ${sfx}`,
        });
        expect(mine[0].createdAt).toBeTruthy();
    });
});
