const { buildCumplimiento, criterionOf } = require('../../../../src/services/reports/bonoDesempeno.services');

const cap = { id: 1, firstName: 'Ana', lastName: 'Mar', staff_position: { name: 'Capitán' } };
const marinero = { id: 2, firstName: 'Luis', lastName: 'Sol', staff_position: { name: 'Timonel / Marinero' } };
const row = (form, evaluated, month, answer, state = 'Completada') => ({
    formulario: { name: form },
    evaluated,
    state,
    updatedAt: new Date(2026, month, 10),
    respuestas: [{ answer, score: Number(answer) }],
});
const base = { docs: [], incidents: [], anio: 2026, semestre: 1 };

describe('criterionOf', () => {
    it('mapea los formularios por nombre', () => {
        expect(criterionOf('Evaluación Operaciones - Capitanes')).toBe('cap_operaciones');
        expect(criterionOf('Evaluación Administrativa - Capitanes')).toBe('cap_administrativa');
        expect(criterionOf('Evaluación Liderazgo - Capitanes')).toBe('cap_liderazgo');
        expect(criterionOf('Servicio de Hotelería')).toBe('crew_hoteleria');
        expect(criterionOf('Evaluación desempeño - Barman')).toBe('crew_capitan');
        expect(criterionOf('Evaluación Barman')).toBeNull();
    });
});

describe('buildCumplimiento', () => {
    const allCap = (m, a) => [
        row('Evaluación Operaciones - Capitanes', 'Ana Mar', m, a),
        row('Evaluación Administrativa - Capitanes', 'Ana Mar', m, a),
        row('Evaluación Liderazgo - Capitanes', 'Ana Mar', m, a),
    ];

    it('capitán con 5 en ambos trimestres, sin docs ni memos pendientes es apto', () => {
        const rows = [...allCap(0, '5'), ...allCap(4, '5')];
        const [p] = buildCumplimiento({ ...base, rows, staff: [cap] }).personas;
        expect(p.nota).toBe(5);
        expect(p.apto).toBe(true);
    });

    it('pondera 40/40/20 y promedia los dos trimestres', () => {
        const rows = [
            row('Evaluación Operaciones - Capitanes', 'Ana Mar', 0, '5'),
            row('Evaluación Administrativa - Capitanes', 'Ana Mar', 0, '4'),
            row('Evaluación Liderazgo - Capitanes', 'Ana Mar', 0, '5'),
            ...allCap(4, '5'),
        ];
        const [p] = buildCumplimiento({ ...base, rows, staff: [cap] }).personas;
        expect(p.trimestres[0].valor).toBe(4.6); // 0.4*5 + 0.4*4 + 0.2*5
        expect(p.nota).toBe(4.8);
        expect(p.apto).toBe(true);
    });

    it('año completo: 4 trimestres y nota promedio de los cuatro', () => {
        const rows = [...allCap(0, '5'), ...allCap(4, '5'), ...allCap(7, '4'), ...allCap(10, '4')];
        const [p] = buildCumplimiento({ ...base, semestre: 0, rows, staff: [cap] }).personas;
        expect(p.trimestres.map((t) => t.trimestre)).toEqual(['T1', 'T2', 'T3', 'T4']);
        expect(p.trimestres.map((t) => t.valor)).toEqual([5, 5, 4, 4]);
        expect(p.nota).toBe(4.5);
    });

    it('cumplimiento = evaluaciones que la persona respondió en el periodo; menos de 100 % no es apto', () => {
        const asEvaluator = (state, month) => ({ ...row('Evaluación desempeño - Barman', 'Luis Sol', month, '5', state), evaluator: 'Ana Mar' });
        const rows = [
            ...allCap(0, '5'), ...allCap(4, '5'),
            asEvaluator('Completada', 1), asEvaluator('Completada', 2), asEvaluator('Completada', 3), asEvaluator('Caducada', 3),
            asEvaluator('Caducada', 8), // fuera del semestre 1
        ];
        const p = buildCumplimiento({ ...base, rows, staff: [cap, marinero] }).personas.find((x) => x.staffId === 1);
        expect(p.cumplimiento).toEqual({ completadas: 3, caducadas: 1, porcentaje: 75 });
        expect(p.apto).toBe(false);
        expect(p.razones).toEqual(['Cumplimiento 75% (se exige 100%): 1 evaluación(es) caducada(s)']);
        // Sin evaluaciones asignadas para responder: no lo descalifica.
        const luis = buildCumplimiento({ ...base, rows, staff: [cap, marinero] }).personas.find((x) => x.staffId === 2);
        expect(luis.cumplimiento.porcentaje).toBeNull();
    });

    it('un memo o un documento vencido descalifica aunque la nota sea 5', () => {
        const rows = [...allCap(0, '5'), ...allCap(4, '5')];
        const incidents = [{ id: 9, staffId: 1, kind: 'memo', date: '2026-02-01' }];
        const docs = [{ staffId: 1, status: 'expired', document: { name: 'Licencia' } }];
        const [p] = buildCumplimiento({ ...base, rows, staff: [cap], incidents, docs }).personas;
        expect(p.apto).toBe(false);
        expect(p.razones).toHaveLength(2);
    });

    it('los documentos se evalúan al cierre del periodo: vence en septiembre = cumple en el 1er semestre, no en el 2do', () => {
        const docs = [{ staffId: 1, status: 'expired', file: 'x.pdf', expiryDate: '2026-09-15', document: { name: 'Licencia' } }];
        const hoy = new Date(2026, 11, 15);
        const s1 = buildCumplimiento({ ...base, rows: [...allCap(0, '5'), ...allCap(4, '5')], staff: [cap], docs, hoy }).personas[0];
        expect(s1.documentos.porcentaje).toBe(100);
        expect(s1.apto).toBe(true);
        const s2 = buildCumplimiento({ ...base, semestre: 2, rows: [...allCap(6, '5'), ...allCap(9, '5')], staff: [cap], docs, hoy }).personas[0];
        expect(s2.documentos.porcentaje).toBe(0);
        expect(s2.documentos.pendientes).toEqual([{ nombre: 'Licencia', estado: 'expired' }]);
        expect(s2.apto).toBe(false);
    });

    it('con historial usa la versión cargada al cierre: vencida y renovada después del cierre no cumple', () => {
        const docs = [{ id: 7, staffId: 1, status: 'valid', file: 'nuevo.pdf', expiryDate: '2027-10-01', uploadedAt: '2026-10-10', document: { name: 'Licencia' } }];
        const docHistory = [{ staffDocumentationId: 7, status: 'valid', file: 'viejo.pdf', expiryDate: '2026-09-15', uploadedAt: '2025-09-01' }];
        const s2 = { ...base, semestre: 2, rows: [...allCap(6, '5'), ...allCap(7, '5')], staff: [cap], docs, docHistory };
        // A fin de septiembre estaba cargada la versión vieja, ya vencida.
        expect(buildCumplimiento({ ...s2, hoy: new Date(2026, 8, 30) }).personas[0].documentos.porcentaje).toBe(0);
        // Al cierre del semestre ya estaba la renovación.
        expect(buildCumplimiento({ ...s2, hoy: new Date(2027, 0, 5) }).personas[0].documentos.porcentaje).toBe(100);
        // 1er semestre: la versión vieja seguía vigente al 30/06.
        const s1 = buildCumplimiento({ ...base, rows: [...allCap(0, '5'), ...allCap(4, '5')], staff: [cap], docs, docHistory, hoy: new Date(2026, 11, 15) });
        expect(s1.personas[0].documentos.porcentaje).toBe(100);
    });

    it('hotelería es informativa: sin datos no bloquea y no pondera, pero sus notas se conservan', () => {
        const rows = [
            row('Evaluación desempeño - Timoneles/Marineros', 'Luis Sol', 0, '5'), row('Evaluación desempeño - Timoneles/Marineros', 'Luis Sol', 4, '5'),
            row('Servicio de Hotelería', 'Luis Sol', 0, '1'),
        ];
        const [p] = buildCumplimiento({ ...base, rows, staff: [marinero] }).personas;
        expect(p.rol).toBe('tripulante');
        expect(p.nota).toBe(5); // la hotelería con 1 no baja la nota
        expect(p.apto).toBe(true);
        expect(p.criterios.find((c) => c.key === 'crew_hoteleria').valor).toBe(1);
        expect(p.evaluaciones).toHaveLength(3);
    });

    it('expone cargo y los yates donde fue evaluado', () => {
        const mk = (m, yate) => ({ ...row('Evaluación desempeño - Timoneles/Marineros', 'Luis Sol', m, '5'), empresa: { yacht: { name: yate } } });
        const [p] = buildCumplimiento({ ...base, rows: [mk(0, 'Alba'), mk(1, 'Alba'), mk(4, 'Brisa')], staff: [marinero] }).personas;
        expect(p.cargo).toBe('Timonel / Marinero');
        expect(p.yates.sort()).toEqual(['Alba', 'Brisa']);
    });

    it('quien ingresó después del 1 de enero no estuvo todos los trimestres y no es apto', () => {
        const rows = [...allCap(0, '5'), ...allCap(4, '5')];
        const tarde = { ...cap, dateEntry: new Date(2026, 1, 15) };
        const [p] = buildCumplimiento({ ...base, rows, staff: [tarde] }).personas;
        expect(p.todoElAnio).toBe(false);
        expect(p.apto).toBe(false);
        const [ok] = buildCumplimiento({ ...base, rows, staff: [{ ...cap, dateEntry: new Date(2025, 5, 1) }] }).personas;
        expect(ok.apto).toBe(true);
        expect(ok.fechaIngreso).toBe('2025-06-01');
    });

    it('ignora evaluaciones caducadas y fuera del semestre', () => {
        const rows = [row('Evaluación Operaciones - Capitanes', 'Ana Mar', 0, '5', 'Caducada'), row('Evaluación Operaciones - Capitanes', 'Ana Mar', 8, '5')];
        expect(buildCumplimiento({ ...base, rows, staff: [cap] }).personas).toHaveLength(0);
    });
});
