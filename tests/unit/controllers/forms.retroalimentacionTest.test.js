jest.mock('@sendgrid/mail', () => ({ setApiKey: jest.fn(), send: jest.fn() }));
['operations/surveys/forms', 'catalogs/positions', 'catalogs/departaments', 'catalogs/yachts', 'catalogs/company', 'catalogs/staff', 'catalogs/users']
    .forEach((name) => jest.doMock(`../../../src/services/${name}.services`, () => ({})));
jest.mock('../../../src/models/mongoModels/Token.models', () => ({}));

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const sgMail = require('@sendgrid/mail');

process.env.JWT_SECRET = 'secreto-de-prueba';
const app = express().use(express.json()).use('/forms', require('../../../src/routes/operations/surveys/forms.routes'));

const post = (body, claims) => {
    const req = request(app).post('/forms/sendRetroalimentacion/test');
    if (claims) req.set('Authorization', `Bearer ${jwt.sign(claims, 'secreto-de-prueba', { algorithm: 'HS512' })}`);
    return req.send(body);
};
const admin = { id: 1, rol: 'admin', kind: 'user' };
const body = { to: 'ana@example.com', email: 'Hola\nmundo' };

describe('POST /forms/sendRetroalimentacion/test', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        sgMail.send.mockResolvedValue(undefined);
    });

    it.each([['sin token', undefined], ['rrhh', { id: 2, rol: 'rrhh', kind: 'user' }], ['staff con rol admin', { ...admin, kind: 'staff' }]])('rechaza %s', async (_n, claims) => {
        expect((await post(body, claims)).status).toBe(403);
        expect(sgMail.send).not.toHaveBeenCalled();
    });

    it('envía solo al correo indicado, sin copias', async () => {
        expect((await post(body, admin)).status).toBe(200);
        const msg = sgMail.send.mock.calls[0][0];
        expect(msg.to).toBe('ana@example.com');
        expect(msg.cc).toBeUndefined();
        expect(msg.subject).toContain('[PRUEBA]');
        expect(msg.html).toContain('>mundo</p>');
    });

    it.each([[{ ...body, to: 'ana' }], [{ ...body, to: ['a@b.co', 'c@d.co'] }], [{ ...body, email: ' ' }]])('valida los datos %j', async (bad) => {
        expect((await post(bad, admin)).status).toBe(400);
    });

    it('avisa si SendGrid falla', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        sgMail.send.mockRejectedValue(new Error('x'));
        expect((await post(body, admin)).status).toBe(502);
    });
});
