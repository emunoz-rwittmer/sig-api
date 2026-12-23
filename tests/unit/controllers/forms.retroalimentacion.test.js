jest.mock('@sendgrid/mail', () => ({ setApiKey: jest.fn(), send: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../src/services/operations/surveys/forms.services', () => ({}));
jest.mock('../../../src/services/catalogs/positions.services', () => ({}));
jest.mock('../../../src/services/catalogs/departaments.services', () => ({}));
jest.mock('../../../src/services/catalogs/yachts.services', () => ({}));
jest.mock('../../../src/services/catalogs/company.services', () => ({}));
jest.mock('../../../src/services/catalogs/staff.services', () => ({ getStaffById: jest.fn() }));
jest.mock('../../../src/services/catalogs/users.services', () => ({ getUserById: jest.fn() }));

const sgMail = require('@sendgrid/mail');
const StaffService = require('../../../src/services/catalogs/staff.services');
const UserService = require('../../../src/services/catalogs/users.services');
const Utils = require('../../../src/utils/Utils');
const { sendRetroalimentation } = require('../../../src/controllers/operations/surveys/forms.controller');

const send = async (evaluadoId, userEmail = 'rrhh@example.com') => {
    StaffService.getStaffById.mockResolvedValue({ email: 'juan@example.com' });
    UserService.getUserById.mockResolvedValue({ email: userEmail });
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await sendRetroalimentation({ body: { evaluadoId, userId: Utils.encode(3), email: 'Hola' } }, res);
    expect(res.status).toHaveBeenCalledWith(200);
    return sgMail.send.mock.calls[0][0];
};

describe('sendRetroalimentation', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        sgMail.send.mockResolvedValue(undefined);
    });

    it.each([['numérico (Cumplimiento bono)', () => 12], ['codificado (Seguimiento)', () => Utils.encode(12)]])('acepta el id %s', async (_n, id) => {
        const msg = await send(id());
        expect(StaffService.getStaffById).toHaveBeenCalledWith(12);
        expect(msg.to).toBe('juan@example.com');
        expect(msg.cc).toEqual(['rrhh@example.com', 'mirian@rwittmer.com', 'belen@rwittmer.com']);
    });

    it('no repite la copia si quien envía es Belén', async () => {
        const msg = await send(12, 'Belen@rwittmer.com');
        expect(msg.cc).toEqual(['Belen@rwittmer.com', 'mirian@rwittmer.com']);
    });
});
