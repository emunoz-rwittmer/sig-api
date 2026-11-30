const fs = require('fs');

jest.mock('../../../../src/services/reports/bonoDesempeno.services', () => ({ getCumplimiento: jest.fn() }));
const Bono = require('../../../../src/services/reports/bonoDesempeno.services');
const { buildCumplimiento } = jest.requireActual('../../../../src/services/reports/bonoDesempeno.services');
const { generateBonoExcel } = require('../../../../src/controllers/reports/generateBonoExcel');

const cap = { id: 1, firstName: 'Ana', lastName: 'Mar', staff_position: { name: 'Capitán' } };
const marinero = { id: 2, firstName: 'Luis', lastName: 'Sol', staff_position: { name: 'Timonel / Marinero' } };
const row = (form, evaluated, evaluator, month, state = 'Completada') => ({
    formulario: { name: form }, evaluated, evaluator, state, updatedAt: new Date(2026, month, 10), respuestas: [{ answer: '5', score: 5 }],
});

describe('generateBonoExcel', () => {
    it('año completo con enviadas/caducadas y pendientes por criterio', async () => {
        const rows = [0, 4, 7, 10].flatMap((m) => [
            row('Evaluación Operaciones - Capitanes', 'Ana Mar', 'X', m),
            row('Evaluación Administrativa - Capitanes', 'Ana Mar', 'X', m),
            row('Evaluación Liderazgo - Capitanes', 'Ana Mar', 'X', m),
            row('Evaluación desempeño - Barman', 'Luis Sol', 'Ana Mar', m, m === 10 ? 'Caducada' : 'Completada'),
        ]);
        const incidents = [{ id: 1, staffId: 1, kind: 'memo', date: '2026-03-01', description: 'Tarde', createdBy: 'RRHH' }];
        Bono.getCumplimiento.mockResolvedValue(buildCumplimiento({ rows, staff: [cap, marinero], docs: [], incidents, anio: 2026, semestre: 0, withDetail: true }));

        const send = jest.fn();
        const res = { setHeader: jest.fn(), status: jest.fn(() => ({ send })) };
        const next = jest.fn();
        await generateBonoExcel({ query: { anio: '2026', semestre: '0' } }, res, next);

        expect(next).not.toHaveBeenCalled();
        expect(res.setHeader).toHaveBeenCalledWith('Content-Disposition', 'attachment; filename=bono_2026_anual_general.xlsx');
        if (process.env.BONO_XLSX_OUT) fs.writeFileSync(process.env.BONO_XLSX_OUT, send.mock.calls[0][0]);
        expect(send.mock.calls[0][0].length).toBeGreaterThan(0);
    });
});
