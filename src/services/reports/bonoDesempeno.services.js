const { Op } = require('sequelize');
const EvaluationService = require('../operations/surveys/evaluations.services');
const Staff = require('../../models/catalogs/staff.models');
const Positions = require('../../models/catalogs/positions.models');
const StaffDocumentation = require('../../models/catalogs/staffDocumentation.models');
const Documentation = require('../../models/catalogs/documentation.models');
const BonusIncident = require('../../models/reports/bonusIncident.models');
const StaffDocumentationHistory = require('../../models/catalogs/staffDocumentationHistory.models');

// Reglas del bono (ver "reglas para el bono.xlsx"). La nota mínima y el 100 %
// de documentos las definió RRHH; los pesos salen del Excel.
const MIN_SCORE = 4.8;
const CRITERIA = {
    cap_operaciones: { role: 'capitan', label: 'Evaluación Operaciones - Capitanes', weight: 0.4, frecuencia: 'Cada desembarque' },
    cap_administrativa: { role: 'capitan', label: 'Evaluación Administrativa - Capitanes', weight: 0.4, frecuencia: '1 vez cada 3 semanas (relevos)' },
    cap_liderazgo: { role: 'capitan', label: 'Evaluación Liderazgo - Capitanes', weight: 0.2, frecuencia: 'Semanal' },
    crew_capitan: { role: 'tripulante', label: 'Evaluación del capitán', weight: 1, frecuencia: 'Cada desembarque' },
    // Informativo: se registra y se exporta pero no pondera ni exige datos (nadie la tiene aún).
    // Para reactivarla: capitán 0.5, hotelería 0.5 y quitar `informativo`.
    crew_hoteleria: { role: 'tripulante', label: 'Evaluación de Hotelería', weight: 0, informativo: true, frecuencia: '1 vez cada 3 semanas (relevos)' },
};
// Documentos "al día": vigentes o por vencer (aún no vencidos).
const DOC_OK = ['valid', 'expiring'];

// Estado del documento al cierre del periodo (o hoy, si el periodo sigue en curso):
// un documento que vence en septiembre estaba al día en el 1er semestre y vencido en el 2do.
// Con historial se usa la versión que estaba cargada a esa fecha (la última subida hasta
// entonces); si todas se subieron después, la más antigua conocida. Sin archivo (pending)
// o sin fecha de vencimiento se usa el estado guardado de esa versión.
function versionAt(doc, history, ref) {
    const versions = [...history, doc].map((v) => ({ v, up: v.uploadedAt ? new Date(v.uploadedAt) : null }));
    versions.sort((a, b) => (a.up?.getTime() ?? -Infinity) - (b.up?.getTime() ?? -Infinity));
    const before = versions.filter((x) => !x.up || x.up <= ref);
    return (before.length ? before[before.length - 1] : versions[0]).v;
}

function docStatusAt(doc, refDate, history = []) {
    const ref = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate(), 23, 59, 59, 999);
    const v = history.length ? versionAt(doc, history, ref) : doc;
    if (!v.file || !v.expiryDate || v.status === 'pending') return v.status;
    const day = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
    return new Date(v.expiryDate) < day ? 'expired' : 'valid';
}

const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Criterio de un formulario por su nombre (los `type` legados vienen null).
function criterionOf(formName) {
    const n = norm(formName);
    if (n.includes('capitanes')) {
        if (n.includes('operaciones')) return 'cap_operaciones';
        if (n.includes('administrativa')) return 'cap_administrativa';
        if (n.includes('liderazgo')) return 'cap_liderazgo';
        return null;
    }
    if (n.includes('hoteleria')) return 'crew_hoteleria';
    if (n.includes('desempeno')) return 'crew_capitan';
    return null;
}

const round2 = (v) => (v === null ? null : Math.round(v * 100) / 100);
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function rowScore(row) {
    const nums = (row.respuestas || []).map((r) => r.score).filter((v) => typeof v === 'number');
    return avg(nums);
}
const rowDate = (row) => (row.updatedAt ? new Date(row.updatedAt) : new Date(row.createdAt));

// semestre 1 = ene–jun, 2 = jul–dic, 0 = año completo (4 trimestres).
function semesterBounds(anio, semestre) {
    const m0 = semestre === 2 ? 6 : 0;
    const meses = semestre === 0 ? 12 : 6;
    return { start: new Date(anio, m0, 1), end: new Date(anio, m0 + meses, 0, 23, 59, 59, 999), m0, nq: meses / 3 };
}

const isoDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

// Función pura: todo el cálculo, sin tocar BD (probada en bonoDesempeno.test.js).
// `withDetail` agrega las respuestas por pregunta (solo las usa el Excel).
function buildCumplimiento({ rows, staff, docs, docHistory = [], incidents, anio, semestre, withDetail = false, hoy = new Date() }) {
    const { start, end, m0, nq } = semesterBounds(anio, semestre);
    const docsRef = end < hoy ? end : hoy;
    const historyByDoc = new Map();
    docHistory.forEach((h) => historyByDoc.set(h.staffDocumentationId, [...(historyByDoc.get(h.staffDocumentationId) || []), h]));
    const byName = new Map(staff.map((s) => [norm(`${s.firstName} ${s.lastName}`), s]));
    const quarters = Array.from({ length: nq }, (_, i) => {
        const q0 = m0 + i * 3;
        return { key: `T${q0 / 3 + 1}`, months: [q0, q0 + 1, q0 + 2] };
    });
    const inPeriod = (d) => d >= start && d <= end;

    // Cumplimiento = evaluaciones que la persona tenía que responder (es el evaluador) en el periodo.
    const asEvaluator = new Map(); // staffId -> { completadas, caducadas }
    const enviadas = new Map(); // staffId -> detalle de cada evaluación asignada (solo Excel)
    rows.forEach((row) => {
        const person = byName.get(norm(row.evaluator));
        const d = rowDate(row);
        if (!person || !['Completada', 'Caducada'].includes(row.state) || !inPeriod(d)) return;
        const c = asEvaluator.get(person.id) || { completadas: 0, caducadas: 0 };
        c[row.state === 'Completada' ? 'completadas' : 'caducadas'] += 1;
        asEvaluator.set(person.id, c);
        if (withDetail) {
            const list = enviadas.get(person.id) || [];
            list.push({ fecha: isoDate(d), estado: row.state, evaluado: row.evaluated, formulario: row.formulario?.name, yate: row.empresa?.yacht?.name, semana: row.periodWeek });
            enviadas.set(person.id, list);
        }
    });

    // staffId -> criterio -> [notas T1, notas T2] (solo evaluaciones completadas del semestre)
    const scores = new Map();
    const evals = new Map(); // staffId -> detalle de cada evaluación usada
    rows.forEach((row) => {
        const crit = criterionOf(row.formulario?.name);
        const person = byName.get(norm(row.evaluated));
        const d = rowDate(row);
        if (!crit || !person || row.state !== 'Completada' || !inPeriod(d)) return;
        const score = rowScore(row);
        if (score === null) return;
        const q = quarters.findIndex((qq) => qq.months.includes(d.getMonth()));
        const byCrit = scores.get(person.id) || {};
        byCrit[crit] = byCrit[crit] || quarters.map(() => []);
        byCrit[crit][q].push(score);
        scores.set(person.id, byCrit);
        const list = evals.get(person.id) || [];
        list.push({
            id: row.id,
            criterio: crit,
            label: CRITERIA[crit].label,
            trimestre: quarters[q].key,
            fecha: isoDate(d),
            evaluador: row.evaluator,
            formulario: row.formulario?.name,
            empresa: row.empresa?.name,
            yate: row.empresa?.yacht?.name,
            semana: row.periodWeek,
            puntaje: round2(score),
            comentario: row.comment,
            ...(withDetail && {
                respuestas: (row.respuestas || []).map((r) => ({ pregunta: r.pregunta?.title, respuesta: r.answer, puntaje: r.score })),
            }),
        });
        evals.set(person.id, list);
    });

    const personas = staff
        .filter((s) => scores.has(s.id))
        .map((s) => {
            const role = norm(s.staff_position?.name) === 'capitan' ? 'capitan' : 'tripulante';
            const mine = scores.get(s.id);
            const criterios = Object.entries(CRITERIA).filter(([, c]) => c.role === role).map(([key, c]) => {
                const porTrimestre = quarters.map((q, i) => ({
                    trimestre: q.key,
                    valor: round2(avg(mine[key]?.[i] || [])),
                    n: mine[key]?.[i]?.length || 0,
                }));
                return {
                    key, label: c.label, weight: c.weight, informativo: !!c.informativo, frecuencia: c.frecuencia, porTrimestre,
                    valor: round2(avg(porTrimestre.map((t) => t.valor).filter((v) => v !== null))),
                };
            });
            // Nota del trimestre = promedio ponderado de los criterios con datos.
            const trimestres = quarters.map((q, i) => {
                const withData = criterios.filter((c) => c.porTrimestre[i].valor !== null);
                const w = withData.reduce((a, c) => a + c.weight, 0);
                return { trimestre: q.key, valor: w ? round2(withData.reduce((a, c) => a + c.porTrimestre[i].valor * c.weight, 0) / w) : null };
            });
            const nota = round2(avg(trimestres.map((t) => t.valor).filter((v) => v !== null)));
            const sinDatos = criterios.filter((c) => !CRITERIA[c.key].informativo && c.valor === null).map((c) => c.label);

            const myDocs = docs.filter((d) => d.staffId === s.id).map((d) => ({ ...(d.get ? d.get({ plain: true }) : d), status: docStatusAt(d, docsRef, historyByDoc.get(d.id) || []) }));
            const okDocs = myDocs.filter((d) => DOC_OK.includes(d.status)).length;
            const docsPct = myDocs.length ? Math.round((okDocs / myDocs.length) * 100) : 100;
            const myIncidents = incidents.filter((i) => i.staffId === s.id);
            const cumpl = asEvaluator.get(s.id) || { completadas: 0, caducadas: 0 };
            const cumplTotal = cumpl.completadas + cumpl.caducadas;
            const cumplPct = cumplTotal ? Math.round((cumpl.completadas / cumplTotal) * 100) : null;

            // La política aplica solo a quien estuvo en todos los trimestres del año (ingreso al 1 de enero o antes).
            const ingreso = s.dateEntry ? new Date(s.dateEntry) : null;
            const todoElAnio = !ingreso || ingreso <= new Date(anio, 0, 1, 23, 59, 59);

            const razones = [];
            if (!todoElAnio) razones.push(`Ingresó el ${isoDate(ingreso)}: no estuvo en todos los trimestres de ${anio}`);
            if (nota === null || nota < MIN_SCORE) razones.push(`Nota ${nota ?? '—'} menor a ${MIN_SCORE}`);
            if (sinDatos.length) razones.push(`Sin evaluaciones de: ${sinDatos.join(', ')}`);
            // Sin evaluaciones asignadas para responder no cuenta como incumplimiento.
            if (cumplPct !== null && cumplPct < 100) razones.push(`Cumplimiento ${cumplPct}% (se exige 100%): ${cumpl.caducadas} evaluación(es) caducada(s)`);
            if (docsPct < 100) razones.push(`Documentos al día ${docsPct}% (se exige 100%)`);
            if (myIncidents.length) razones.push(`${myIncidents.length} memo(s)/incumplimiento(s) en el ${semestre === 0 ? 'año' : 'semestre'}`);
            return {
                staffId: s.id,
                nombre: `${s.firstName} ${s.lastName}`.replace(/\s+/g, ' ').trim(),
                firstName: s.firstName,
                lastName: s.lastName,
                email: s.email ?? null,
                rol: role,
                cargo: s.staff_position?.name || null,
                yates: [...new Set((evals.get(s.id) || []).map((e) => e.yate).filter(Boolean))],
                fechaIngreso: isoDate(ingreso),
                todoElAnio,
                evaluaciones: (evals.get(s.id) || []).sort((a, b) => a.fecha.localeCompare(b.fecha)),
                criterios, trimestres, nota,
                cumplimiento: { ...cumpl, porcentaje: cumplPct },
                documentos: {
                    total: myDocs.length, alDia: okDocs, porcentaje: docsPct, corte: isoDate(docsRef),
                    pendientes: myDocs.filter((d) => !DOC_OK.includes(d.status)).map((d) => ({ nombre: d.document?.name, estado: d.status })),
                },
                incidencias: myIncidents.map((i) => ({ id: i.id, kind: i.kind, date: i.date, description: i.description, createdBy: i.createdBy ?? null })),
                ...(withDetail && { enviadas: (enviadas.get(s.id) || []).sort((a, b) => a.fecha.localeCompare(b.fecha)) }),
                apto: razones.length === 0,
                razones,
            };
        })
        .sort((a, b) => (b.nota ?? 0) - (a.nota ?? 0));

    return { anio, semestre, minScore: MIN_SCORE, personas, resumen: { total: personas.length, aptos: personas.filter((p) => p.apto).length } };
}

async function getCumplimiento({ anio, semestre, withDetail = false } = {}) {
    const year = Number(anio) || new Date().getFullYear();
    const sem = [0, 2].includes(Number(semestre)) ? Number(semestre) : 1;
    const { start, end } = semesterBounds(year, sem);
    // Rango por createdAt ampliado: la fecha de la evaluación es `updatedAt`.
    const rows = await EvaluationService.getEvaluationsByCompany(undefined, new Date(start.getTime() - 45 * 864e5), new Date(end.getTime() + 45 * 864e5));
    const staff = await Staff.findAll({
        where: { active: true },
        attributes: ['id', 'firstName', 'lastName', 'email', 'dateEntry'],
        include: [{ model: Positions, as: 'staff_position', attributes: ['name'] }],
    });
    const docs = await StaffDocumentation.findAll({
        where: { staffId: { [Op.in]: staff.map((s) => s.id) } },
        include: [{ model: Documentation, as: 'document', attributes: ['name', 'required'], where: { required: true, active: true } }],
    });
    const docHistory = docs.length
        ? await StaffDocumentationHistory.findAll({ where: { staffDocumentationId: { [Op.in]: docs.map((d) => d.id) } } })
        : [];
    const incidents = await BonusIncident.findAll({ where: { date: { [Op.between]: [start, end] } } });
    return buildCumplimiento({ rows, staff, docs, docHistory, incidents, anio: year, semestre: sem, withDetail });
}

const createIncident = ({ staffId, kind, date, description, createdBy }) => BonusIncident.create({ staffId, kind, date, description, createdBy });

// Memos/incumplimientos de un año con el nombre y cargo de la persona, más recientes primero.
async function listIncidents({ anio } = {}) {
    const year = Number(anio) || new Date().getFullYear();
    const incidents = await BonusIncident.findAll({
        where: { date: { [Op.between]: [`${year}-01-01`, `${year}-12-31`] } },
        order: [['date', 'DESC'], ['createdAt', 'DESC']],
    });
    const staff = incidents.length
        ? await Staff.findAll({
            where: { id: [...new Set(incidents.map((i) => i.staffId))] },
            attributes: ['id', 'firstName', 'lastName'],
            include: [{ model: Positions, as: 'staff_position', attributes: ['name'] }],
        })
        : [];
    const staffById = new Map(staff.map((s) => [s.id, s]));
    return incidents.map((i) => {
        const s = staffById.get(i.staffId);
        return {
            id: i.id,
            kind: i.kind,
            date: i.date,
            description: i.description,
            createdBy: i.createdBy,
            createdAt: i.createdAt,
            persona: s ? `${s.firstName} ${s.lastName}` : null,
            cargo: s?.staff_position?.name ?? null,
        };
    });
}
const deleteIncident = (id) => BonusIncident.destroy({ where: { id } });

module.exports = { getCumplimiento, buildCumplimiento, criterionOf, createIncident, deleteIncident, listIncidents, MIN_SCORE };
