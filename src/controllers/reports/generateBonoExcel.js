const Bono = require('../../services/reports/bonoDesempeno.services');
const AppError = require('../../errors/AppError');
const { createReport, newSheet, writeTable, writeKpis, sendWorkbook, stamp: nowStamp, FIRST_ROW } = require('../../utils/excelReport');

const KIND = { memo: 'Memo/Llamado de atención formal', reglamento: 'Incumplimiento de reglamento' };
const stateTone = (v) => (v === 'Completada' ? 'ok' : 'bad');
// "YYYY-MM-DD" -> "dd/mm/yyyy" (la columna mezcla fechas y estados, va como texto).
const day = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
const DOC_STATE = { expired: 'Vencido', pending: 'Pendiente' };
const ROL = { capitan: 'Capitán', tripulante: 'Tripulante' };
// Ancho de cada columna de las tablas (para el banner y para estimar el alto de textos largos).
const widthsOf = (cols) => cols.map((c) => c.width);
const scoreTone = (min) => (value) => (typeof value === 'number' ? (value >= min ? 'ok' : 'warn') : null);

const generateBonoExcel = async (req, res, next) => {
    try {
        const { anio, semestre, staffId } = req.query;
        const data = await Bono.getCumplimiento({ anio, semestre, withDetail: true });
        const personas = staffId ? data.personas.filter((p) => String(p.staffId) === String(staffId)) : data.personas;
        if (!personas.length) throw new AppError('Sin datos del bono para esa selección', 404);

        const min = data.minScore;
        const quarters = personas[0].trimestres.map((t) => t.trimestre);
        const alcance = staffId ? personas[0].nombre : 'Reporte general';
        const sem = { 0: 'Año completo (T1 – T4)', 1: '1er semestre (T1 + T2)', 2: '2do semestre (T3 + T4)' }[data.semestre];
        const periodo = data.semestre === 0 ? 'año' : 'semestre';
        const stamp = nowStamp();
        const score = { kind: 'score', tone: scoreTone(min) };
        const head = (extra) => ({
            subtitle: `${alcance} · Año ${data.anio} · ${sem}`,
            meta: `Generado el ${stamp} · Nota mínima ${min} · Cumplimiento al 100 % · Documentos al 100 % · Sin memos · Presente todo el año · Evaluaciones de cada criterio${extra ? ` · ${extra}` : ''}`,
        });

        const { wb, st } = createReport();

        // --- Resumen: franja de KPIs y tabla debajo
        const resCols = [
            { title: 'Persona', width: 30 }, { title: 'Rol', width: 13, kind: 'center' }, { title: 'Fecha de ingreso', width: 15, kind: 'date' },
            { title: 'Todo el año', width: 11, kind: 'yn' }, ...quarters.map((q) => ({ title: `Nota ${q}`, width: 10, ...score })),
            { title: `Nota ${periodo}`, width: 12, ...score }, { title: 'Eval. enviadas', width: 11, kind: 'center' }, { title: 'Completadas', width: 11, kind: 'center' }, { title: 'Caducadas', width: 10, kind: 'center' },
            { title: '% Cumplimiento', width: 13, kind: 'pct', tone: (v) => (typeof v === 'number' ? (v === 100 ? 'ok' : 'bad') : null) },
            { title: 'Documentos al día', width: 13, kind: 'pct' },
            { title: 'Memos / incumpl.', width: 12, kind: 'center' }, { title: 'Apto al bono', width: 12, kind: 'yn' }, { title: 'Motivos', width: 70 },
        ];
        const resumen = newSheet(wb, st, { name: 'Resumen', title: 'Cumplimiento del bono de desempeño', ...head(), widths: widthsOf(resCols), footer: 'Cumplimiento del bono de desempeño' });
        const aptos = personas.filter((p) => p.apto).length;
        const notas = personas.map((p) => p.nota).filter((n) => typeof n === 'number');
        const promedio = notas.length ? Math.round((notas.reduce((a, b) => a + b, 0) / notas.length) * 100) / 100 : 0;
        const enviadasTot = personas.reduce((a, p) => a + p.cumplimiento.completadas + p.cumplimiento.caducadas, 0);
        const completadasTot = personas.reduce((a, p) => a + p.cumplimiento.completadas, 0);
        const tableRow = writeKpis(resumen, st, FIRST_ROW, [
            { label: 'Evaluados', value: personas.length },
            { label: 'Aptos al bono', value: aptos },
            { label: 'No aptos', value: personas.length - aptos },
            { label: 'Nota promedio', value: promedio, kind: 'score' },
            { label: 'Cumplimiento', value: enviadasTot ? Math.round((completadasTot / enviadasTot) * 100) : 0, kind: 'pct' },
        ]);
        writeTable(resumen, st, tableRow, resCols, personas.map((p) => [
            p.nombre, ROL[p.rol], p.fechaIngreso, p.todoElAnio ? 'Sí' : 'No', ...p.trimestres.map((t) => t.valor), p.nota,
            p.cumplimiento.completadas + p.cumplimiento.caducadas, p.cumplimiento.completadas, p.cumplimiento.caducadas,
            p.cumplimiento.porcentaje, p.documentos.porcentaje, p.incidencias.length, p.apto ? 'Sí' : 'No', p.razones.join(' | ') || 'Cumple todos los criterios',
        ]));

        // --- Evaluaciones
        const evCols = [
            { title: 'Persona', width: 30 }, { title: 'Rol', width: 13, kind: 'center' }, { title: 'Criterio', width: 34 }, { title: 'Pondera', width: 16, kind: 'center' },
            { title: 'Trimestre', width: 10, kind: 'center' }, { title: 'Fecha', width: 12, kind: 'date' }, { title: 'Evaluó', width: 28 }, { title: 'Formulario', width: 34 },
            { title: 'Yate', width: 20 }, { title: 'Empresa', width: 20 }, { title: 'Semana', width: 14, kind: 'center' }, { title: 'Puntaje', width: 10, ...score }, { title: 'Comentario', width: 50 },
        ];
        const ev = newSheet(wb, st, { name: 'Evaluaciones recibidas', title: 'Evaluaciones recibidas (nota)', ...head('Hotelería es informativa (no pondera)'), widths: widthsOf(evCols), footer: 'Cumplimiento del bono de desempeño' });
        writeTable(ev, st, FIRST_ROW, evCols, personas.flatMap((p) => p.evaluaciones.map((e) => [
            p.nombre, ROL[p.rol], e.label, p.criterios.find((c) => c.key === e.criterio)?.informativo ? 'No (informativo)' : 'Sí',
            e.trimestre, e.fecha, e.evaluador, e.formulario, e.yate, e.empresa, e.semana, e.puntaje, e.comentario,
        ])), { emptyText: `Sin evaluaciones en el ${periodo}` });

        // --- Evaluaciones enviadas (cumplimiento): las que cada persona tenía que responder
        const enCols = [
            { title: 'Persona', width: 30 }, { title: 'Rol', width: 13, kind: 'center' }, { title: 'Estado', width: 13, kind: 'center', tone: stateTone },
            { title: 'Fecha', width: 12, kind: 'date' }, { title: 'Debía evaluar a', width: 30 }, { title: 'Formulario', width: 38 },
            { title: 'Yate', width: 20 }, { title: 'Semana', width: 14, kind: 'center' },
        ];
        const en = newSheet(wb, st, { name: 'Evaluaciones enviadas', title: 'Evaluaciones enviadas: completadas y caducadas', ...head('Cumplimiento = completadas / enviadas'), widths: widthsOf(enCols), footer: 'Cumplimiento del bono de desempeño' });
        writeTable(en, st, FIRST_ROW, enCols, personas.flatMap((p) => p.enviadas.map((e) => [
            p.nombre, ROL[p.rol], e.estado, e.fecha, e.evaluado, e.formulario, e.yate, e.semana,
        ])), { emptyText: `Sin evaluaciones enviadas en el ${periodo}` });

        // --- Respuestas
        const rsCols = [
            { title: 'Persona', width: 30 }, { title: 'Criterio', width: 34 }, { title: 'Fecha', width: 12, kind: 'date' }, { title: 'Evaluó', width: 28 },
            { title: 'Pregunta', width: 60 }, { title: 'Respuesta', width: 28 }, { title: 'Puntaje', width: 10, ...score },
        ];
        const rs = newSheet(wb, st, { name: 'Respuestas', title: 'Respuestas por pregunta', ...head(), widths: widthsOf(rsCols), footer: 'Cumplimiento del bono de desempeño' });
        writeTable(rs, st, FIRST_ROW, rsCols, personas.flatMap((p) => p.evaluaciones.flatMap((e) => e.respuestas.map((r) => [
            p.nombre, e.label, e.fecha, e.evaluador, r.pregunta, r.respuesta, typeof r.puntaje === 'number' ? r.puntaje : null,
        ]))), { emptyText: 'Sin respuestas registradas' });

        // --- Pendientes: todo lo que descalifica, por criterio
        const mdCols = [
            { title: 'Persona', width: 30 }, { title: 'Criterio', width: 22 }, { title: 'Tipo', width: 32 },
            { title: 'Fecha / estado', width: 16, kind: 'center' }, { title: 'Detalle', width: 60 }, { title: 'Registrado por', width: 24 },
        ];
        const md = newSheet(wb, st, { name: 'Memos y pendientes', title: 'Memos, documentos y demás pendientes por criterio', ...head(), widths: widthsOf(mdCols), footer: 'Cumplimiento del bono de desempeño' });
        writeTable(md, st, FIRST_ROW, mdCols, personas.flatMap((p) => [
            ...(p.nota === null || p.nota < min ? [[p.nombre, 'Nota', `Nota menor a ${min}`, p.nota ?? '—', p.trimestres.map((t) => `${t.trimestre}: ${t.valor ?? '—'}`).join(' · '), null]] : []),
            ...(p.todoElAnio ? [] : [[p.nombre, 'Presente todo el año', 'Ingreso posterior al 1 de enero', day(p.fechaIngreso), `Ingresó el ${day(p.fechaIngreso)}`, null]]),
            ...p.criterios.filter((c) => !c.informativo && c.valor === null).map((c) => [p.nombre, 'Evaluaciones', 'Criterio sin evaluaciones', 'Sin datos', c.label, null]),
            ...p.enviadas.filter((e) => e.estado === 'Caducada').map((e) => [p.nombre, 'Cumplimiento', 'Evaluación caducada', day(e.fecha), `${e.formulario ?? ''} — debía evaluar a ${e.evaluado}`, null]),
            ...p.documentos.pendientes.map((d) => [p.nombre, 'Documentos', 'Documento pendiente', DOC_STATE[d.estado] ?? d.estado, d.nombre, null]),
            ...p.incidencias.map((i) => [p.nombre, 'Memos', KIND[i.kind] ?? i.kind, day(i.date), i.description, i.createdBy || 'No registrado']),
        ]), { emptyText: 'Sin pendientes: todos cumplen los criterios' });

        const name = staffId ? personas[0].nombre.replace(/[^\w]+/g, '_') : 'general';
        await sendWorkbook(res, wb, `bono_${data.anio}_${data.semestre === 0 ? 'anual' : `S${data.semestre}`}_${name}.xlsx`);
    } catch (error) {
        next(error);
    }
};

module.exports = { generateBonoExcel };
