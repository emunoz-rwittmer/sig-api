jest.mock('@sendgrid/mail', () => ({
    setApiKey: jest.fn(),
    send: jest.fn().mockResolvedValue(undefined),
}));

const sgMail = require('@sendgrid/mail');
const { sendEmailNuevaSolicitud } = require('../../../src/mails/mailer');

const dataMail = { staff: 'Juan Perez', formato: 'Solicitud ticket trimestral' };
const TICKET_CC = [
    'javier@tiptoptravel.ec',
    'mirian@rwittmer.com',
    'marjuri@rwittmer.com',
    'rosa@tiptoptravel.ec',
    'lorena@tiptoptravel.ec',
];

describe('sendEmailNuevaSolicitud', () => {
    beforeEach(() => jest.clearAllMocks());

    it.each([1, 2])('las solicitudes de ticket aéreo (formato %i) copian a la agencia, incluida Lorena', async (formatId) => {
        await sendEmailNuevaSolicitud(formatId, dataMail, [], 'yate@rwittmer.com');

        const msg = sgMail.send.mock.calls[0][0];
        expect(msg.to).toEqual(['belen@rwittmer.com']);
        expect(msg.cc).toEqual(TICKET_CC);
    });

    it.each([
        [5, true, ['mirian@rwittmer.com']],
        [5, false, undefined],
        [6, true, ['mirian@rwittmer.com']],
        [6, false, undefined],
    ])('anticipo y préstamo copian a Mirian solo si es de GPS (formato %i, GPS: %s)', async (formatId, isGps, cc) => {
        await sendEmailNuevaSolicitud(formatId, dataMail, [], 'yate@rwittmer.com', isGps);

        const msg = sgMail.send.mock.calls[0][0];
        expect(msg.to).toEqual(['belen@rwittmer.com']);
        expect(msg.cc).toEqual(cc);
    });

    it('los demás formatos no copian a Lorena', async () => {
        await sendEmailNuevaSolicitud(12, { ...dataMail, formato: 'Solicitud vacaciones' }, [], 'yate@rwittmer.com');

        expect(sgMail.send.mock.calls[0][0].cc).toEqual(['mirian@rwittmer.com']);
    });
});
