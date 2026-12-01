jest.mock('../../../src/mails/mailer', () => ({
    sendEmailNewOrder: jest.fn(),
    sendConfirmationEmail: jest.fn(),
    sendDispatchEmail: jest.fn(),
    sendEmailOrderNovelties: jest.fn().mockResolvedValue(),
}));
const { sendEmailOrderNovelties } = require('../../../src/mails/mailer');

const request = require('supertest');
const XLSX = require('xlsx');
const { bootTestApp, shutdownTestApp } = require('../../helpers/testApp');
const { createAuthenticatedUser } = require('../../helpers/auth');
const { createDepartment, createPosition, createCompanyWithYacht } = require('../../helpers/staffFixtures');
const Staff = require('../../../src/models/catalogs/staff.models');
const Order = require('../../../src/models/operations/orders/order.models');
const orderItems = require('../../../src/models/operations/orders/orderItems.models');
const Utils = require('../../../src/utils/Utils');

let app;
let token;
let fixtureCounter = 0;

const auth = (httpRequest) => httpRequest.set('Authorization', `Bearer ${token}`);
const suffix = () => {
    fixtureCounter += 1;
    return `${Date.now()}-${fixtureCounter}`;
};

beforeAll(async () => {
    app = await bootTestApp();
    token = await createAuthenticatedUser(app);
}, 60000);

afterAll(async () => {
    await shutdownTestApp();
});

async function createStaffFixture() {
    const dept = await createDepartment(`Dept-${suffix()}`);
    const pos = await createPosition(`Pos-${suffix()}`);
    const s = suffix();
    return Staff.create({
        firstName: 'TEST',
        lastName: `Orders${s}`,
        email: `orders-test-${s}@example.com`,
        cellPhone: '0966666666',
        password: 'Sup3rSecret!',
        departamentId: dept.id,
        positionId: pos.id,
        contractType: 'Fijo',
        active: true,
    });
}

async function createOrderFixture(overrides = {}) {
    const { company } = await createCompanyWithYacht(`Order Company ${suffix()}`);
    const staff = await createStaffFixture();
    return Order.create({
        companyId: company.id,
        userId: staff.id,
        name: `Pedido-${suffix()}`,
        status: 'en espera',
        guide: `GUIDE-${suffix()}`,
        ...overrides,
    });
}

async function createOrderItemFixture(orderId, overrides = {}) {
    return orderItems.create({
        orderId,
        product: `Producto-${suffix()}`,
        sku: `SKU-${suffix()}`,
        quantity: 10,
        originalQuantity: 10,
        status: 'en espera',
        ...overrides,
    });
}

function createExcelBuffer() {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([
        { sku: 'SKU-001', product: 'Producto Test', quantity: 5, originalQuantity: 5 },
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

describe('GET /api/orders — lista de órdenes', () => {
    it('devuelve 200 con la lista de órdenes', async () => {
        await createOrderFixture();

        const response = await auth(request(app).get('/api/orders'));

        expect(response.status).toBe(200);
        expect(Array.isArray(response.body)).toBe(true);
    });

    it('devuelve 403 sin JWT', async () => {
        const response = await request(app).get('/api/orders');

        expect(response.status).toBe(403);
    });
});

describe('GET /api/orders/:order_id — orden por ID', () => {
    it('devuelve 200 con la orden encontrada', async () => {
        const order = await createOrderFixture();

        const response = await auth(
            request(app).get(`/api/orders/${Utils.encode(order.id)}`)
        );

        expect(response.status).toBe(200);
        expect(response.body).toHaveProperty('id');
    });

    it('devuelve 400 con hashid inválido', async () => {
        const response = await auth(
            request(app).get('/api/orders/not-a-hashid')
        );

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('AppError');
    });

    it('devuelve 404 cuando la orden no existe', async () => {
        const response = await auth(
            request(app).get(`/api/orders/${Utils.encode(999999)}`)
        );

        expect(response.status).toBe(404);
        expect(response.body.error.code).toBe('AppError');
    });

    it('devuelve 403 sin JWT', async () => {
        const response = await request(app).get('/api/orders/any-id');

        expect(response.status).toBe(403);
    });
});

describe('PUT /api/orders/:order_id — actualizar orden', () => {
    it('devuelve 200 al actualizar la orden', async () => {
        const order = await createOrderFixture();

        const response = await auth(
            request(app)
                .put(`/api/orders/${Utils.encode(order.id)}`)
                .send({ status: 'procesado' })
        );

        expect(response.status).toBe(200);
        expect(response.body.data).toBe('resource updated successfully');
    });

    it('devuelve 400 con hashid inválido', async () => {
        const response = await auth(
            request(app).put('/api/orders/not-a-hashid').send({ status: 'procesado' })
        );

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('AppError');
    });

    it('devuelve 404 cuando la orden no existe', async () => {
        const response = await auth(
            request(app)
                .put(`/api/orders/${Utils.encode(999999)}`)
                .send({ status: 'procesado' })
        );

        expect(response.status).toBe(404);
        expect(response.body.error.code).toBe('AppError');
    });

    it('devuelve 403 sin JWT', async () => {
        const response = await request(app)
            .put('/api/orders/any-id')
            .send({});

        expect(response.status).toBe(403);
    });
});

describe('DELETE /api/orders/deleteItem/:item_id — eliminar item', () => {
    it('devuelve 200 al eliminar el item', async () => {
        const order = await createOrderFixture();
        const item = await createOrderItemFixture(order.id);

        const response = await auth(
            request(app).delete(`/api/orders/deleteItem/${Utils.encode(item.id)}`)
        );

        expect(response.status).toBe(200);
        expect(response.body.data).toBe('resource deleted successfully');
    });

    it('devuelve 400 con hashid inválido', async () => {
        const response = await auth(
            request(app).delete('/api/orders/deleteItem/not-a-hashid')
        );

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('AppError');
    });

    it('devuelve 404 cuando el item no existe', async () => {
        const response = await auth(
            request(app).delete(`/api/orders/deleteItem/${Utils.encode(999999)}`)
        );

        expect(response.status).toBe(404);
        expect(response.body.error.code).toBe('AppError');
    });

    it('devuelve 403 sin JWT', async () => {
        const response = await request(app).delete('/api/orders/deleteItem/any-id');

        expect(response.status).toBe(403);
    });
});

describe('POST /api/orders — crear orden', () => {
    it('devuelve 200 al crear una orden con Excel válido', async () => {
        const { company } = await createCompanyWithYacht(`PostCo-${suffix()}`);
        const staff = await createStaffFixture();
        const excelBuffer = createExcelBuffer();

        const response = await auth(
            request(app)
                .post('/api/orders')
                .field('companyId', Utils.encode(company.id))
                .field('userId', Utils.encode(staff.id))
                .field('name', `Pedido-${suffix()}`)
                .field('status', 'en espera')
                .field('guide', `GUIDE-${suffix()}`)
                .attach('file', excelBuffer, 'pedido.xlsx')
        );

        expect(response.status).toBe(200);
        expect(response.body.data).toBe('resource created successfully');
    });

    it('devuelve 400 sin archivo Excel', async () => {
        const { company } = await createCompanyWithYacht(`PostCo-${suffix()}`);
        const staff = await createStaffFixture();

        const response = await auth(
            request(app)
                .post('/api/orders')
                .field('companyId', Utils.encode(company.id))
                .field('userId', Utils.encode(staff.id))
                .field('status', 'en espera')
        );

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('AppError');
    });

    it('devuelve 400 con companyId hashid inválido', async () => {
        const excelBuffer = createExcelBuffer();

        const response = await auth(
            request(app)
                .post('/api/orders')
                .field('companyId', 'not-a-hashid')
                .field('userId', 'not-a-hashid')
                .field('status', 'en espera')
                .attach('file', excelBuffer, 'pedido.xlsx')
        );

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('AppError');
    });

    it('devuelve 403 sin JWT', async () => {
        const response = await request(app).post('/api/orders');

        expect(response.status).toBe(403);
    });
});

describe('PUT /api/orders/:order_id/items/:item_id/undelivered — marcar faltante como no entregado', () => {
    it('registra el faltante como no entregado y cierra el ítem', async () => {
        const order = await createOrderFixture();
        const item = await createOrderItemFixture(order.id, { quantity: 6, status: 'parcial' });

        const response = await auth(request(app).put(`/api/orders/${Utils.encode(order.id)}/items/${item.id}/undelivered`));

        expect(response.status).toBe(200);
        const refreshed = await orderItems.findByPk(item.id);
        expect(refreshed.undeliveredQuantity).toBe(4);
        expect(refreshed.quantity).toBe(6);
        expect(refreshed.status).toBe('ingresado');
    });

    it('un ítem en espera queda todo como no entregado', async () => {
        const order = await createOrderFixture();
        const item = await createOrderItemFixture(order.id, { quantity: 10, status: 'en espera' });

        const response = await auth(request(app).put(`/api/orders/${Utils.encode(order.id)}/items/${item.id}/undelivered`));

        expect(response.status).toBe(200);
        const refreshed = await orderItems.findByPk(item.id);
        expect(refreshed.quantity).toBe(0);
        expect(refreshed.undeliveredQuantity).toBe(10);
        expect(refreshed.status).toBe('ingresado');
    });

    it('devuelve 400 si el ítem no tiene faltante', async () => {
        const order = await createOrderFixture();
        const item = await createOrderItemFixture(order.id, { status: 'ingresado' });

        const response = await auth(request(app).put(`/api/orders/${Utils.encode(order.id)}/items/${item.id}/undelivered`));

        expect(response.status).toBe(400);
    });

    it('devuelve 404 si el ítem no es de ese pedido', async () => {
        const order = await createOrderFixture();
        const other = await createOrderFixture();
        const item = await createOrderItemFixture(other.id, { quantity: 6, status: 'parcial' });

        const response = await auth(request(app).put(`/api/orders/${Utils.encode(order.id)}/items/${item.id}/undelivered`));

        expect(response.status).toBe(404);
        expect((await orderItems.findByPk(item.id)).undeliveredQuantity).toBe(0);
    });

    it('devuelve 403 sin JWT', async () => {
        const response = await request(app).put(`/api/orders/${Utils.encode(1)}/items/1/undelivered`);
        expect(response.status).toBe(403);
    });
});

describe('Finalizar pedido con faltantes', () => {
    beforeEach(() => sendEmailOrderNovelties.mockClear());

    it('envía el correo de novedades si queda algún faltante', async () => {
        const order = await createOrderFixture({ status: 'Pendiente' });
        await createOrderItemFixture(order.id, { quantity: 6, status: 'parcial' });

        const response = await auth(
            request(app).put(`/api/orders/${Utils.encode(order.id)}`).send({ status: 'Procesado', guide: 'G-1' })
        );

        expect(response.status).toBe(200);
        expect(sendEmailOrderNovelties).toHaveBeenCalledTimes(1);
        expect(sendEmailOrderNovelties).toHaveBeenCalledWith(order.id);
    });

    it('envía el correo aunque todo lo faltante ya esté marcado como no entregado', async () => {
        const order = await createOrderFixture({ status: 'Pendiente' });
        await createOrderItemFixture(order.id, { quantity: 6, undeliveredQuantity: 4, status: 'ingresado' });

        await auth(request(app).put(`/api/orders/${Utils.encode(order.id)}`).send({ status: 'Procesado', guide: 'G-1' }));

        expect(sendEmailOrderNovelties).toHaveBeenCalledWith(order.id);
    });

    it('no envía correo si todo llegó', async () => {
        const order = await createOrderFixture({ status: 'Pendiente' });
        await createOrderItemFixture(order.id, { status: 'ingresado' });

        await auth(request(app).put(`/api/orders/${Utils.encode(order.id)}`).send({ status: 'Procesado', guide: 'G-1' }));

        expect(sendEmailOrderNovelties).not.toHaveBeenCalled();
    });

    it('el cuadre de despacho cuenta lo recibido de los ítems parciales', async () => {
        const order = await createOrderFixture({ status: 'Procesado' });
        await createOrderItemFixture(order.id, { quantity: 6, status: 'parcial' });

        const response = await auth(request(app).get(`/api/orders/${Utils.encode(order.id)}/dispatch-summary`));

        expect(response.status).toBe(200);
        expect(response.body[0].entered).toBe(6);
    });
});

describe('GET /api/orders/:order_id/novelties-pdf', () => {
    it('devuelve el PDF de novedades', async () => {
        const order = await createOrderFixture({ status: 'Procesado' });
        await createOrderItemFixture(order.id, { quantity: 6, status: 'parcial' });
        await createOrderItemFixture(order.id, { quantity: 8, undeliveredQuantity: 2, status: 'ingresado' });

        const response = await auth(
            request(app).get(`/api/orders/${Utils.encode(order.id)}/novelties-pdf`)
                .buffer(true).parse((res, done) => { const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => done(null, Buffer.concat(chunks))); })
        );

        expect(response.status).toBe(200);
        expect(response.headers['content-type']).toContain('application/pdf');
        expect(response.body.subarray(0, 4).toString()).toBe('%PDF');
    });

    it('devuelve 404 si el pedido no existe', async () => {
        const response = await auth(request(app).get(`/api/orders/${Utils.encode(999999)}/novelties-pdf`));
        expect(response.status).toBe(404);
    });
});
