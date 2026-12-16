jest.mock('@sendgrid/mail', () => ({
    setApiKey: jest.fn(),
    send: jest.fn().mockResolvedValue(undefined),
}));

const moment = require('moment');
const sgMail = require('@sendgrid/mail');
const { buildDocumentExpiringRecipients, sendEmailStaffDocumentExpiring } = require('../../../src/mails/mailer');

const staff = { firstName: 'Juan', lastName: 'Perez', email: 'juan@example.com' };
const yacht = { id: 10, name: 'TIP TOP II', email: 'tiptopii@rwittmer.com' };

describe('buildDocumentExpiringRecipients', () => {
    it('envía al tripulante con copia al barco, Mirian y Belén', () => {
        expect(buildDocumentExpiringRecipients(staff, [yacht])).toEqual({
            to: ['juan@example.com'],
            cc: ['tiptopii@rwittmer.com', 'mirian@rwittmer.com', 'belen@rwittmer.com'],
        });
    });

    it('si el tripulante no tiene correo, el destinatario principal es Belén', () => {
        expect(buildDocumentExpiringRecipients({ ...staff, email: null }, [yacht])).toEqual({
            to: ['belen@rwittmer.com'],
            cc: ['tiptopii@rwittmer.com', 'mirian@rwittmer.com'],
        });
    });

    it('no repite direcciones (SendGrid las rechaza)', () => {
        const repeated = { id: 11, name: 'OTRO', email: 'TipTopII@rwittmer.com ' };
        expect(buildDocumentExpiringRecipients(staff, [yacht, repeated]).cc).toEqual([
            'tiptopii@rwittmer.com', 'mirian@rwittmer.com', 'belen@rwittmer.com',
        ]);
    });
});

describe('sendEmailStaffDocumentExpiring', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        sgMail.send.mockResolvedValue(undefined);
    });

    it('un solo correo al tripulante, el barco, Mirian y Belén (sin Edison)', async () => {
        await sendEmailStaffDocumentExpiring(staff, { name: 'Cédula' }, '90', moment().add(90, 'days').toDate(), [yacht]);

        expect(sgMail.send).toHaveBeenCalledTimes(1);
        const msg = sgMail.send.mock.calls[0][0];
        expect(msg.to).toEqual(['juan@example.com']);
        expect(msg.cc).toEqual(['tiptopii@rwittmer.com', 'mirian@rwittmer.com', 'belen@rwittmer.com']);
        expect(msg.subject).toBe('Documento por caducar: Cédula - Juan Perez');
        expect(msg.html).toContain('caduca en 90 días');
        expect(msg.html).toContain('TIP TOP II');
    });

    it('el día que vence dice "vence hoy"', async () => {
        await sendEmailStaffDocumentExpiring(staff, { name: 'Cédula' }, 'expired', new Date(), [yacht]);

        const msg = sgMail.send.mock.calls[0][0];
        expect(msg.subject).toBe('Documento vencido: Cédula - Juan Perez');
        expect(msg.html).toContain('vence hoy');
    });

    it('propaga el error de SendGrid para que el cron no marque el aviso', async () => {
        sgMail.send.mockRejectedValueOnce(new Error('sendgrid'));
        await expect(
            sendEmailStaffDocumentExpiring(staff, { name: 'Cédula' }, '90', new Date(), [yacht])
        ).rejects.toThrow('sendgrid');
    });
});
