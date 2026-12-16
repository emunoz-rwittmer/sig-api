jest.mock('../../../src/models/catalogs/staffDocumentation.models', () => ({ findAll: jest.fn(), update: jest.fn() }));
jest.mock('../../../src/models/catalogs/documentation.models', () => ({}));
jest.mock('../../../src/models/catalogs/staff.models', () => ({}));
jest.mock('../../../src/mails/mailer', () => ({
    sendEmailEvaluationCrew: jest.fn(),
    sendEmailCommentCard: jest.fn(),
    sendEmailStaffDocumentExpiring: jest.fn(),
}));
jest.mock('../../../src/utils/Utils', () => ({ encode: jest.fn((id) => `encoded-${id}`) }));
jest.mock('../../../src/models/operations/comentCard/cardYacht.models', () => ({}));
jest.mock('../../../src/models/operations/comentCard/cardQR.models', () => ({}));
jest.mock('../../../src/models/operations/surveys/shipmentDates.models', () => ({ findAll: jest.fn() }));
jest.mock('../../../src/models/catalogs/staffCompany.models', () => ({}));
jest.mock('../../../src/models/catalogs/company.models', () => ({}));
jest.mock('../../../src/models/catalogs/yacht.models', () => ({}));
jest.mock('../../../src/models/operations/surveys/formRespond.models', () => ({ findAll: jest.fn(), bulkCreate: jest.fn() }));
jest.mock('../../../src/models/catalogs/positions.models', () => ({}));
jest.mock('../../../src/models/operations/surveys/weeklyEvaluationSetting.models', () => ({ findAll: jest.fn(), findOrCreate: jest.fn() }));
jest.mock('../../../src/models/operations/surveys/form.models', () => ({ findAll: jest.fn() }));
jest.mock('../../../src/utils/database', () => ({}));
jest.mock('../../../src/models/bar/cruises.models', () => ({}));
jest.mock('../../../src/models/bar/passenger.models', () => ({}));
jest.mock('../../../src/models/bar/consumerCardCount.model', () => ({}));
jest.mock('../../../src/models/bar/consumerCard.models', () => ({}));
jest.mock('../../../src/models/bar/cortecyCard.models', () => ({}));

const moment = require('moment');
const StaffDocumentation = require('../../../src/models/catalogs/staffDocumentation.models');
const {
    sendEmailStaffDocumentExpiring,
} = require('../../../src/mails/mailer');
const CronJobs = require('../../../src/controllers/cronJobs.controller');

function buildRecord({
    id,
    expiryDate,
    notifiedStage = null,
    staffActive = true,
    yachts = [{ id: 10, name: 'TIP TOP II', email: 'tiptopii@rwittmer.com' }],
}) {
    return {
        id,
        expiryDate,
        notifiedStage,
        staff: staffActive ? {
            id: 1,
            firstName: 'Juan',
            lastName: 'Perez',
            email: 'juan@example.com',
            companies: yachts.map((yacht) => ({ company: { yacht } })),
        } : null,
        document: { id: 5, name: 'Cedula' },
        update: jest.fn(function (data) {
            Object.assign(this, data);
            return Promise.resolve(this);
        }),
    };
}

describe('checkExpiringStaffDocuments', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        sendEmailStaffDocumentExpiring.mockResolvedValue(undefined);
    });

    const runWith = async (records) => {
        StaffDocumentation.findAll.mockResolvedValue(records);
        await CronJobs.checkExpiringStaffDocuments();
    };

    it.each([
        [90, '90'],
        [31, '90'],
        [30, '30'],
        [1, '30'],
        [0, 'expired'],
        [-2, 'expired'],
    ])('con %i días restantes avisa la etapa "%s"', async (days, stage) => {
        const record = buildRecord({ id: 1, expiryDate: moment().add(days, 'days').toDate() });

        await runWith([record]);

        expect(sendEmailStaffDocumentExpiring).toHaveBeenCalledTimes(1);
        expect(sendEmailStaffDocumentExpiring.mock.calls[0][2]).toBe(stage);
        expect(record.update).toHaveBeenCalledWith(expect.objectContaining({ notifiedStage: stage }));
    });

    it('ignora documentos a más de 90 días de caducar', async () => {
        await runWith([buildRecord({ id: 2, expiryDate: moment().add(91, 'days').toDate() })]);

        expect(sendEmailStaffDocumentExpiring).not.toHaveBeenCalled();
    });

    it('no reenvía si ya se notificó esa misma etapa', async () => {
        const record = buildRecord({ id: 3, expiryDate: moment().add(20, 'days').toDate(), notifiedStage: '30' });

        await runWith([record]);

        expect(sendEmailStaffDocumentExpiring).not.toHaveBeenCalled();
        expect(record.update).not.toHaveBeenCalled();
    });

    it.each([
        ['90', 20, '30'],
        ['30', 0, 'expired'],
        ['7', 0, 'expired'],
    ])('avanza de "%s" a la siguiente etapa', async (notifiedStage, days, stage) => {
        const record = buildRecord({ id: 4, expiryDate: moment().add(days, 'days').toDate(), notifiedStage });

        await runWith([record]);

        expect(record.update).toHaveBeenCalledWith(expect.objectContaining({ notifiedStage: stage }));
    });

    it('no reenvía la etapa "30" a documentos ya avisados con la etapa urgente anterior ("7")', async () => {
        const record = buildRecord({ id: 5, expiryDate: moment().add(5, 'days').toDate(), notifiedStage: '7' });

        await runWith([record]);

        expect(sendEmailStaffDocumentExpiring).not.toHaveBeenCalled();
    });

    it('pasa los barcos con correo del tripulante para copiarlos en el aviso', async () => {
        const tipTopII = { id: 10, name: 'TIP TOP II', email: 'tiptopii@rwittmer.com' };
        const sinCorreo = { id: 11, name: 'SIN CORREO', email: null };
        const record = buildRecord({ id: 6, expiryDate: moment().add(20, 'days').toDate(), yachts: [tipTopII, sinCorreo] });

        await runWith([record]);

        expect(sendEmailStaffDocumentExpiring.mock.calls[0][4]).toEqual([tipTopII]);
    });

    it('re-sincroniza status expired/expiring/valid solo de documentos con archivo', async () => {
        const { Op } = require('sequelize');

        await runWith([]);

        const calls = StaffDocumentation.update.mock.calls;
        expect(calls.map(([values]) => values.status)).toEqual(['expired', 'expiring', 'valid']);
        calls.forEach(([values, { where }]) => {
            expect(where.file).toEqual({ [Op.not]: null });
            expect(where.status).toEqual({ [Op.ne]: values.status });
        });

        const today = moment().startOf('day');
        const [, expiring, valid] = calls.map(([, { where }]) => where.expiryDate);
        expect(moment(expiring[Op.gte]).isSame(today)).toBe(true);
        expect(moment(expiring[Op.lt]).diff(today, 'days')).toBe(31);
        expect(moment(valid[Op.gte]).diff(today, 'days')).toBe(31);
    });

    it('sigue notificando aunque falle la sincronización de status', async () => {
        StaffDocumentation.update.mockRejectedValueOnce(new Error('db'));

        await runWith([buildRecord({ id: 11, expiryDate: moment().add(3, 'days').toDate() })]);

        expect(sendEmailStaffDocumentExpiring).toHaveBeenCalledTimes(1);
    });

    it('si falla el correo de un documento, no lo marca y sigue con los demás', async () => {
        const failing = buildRecord({ id: 20, expiryDate: moment().add(3, 'days').toDate() });
        const ok = buildRecord({ id: 21, expiryDate: moment().add(3, 'days').toDate() });
        sendEmailStaffDocumentExpiring.mockRejectedValueOnce(new Error('smtp'));

        await runWith([failing, ok]);

        expect(failing.update).not.toHaveBeenCalled();
        expect(ok.update).toHaveBeenCalledWith(expect.objectContaining({ notifiedStage: '30' }));
    });
});
