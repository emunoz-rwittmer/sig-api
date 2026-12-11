// Excel de resultados de una encuesta de RRHH, con el molde común de reportes (utils/excelReport).
// Sale del mismo reporte que la pantalla: respeta la empresa elegida, trae la comparación por cada corte
// (empresa, departamento, cargo, yate, tipo de personal), los grupos con pocas respuestas no se muestran
// y los comentarios van agrupados con la misma reserva que en pantalla.
const {
    createReport, newSheet, writeTable, writeKpis, writeSection, sendWorkbook, formatPeriod, stamp, fileStamp, FIRST_ROW,
} = require('../../utils/excelReport');
const { MIN_GROUP_RESPONSES, RESERVED_COMMENTS_MAX } = require('../../utils/hrSurveyScoring');

const SCORED_TYPES = ['scale', 'opcion multiple', 'lista'];
const TYPE_LABELS = { scale: 'Escala', 'opcion multiple': 'Opción múltiple', lista: 'Lista', texto: 'Texto', 'texto largo': 'Texto largo' };
const FOOTER = 'Resultados de encuesta';
// Cortes del reporte, en el orden del selector "Ver por" de la pantalla.
const DIMENSIONS = [
    { key: 'company', label: 'Empresa', title: 'Por empresa' },
    { key: 'departament', label: 'Departamento', title: 'Por departamento' },
    { key: 'position', label: 'Cargo', title: 'Por cargo' },
    { key: 'yacht', label: 'Yate', title: 'Por yate' },
    { key: 'staffType', label: 'Tipo de personal', title: 'Por tipo de personal' },
];

// Mismos cortes de color que la pantalla: ≥ 4 excelente, ≥ 3 aceptable, ≥ 2.5 en riesgo, menos es crítico.
const scoreTone = (value) => {
    if (typeof value !== 'number') return null;
    if (value >= 4) return 'ok';
    if (value >= 3) return 'info';
    if (value >= 2.5) return 'warn';
    return 'bad';
};
const SCORE = { kind: 'score', tone: scoreTone };
const widthsOf = (cols) => cols.map((col) => col.width);
const percentOf = (part, total) => (total ? Math.round((part / total) * 100) : null);
const visibleGroups = (dimension) => (dimension?.groups ?? []).filter((group) => !group.masked && group.average != null);

// dist = respuestas por puntaje 1..5: desfavorable (1-2), neutral (3) y favorable (4-5) en %.
function splitDist(dist = [0, 0, 0, 0, 0]) {
    const total = dist.reduce((sum, value) => sum + value, 0);
    return [percentOf(dist[0] + dist[1], total), percentOf(dist[2], total), percentOf(dist[3] + dist[4], total)];
}

function scopeOf(report, { companyId }) {
    if (companyId) return report.companies.find(({ id }) => id === companyId)?.name ?? 'Empresa';
    return 'Todas las empresas';
}

function groupTable(ws, st, row, dimension, label, min) {
    const cols = [
        { title: label, width: 34 }, { title: 'Invitados', width: 12, kind: 'int' }, { title: 'Respondieron', width: 13, kind: 'int' },
        { title: 'Participación', width: 13, kind: 'pct' }, { title: 'Promedio', width: 12, ...SCORE },
    ];
    const groups = visibleGroups(dimension);
    const hidden = (dimension?.groups ?? []).length - groups.length;
    let next = writeTable(ws, st, row, cols, groups.map((group) => [
        group.name, group.invited, group.responded, percentOf(group.responded, group.invited), group.average,
    ]), { emptyText: 'Ningún grupo tiene respuestas suficientes', freeze: false, filter: false });
    if (hidden > 0) {
        ws.cell(next - 1, 1, next - 1, cols.length, true)
            .string(`${hidden} ${hidden === 1 ? 'grupo no se muestra' : 'grupos no se muestran'} por tener menos de ${min} respuestas.`)
            .style(st.footnote);
        next += 1;
    }
    return next;
}

/**
 * `result` = HrSurveyService.getResults (ids crudos). `filter` = { companyId, dimension }: `dimension`
 * es el corte elegido en pantalla y da las columnas de "Por pregunta".
 */
async function sendHrSurveyResultsExcel(res, { survey, report }, filter) {
    const min = MIN_GROUP_RESPONSES;
    const scope = scopeOf(report, filter);
    // Con una empresa elegida, el corte por empresa daría un solo grupo.
    const dimensions = filter.companyId ? DIMENSIONS.filter(({ key }) => key !== 'company') : DIMENSIONS;
    const selected = dimensions.find(({ key }) => key === filter.dimension) ?? dimensions[0];
    const head = {
        subtitle: `${survey.name} · ${scope}`,
        meta: `Generado el ${stamp()} · Período ${formatPeriod(survey.startsAt, survey.endsAt)} · Anónima · Escala de 1 a 5 · Con menos de ${min} respuestas no se muestran puntajes ni comentarios`,
        footer: FOOTER,
    };
    const { overall } = report;
    const { wb, st } = createReport();

    // --- Resumen: indicadores, categorías y la comparación de cada corte
    const summaryCols = [{ width: 34 }, { width: 12 }, { width: 13 }, { width: 13 }, { width: 12 }];
    const resumen = newSheet(wb, st, { name: 'Resumen', title: 'Resultados de encuesta', ...head, widths: widthsOf(summaryCols) });
    const [, , favorable] = splitDist(overall.dist);
    let row = writeKpis(resumen, st, FIRST_ROW, [
        { label: 'Respuestas', value: overall.responses, kind: 'int' },
        { label: 'Participación', value: percentOf(overall.responded, overall.invited) ?? 0, kind: 'pct' },
        { label: 'Índice general', value: overall.average ?? '—', kind: 'score' },
    ]);
    resumen.cell(row - 1, 1, row - 1, 5, true)
        .string(`${overall.responded} de ${overall.invited} invitados respondieron${favorable != null && !overall.masked ? ` · ${favorable}% respondió 4 o 5` : ''}.`)
        .style(st.footnote);
    if (overall.masked) {
        resumen.cell(row, 1, row, 5, true)
            .string(`Con menos de ${min} respuestas no se muestran puntajes ni comentarios, para proteger el anonimato.`)
            .style(st.note);
        row += 2;
    }

    row = writeSection(resumen, st, row, 'Por categoría', 5);
    row = writeTable(resumen, st, row, [
        { title: 'Categoría', width: 34 }, { title: 'Preguntas', width: 12, kind: 'int' }, { title: 'Promedio', width: 12, ...SCORE },
    ], report.categories.map((category) => [category.name, category.questions, category.average]), {
        emptyText: 'Las preguntas no tienen categoría', freeze: false, filter: false,
    });

    dimensions.forEach(({ key, label, title }) => {
        row = writeSection(resumen, st, row, title, 5);
        row = groupTable(resumen, st, row, report.dimensions[key], label, MIN_GROUP_RESPONSES);
    });
    // Quien está en varias empresas (o yates) cuenta en cada una.
    resumen.cell(row, 1, row, 5, true)
        .string('Quien está en más de una empresa cuenta en cada una: por empresa y por yate los grupos pueden sumar más que el total.')
        .style(st.footnote);

    // --- Por pregunta: promedio, reparto y el promedio de cada grupo visible del corte elegido
    const scored = report.questions.filter((question) => SCORED_TYPES.includes(question.type));
    const selectedDimension = report.dimensions[selected.key];
    const columns = visibleGroups(selectedDimension)
        .map((group) => ({ group, byQuestion: selectedDimension.byQuestion, title: `${selected.label}: ${group.name}` }));
    const questionCols = [
        { title: 'Pregunta', width: 55 }, { title: 'Categoría', width: 20 }, { title: 'Tipo', width: 15, kind: 'center' },
        { title: 'Respuestas', width: 11, kind: 'int' }, { title: 'Promedio', width: 11, ...SCORE },
        { title: '% Desfavorable (1-2)', width: 13, kind: 'pct' }, { title: '% Neutral (3)', width: 11, kind: 'pct' }, { title: '% Favorable (4-5)', width: 12, kind: 'pct' },
        ...columns.map(({ title }) => ({ title, width: 14, ...SCORE })),
    ];
    const preguntas = newSheet(wb, st, {
        name: 'Por pregunta', title: `Resultados por pregunta · ${selected.title.toLowerCase()}`, ...head, widths: widthsOf(questionCols),
    });
    writeTable(preguntas, st, FIRST_ROW, questionCols, scored.map((question) => [
        question.statement, question.category ?? '—', TYPE_LABELS[question.type] ?? question.type, question.count, question.average,
        ...splitDist(question.dist),
        ...columns.map(({ group, byQuestion }) => byQuestion?.[question.questionId]?.[group.id] ?? null),
    ]), { emptyText: overall.masked ? 'Sin datos: pocas respuestas' : 'La encuesta no tiene preguntas con puntaje' });

    // --- Comentarios agrupados por área (o "Fuera de la flota"), sin otro dato de quien los escribió.
    // Los grupos con pocos comentarios solo los reciben gerencia, rrhh y admin; al resto se les dice cuántos hay.
    const commentCols = [
        { title: 'Pregunta', width: 40 }, { title: 'Grupo', width: 22 }, { title: 'Comentario', width: 80 },
        { title: 'Visibilidad', width: 16, kind: 'center', tone: (value) => (value === 'Reservado' ? 'violet' : null) },
    ];
    const comentarios = newSheet(wb, st, { name: 'Comentarios', title: 'Comentarios por grupo', ...head, widths: widthsOf(commentCols) });
    const textQuestions = report.questions.filter((question) => Array.isArray(question.comments));
    const byGroup = (a, b) => String(a.group).localeCompare(String(b.group));
    const next = writeTable(comentarios, st, FIRST_ROW, commentCols, textQuestions.flatMap((question) => [...question.comments]
        .sort(byGroup)
        .map((comment) => [question.statement, comment.group, comment.text, comment.reserved ? 'Reservado' : 'Todos'])), {
        emptyText: overall.masked ? 'Los comentarios no se muestran: pocas respuestas' : 'Sin comentarios',
    });
    const reservedNotes = textQuestions.flatMap((question) => (question.reservedComments ?? []).map(({ group, count }) => (
        `${question.statement} · ${group}: ${count} ${count === 1 ? 'comentario reservado' : 'comentarios reservados'} para Gerencia, RRHH y admin.`
    )));
    if (reservedNotes.length) {
        [`Los grupos con ${RESERVED_COMMENTS_MAX} comentarios o menos en una pregunta solo los ven Gerencia, RRHH y admin, para proteger el anonimato.`, ...reservedNotes]
            .forEach((text, index) => comentarios.cell(next + index, 1, next + index, commentCols.length, true).string(text).style(st.footnote));
    }

    const name = `${survey.name}_${scope}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_');
    await sendWorkbook(res, wb, `resultados_${name}_${fileStamp()}.xlsx`);
}

module.exports = { sendHrSurveyResultsExcel };
