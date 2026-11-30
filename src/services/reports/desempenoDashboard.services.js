const EvaluationService = require('../operations/surveys/evaluations.services');
const Staffervice = require('../catalogs/staff.services');
const Question = require('../../models/operations/surveys/question.models');
const SurveyScoring = require('../../utils/surveyScoring');
const { extractApellido, extractNombres, capitalizeYachtName } = require('../../utils/reportFormatting');

const SIN_CATEGORIA = 'Sin categoría';

const MESES = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function round2(value) {
    return (value === null || value === undefined) ? null : Math.round(value * 100) / 100;
}

function average(numbers) {
    if (!numbers.length) return null;
    return numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
}

function evaluationDate(row) {
    return row.updatedAt ? new Date(row.updatedAt) : new Date(row.createdAt);
}

function evaluationScore(row) {
    const numeric = (row.respuestas || [])
        .map((r) => SurveyScoring.asignarPuntaje(r.answer))
        .filter((v) => typeof v === 'number');
    return average(numeric);
}

function yateName(row) {
    return capitalizeYachtName(row.empresa?.yacht?.name) || null;
}

// `Form.type` es el campo nuevo (ver formType.js en el frontend); los
// formularios creados antes de esa migración no lo tienen, por eso se cae de
// vuelta a `isAdministrative` (true -> 'Administrativa', false -> 'Liderazgo').
function formTypeLabel(row) {
    return row.formulario?.type || (row.formulario?.isAdministrative ? 'Administrativa' : 'Liderazgo');
}

const TIPO_EVALUACION_TYPES = { liderazgo: 'Liderazgo', administrativa: 'Administrativa', operativa: 'Operativa' };

function matchesYate(row, yateFilter) {
    if (!yateFilter) return true;
    const rowYate = yateName(row);
    return !!rowYate && rowYate.toLowerCase() === capitalizeYachtName(yateFilter).toLowerCase();
}

function compliancePercent(completadas, caducadas) {
    const total = completadas + caducadas;
    return total === 0 ? null : Math.round((completadas / total) * 100);
}

function quarterOf(date) {
    return `Q${Math.floor(date.getMonth() / 3) + 1}`;
}

function scoreValue(rows) {
    return round2(average(rows.map(evaluationScore).filter((s) => s !== null)));
}

function complianceValue(rows) {
    const completadas = rows.filter((row) => row.state === 'Completada').length;
    const caducadas = rows.filter((row) => row.state === 'Caducada').length;
    return compliancePercent(completadas, caducadas);
}

function monthlySeriesByYear(rows, computeMonthValue) {
    const years = [...new Set(rows.map((row) => evaluationDate(row).getFullYear()))].sort((a, b) => a - b);
    return {
        categories: MESES,
        series: years.map((year) => ({
            name: String(year),
            data: MESES.map((_, monthIndex) => {
                const monthRows = rows.filter((row) => {
                    const date = evaluationDate(row);
                    return date.getFullYear() === year && date.getMonth() === monthIndex;
                });
                return computeMonthValue(monthRows);
            }),
        })),
    };
}

// Todas las pantallas del dashboard parten de la misma carga completa (3-5 s en
// producción); se comparte entre requests por un minuto. En tests no se cachea
// porque cada caso siembra su propia data.
// shortcut: caché en memoria por proceso, sin invalidación al responder una evaluación
// (los datos pueden tardar hasta 1 min en verse); si molesta, invalidar desde respondEvaluation.
const EVALUATIONS_CACHE_TTL_MS = process.env.NODE_ENV === 'test' ? 0 : 60 * 1000;
let evaluationsCache = { at: 0, promise: null };

async function loadEvaluations() {
    if (evaluationsCache.promise && Date.now() - evaluationsCache.at < EVALUATIONS_CACHE_TTL_MS) {
        return evaluationsCache.promise;
    }
    const promise = EvaluationService.getEvaluationsByCompany(undefined, undefined, undefined);
    evaluationsCache = { at: Date.now(), promise };
    // Un error no se queda cacheado: el siguiente request reintenta.
    promise.catch(() => {
        if (evaluationsCache.promise === promise) evaluationsCache = { at: 0, promise: null };
    });
    return promise;
}

async function buildCargoMap(rows) {
    const uniqueEvaluados = [...new Set(rows.map((r) => r.evaluated).filter(Boolean))];
    const namePairs = uniqueEvaluados
        .map((evaluado) => ({
            fullName: evaluado,
            firstName: extractNombres(evaluado),
            lastName: extractApellido(evaluado),
        }))
        .filter(({ firstName, lastName }) => firstName && lastName);

    const cargoByFullName = await Staffervice.getPositionsByFullNames(
        namePairs.map(({ firstName, lastName }) => ({ firstName, lastName }))
    );

    return new Map(
        namePairs.map(({ fullName, firstName, lastName }) => [
            fullName,
            cargoByFullName.get(`${firstName} ${lastName}`) || null,
        ])
    );
}

async function buildAreaMap(rows) {
    const uniqueEvaluados = [...new Set(rows.map((r) => r.evaluated).filter(Boolean))];
    const namePairs = uniqueEvaluados
        .map((evaluado) => ({
            fullName: evaluado,
            firstName: extractNombres(evaluado),
            lastName: extractApellido(evaluado),
        }))
        .filter(({ firstName, lastName }) => firstName && lastName);

    const areaByFullName = await Staffervice.getDepartmentsByFullNames(
        namePairs.map(({ firstName, lastName }) => ({ firstName, lastName }))
    );

    return new Map(
        namePairs.map(({ fullName, firstName, lastName }) => [
            fullName,
            areaByFullName.get(`${firstName} ${lastName}`) || null,
        ])
    );
}

async function getOverview(yateFilter) {
    const rows = (await loadEvaluations()).filter((row) => matchesYate(row, yateFilter));
    const years = [...new Set(rows.map((row) => evaluationDate(row).getFullYear()))].sort((a, b) => a - b);

    const kpisByYear = years.map((year) => {
        const yearRows = rows.filter((row) => evaluationDate(row).getFullYear() === year);
        const completadas = yearRows.filter((row) => row.state === 'Completada').length;
        const caducadas = yearRows.filter((row) => row.state === 'Caducada').length;
        return {
            year,
            calificacion: scoreValue(yearRows),
            compliancePercent: compliancePercent(completadas, caducadas),
            completadas,
            caducadas,
        };
    });

    const yateGroups = new Map();
    rows.forEach((row) => {
        const yate = yateName(row);
        if (!yate) return;
        if (!yateGroups.has(yate)) yateGroups.set(yate, []);
        yateGroups.get(yate).push(row);
    });
    const avgByYate = [...yateGroups.entries()]
        .map(([yate, yateRows]) => {
            const yateCompletadas = yateRows.filter((row) => row.state === 'Completada').length;
            const yateCaducadas = yateRows.filter((row) => row.state === 'Caducada').length;
            return {
                yate,
                calificacion: scoreValue(yateRows),
                compliancePercent: compliancePercent(yateCompletadas, yateCaducadas),
                completadas: yateCompletadas,
                caducadas: yateCaducadas,
                // Mismo cálculo por año, para comparar años en las tarjetas del Overview.
                porAnio: years.map((year) => {
                    const yearRows = yateRows.filter((row) => evaluationDate(row).getFullYear() === year);
                    const completadas = yearRows.filter((row) => row.state === 'Completada').length;
                    const caducadas = yearRows.filter((row) => row.state === 'Caducada').length;
                    return {
                        year,
                        calificacion: scoreValue(yearRows),
                        compliancePercent: compliancePercent(completadas, caducadas),
                        completadas,
                        caducadas,
                    };
                }),
            };
        })
        .sort((a, b) => a.yate.localeCompare(b.yate));

    const rowsByDateDesc = [...rows].sort((a, b) => evaluationDate(b) - evaluationDate(a));
    const recentEvaluations = rowsByDateDesc.slice(0, 8).map((row) => ({
        evaluado: row.evaluated,
        evaluador: row.evaluator,
        yate: yateName(row),
        fecha: evaluationDate(row),
        estado: row.state,
        calificacion: round2(evaluationScore(row)),
    }));

    const evaluadoGroups = new Map();
    rows.forEach((row) => {
        if (!row.evaluated) return;
        if (!evaluadoGroups.has(row.evaluated)) evaluadoGroups.set(row.evaluated, []);
        evaluadoGroups.get(row.evaluated).push(row);
    });
    const topEvaluados = [...evaluadoGroups.entries()]
        .map(([evaluado, personRows]) => {
            const mostRecent = [...personRows].sort((a, b) => evaluationDate(b) - evaluationDate(a))[0];
            return {
                evaluado,
                yate: yateName(mostRecent),
                calificacion: scoreValue(personRows),
                evaluaciones: personRows.length,
            };
        })
        .filter((entry) => entry.calificacion !== null)
        .sort((a, b) => b.calificacion - a.calificacion)
        .slice(0, 5);

    return {
        years,
        kpisByYear,
        avgByYate,
        recentEvaluations,
        topEvaluados,
        monthlyCalificacion: monthlySeriesByYear(rows, scoreValue),
        monthlyCompliance: monthlySeriesByYear(rows, complianceValue),
    };
}

async function getYates(yateFilter, anioFilter) {
    const allRows = await loadEvaluations();
    const years = [...new Set(allRows.map((row) => evaluationDate(row).getFullYear()))].sort((a, b) => a - b);

    const yateFilteredRows = allRows.filter((row) => matchesYate(row, yateFilter));
    const kpisByYear = years.map((year) => {
        const yearRows = yateFilteredRows.filter((row) => evaluationDate(row).getFullYear() === year);
        const yearCompletadas = yearRows.filter((row) => row.state === 'Completada').length;
        const yearCaducadas = yearRows.filter((row) => row.state === 'Caducada').length;
        return {
            year,
            calificacion: scoreValue(yearRows),
            compliancePercent: compliancePercent(yearCompletadas, yearCaducadas),
            completadas: yearCompletadas,
            caducadas: yearCaducadas,
        };
    });

    // Comparativas de flota (avgByYate, radar, monthlyCalificacionByYate) se acotan solo por año,
    // nunca por yate — siguen mostrando las 4 embarcaciones aunque haya una seleccionada.
    const yearRows = anioFilter ? allRows.filter((row) => evaluationDate(row).getFullYear() === Number(anioFilter)) : allRows;

    const yateGroups = new Map();
    yearRows.forEach((row) => {
        const yate = yateName(row);
        if (!yate) return;
        if (!yateGroups.has(yate)) yateGroups.set(yate, []);
        yateGroups.get(yate).push(row);
    });

    const avgByYate = [...yateGroups.entries()]
        .map(([yate, yateRows]) => {
            const yateCompletadas = yateRows.filter((row) => row.state === 'Completada').length;
            const yateCaducadas = yateRows.filter((row) => row.state === 'Caducada').length;
            return {
                yate,
                calificacion: scoreValue(yateRows),
                compliancePercent: compliancePercent(yateCompletadas, yateCaducadas),
                completadas: yateCompletadas,
                caducadas: yateCaducadas,
            };
        })
        .sort((a, b) => a.yate.localeCompare(b.yate));

    // Radar por categoría del banco de preguntas (FormQuestion.questionId ->
    // Question.category), mismo join que getPreguntas()/getColaborador().
    const numericAnswers = (rows) => rows.flatMap((row) => (row.respuestas || [])
        .map((r) => ({ r, puntaje: SurveyScoring.asignarPuntaje(r.answer) }))
        .filter(({ puntaje }) => typeof puntaje === 'number'));
    const questionIds = [...new Set(numericAnswers(yearRows).map(({ r }) => r.pregunta?.questionId).filter(Boolean))];
    const bankQuestions = questionIds.length
        ? await Question.findAll({ where: { id: questionIds }, attributes: ['id', 'category'] })
        : [];
    const categoryById = new Map(bankQuestions.map((q) => [q.id, q.category || SIN_CATEGORIA]));
    const categoriaDe = (r) => categoryById.get(r.pregunta?.questionId) || SIN_CATEGORIA;

    const radarCategorias = [...new Set(numericAnswers(yearRows).map(({ r }) => categoriaDe(r)))]
        .sort((a, b) => (a === SIN_CATEGORIA) - (b === SIN_CATEGORIA) || a.localeCompare(b));

    const radarByYate = [...yateGroups.entries()]
        .map(([yate, yateRows]) => {
            const answers = numericAnswers(yateRows);
            return {
                yate,
                valores: radarCategorias.map((categoria) => round2(average(
                    answers.filter(({ r }) => categoriaDe(r) === categoria).map(({ puntaje }) => puntaje),
                ))),
            };
        })
        .sort((a, b) => a.yate.localeCompare(b.yate));

    // Calificación anual por yate (todos los años, sin filtro de año ni de yate).
    const anualGroups = new Map();
    allRows.forEach((row) => {
        const yate = yateName(row);
        if (!yate) return;
        if (!anualGroups.has(yate)) anualGroups.set(yate, []);
        anualGroups.get(yate).push(row);
    });
    const anualCalificacionByYate = {
        categories: years.map(String),
        series: [...anualGroups.entries()]
            .map(([yate, yateRows]) => ({
                name: yate,
                data: years.map((year) => scoreValue(yateRows.filter((row) => evaluationDate(row).getFullYear() === year))),
            }))
            .sort((a, b) => a.name.localeCompare(b.name)),
    };

    const monthlyCalificacionByYate = [...yateGroups.entries()]
        .map(([yate, yateRows]) => ({
            yate,
            ...monthlySeriesByYear(yateRows, scoreValue),
        }))
        .sort((a, b) => a.yate.localeCompare(b.yate));

    // Igual que arriba pero con el filtro de yate aplicado — kpis y series mensuales sí
    // quedan acotados a "ese barco y ese año" cuando ambos filtros están presentes.
    const scoped = yearRows.filter((row) => matchesYate(row, yateFilter));
    const completadas = scoped.filter((row) => row.state === 'Completada').length;
    const caducadas = scoped.filter((row) => row.state === 'Caducada').length;

    return {
        years,
        kpisByYear,
        avgByYate,
        radar: { competencias: radarCategorias, series: radarByYate },
        kpis: {
            completadas,
            caducadas,
            calificacion: scoreValue(scoped),
            compliancePercent: compliancePercent(completadas, caducadas),
        },
        monthlyCalificacion: monthlySeriesByYear(scoped, scoreValue),
        monthlyCompliance: monthlySeriesByYear(scoped, complianceValue),
        monthlyCalificacionByYate,
        anualCalificacionByYate,
    };
}

function groupRowsBy(rows, keyFn) {
    const groups = new Map();
    rows.forEach((row) => {
        const key = keyFn(row);
        if (!key) return;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    });
    return groups;
}

// Nombre comparable entre evaluado y evaluador (se escriben a mano: tildes y mayúsculas varían).
function personKey(name) {
    return (name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
}

async function getPersonas({ yate, evaluado, funcion, area, anio, tipoEvaluacion, desde, hasta, cumplimiento } = {}) {
    const allRows = await loadEvaluations();
    // Siempre se resuelve: porEvaluado expone el cargo de cada persona (filtro de cargo en el front).
    const cargoMap = await buildCargoMap(allRows);
    const areaMap = area ? await buildAreaMap(allRows) : new Map();
    const wantedType = tipoEvaluacion ? TIPO_EVALUACION_TYPES[tipoEvaluacion.trim().toLowerCase()] ?? null : null;

    // "Quién" (yate/función/área/tipo de evaluación) sin año ni evaluado — de
    // aquí sale kpisByYear (tendencia por año de ese conjunto, sin importar
    // qué año esté filtrado).
    const baseRows = allRows.filter((row) => {
        if (!matchesYate(row, yate)) return false;
        if (funcion && (cargoMap.get(row.evaluated) || '').toLowerCase() !== funcion.trim().toLowerCase()) return false;
        if (area && (areaMap.get(row.evaluated) || '').toLowerCase() !== area.trim().toLowerCase()) return false;
        if (wantedType && formTypeLabel(row) !== wantedType) return false;
        return true;
    });

    const years = [...new Set(baseRows.map((row) => evaluationDate(row).getFullYear()))].sort((a, b) => a - b);
    // Acotado por año (si se filtra) pero nunca por evaluado — ranking/comparativas
    // (porEvaluado, avgByYate, monthlyCalificacionByYate) siguen mostrando a todos
    // los evaluados/yates de ese año aunque haya uno seleccionado.
    const yearRows = anio ? baseRows.filter((row) => evaluationDate(row).getFullYear() === Number(anio)) : baseRows;

    // Cumplimiento. Por defecto: evaluaciones donde la persona es el evaluado.
    // Con cumplimiento='evaluador': las que la persona tenía que responder (es el
    // evaluador), sin filtro de tipo — p. ej. un capitán no responde Liderazgo,
    // responde Desempeño de su tripulación. La calificación no cambia.
    const comoEvaluador = cumplimiento === 'evaluador';
    let complianceBase = baseRows;
    if (comoEvaluador) {
        const asEvaluated = allRows.map((row) => ({ evaluated: row.evaluator }));
        const cargoEvaluador = funcion ? await buildCargoMap(asEvaluated) : new Map();
        const areaEvaluador = area ? await buildAreaMap(asEvaluated) : new Map();
        complianceBase = allRows.filter((row) => {
            if (!matchesYate(row, yate)) return false;
            if (funcion && (cargoEvaluador.get(row.evaluator) || '').toLowerCase() !== funcion.trim().toLowerCase()) return false;
            if (area && (areaEvaluador.get(row.evaluator) || '').toLowerCase() !== area.trim().toLowerCase()) return false;
            return true;
        });
    }
    const complianceOwner = (row) => (comoEvaluador ? row.evaluator : row.evaluated);
    const complianceYearRows = anio
        ? complianceBase.filter((row) => evaluationDate(row).getFullYear() === Number(anio))
        : complianceBase;
    const complianceByPerson = new Map();
    complianceYearRows.forEach((row) => {
        const key = personKey(complianceOwner(row));
        if (!complianceByPerson.has(key)) complianceByPerson.set(key, []);
        complianceByPerson.get(key).push(row);
    });
    const complianceScoped = complianceYearRows.filter((row) => (
        !evaluado || personKey(complianceOwner(row)) === personKey(evaluado)
    ));

    const yateGroups = new Map();
    yearRows.forEach((row) => {
        const rowYate = yateName(row);
        if (!rowYate) return;
        if (!yateGroups.has(rowYate)) yateGroups.set(rowYate, []);
        yateGroups.get(rowYate).push(row);
    });
    const avgByYate = [...yateGroups.entries()]
        .map(([rowYate, yateRows]) => ({ yate: rowYate, calificacion: scoreValue(yateRows) }))
        .sort((a, b) => a.yate.localeCompare(b.yate));
    const monthlyCalificacionByYate = [...yateGroups.entries()]
        .map(([rowYate, yateRows]) => ({
            yate: rowYate,
            ...monthlySeriesByYear(yateRows, scoreValue),
        }))
        .sort((a, b) => a.yate.localeCompare(b.yate));

    const monthIndexesPresent = [...new Set(yearRows.map((row) => evaluationDate(row).getMonth()))].sort((a, b) => a - b);
    const months = monthIndexesPresent.map((monthIndex) => ({ month: MESES[monthIndex], monthIndex: monthIndex + 1 }));

    const kpisByYear = years.map((year) => {
        const yearScoreRows = baseRows.filter((row) => evaluationDate(row).getFullYear() === year);
        const yearComplianceRows = complianceBase.filter((row) => evaluationDate(row).getFullYear() === year);
        const completadas = yearComplianceRows.filter((row) => row.state === 'Completada').length;
        const caducadas = yearComplianceRows.filter((row) => row.state === 'Caducada').length;
        return {
            year,
            calificacion: scoreValue(yearScoreRows),
            compliancePercent: compliancePercent(completadas, caducadas),
            completadas,
            caducadas,
        };
    });

    const porEvaluado = [...groupRowsBy(yearRows, (row) => row.evaluated).entries()]
        .map(([evaluadoName, personRows]) => {
            const ownRows = complianceByPerson.get(personKey(evaluadoName)) || [];
            const personCompletadas = ownRows.filter((row) => row.state === 'Completada').length;
            const personCaducadas = ownRows.filter((row) => row.state === 'Caducada').length;
            return {
                evaluado: evaluadoName,
                porMes: months.map(({ month, monthIndex }) => ({
                    month,
                    monthIndex,
                    valor: scoreValue(personRows.filter((row) => evaluationDate(row).getMonth() === monthIndex - 1)),
                })),
                cumplimientoPorMes: months.map(({ month, monthIndex }) => ({
                    month,
                    monthIndex,
                    valor: complianceValue(ownRows.filter((row) => evaluationDate(row).getMonth() === monthIndex - 1)),
                })),
                cargo: cargoMap.get(evaluadoName) || null,
                total: scoreValue(personRows),
                compliancePercent: compliancePercent(personCompletadas, personCaducadas),
                completadas: personCompletadas,
                caducadas: personCaducadas,
            };
        })
        .sort((a, b) => a.evaluado.localeCompare(b.evaluado));

    // Acotado también por evaluado — el resto de campos son el "drill-down" del
    // filtro completo (kpis, series mensuales, comentarios, por evaluador).
    const scoped = yearRows.filter((row) => (
        !evaluado || row.evaluated?.trim().toLowerCase() === evaluado.trim().toLowerCase()
    ));

    const completadas = complianceScoped.filter((row) => row.state === 'Completada').length;
    const caducadas = complianceScoped.filter((row) => row.state === 'Caducada').length;
    const scoresPerRow = scoped.map(evaluationScore).filter((s) => s !== null);

    const porEvaluadorMensual = [...groupRowsBy(scoped, (row) => row.evaluator).entries()]
        .map(([evaluador, evaluatorRows]) => ({
            evaluador,
            porMes: months.map(({ month, monthIndex }) => ({
                month,
                monthIndex,
                valor: complianceValue(evaluatorRows.filter((row) => evaluationDate(row).getMonth() === monthIndex - 1)),
            })),
            total: complianceValue(evaluatorRows),
        }))
        .sort((a, b) => a.evaluador.localeCompare(b.evaluador));

    const porEvaluadorTrimestre = [...groupRowsBy(scoped, (row) => row.evaluator).entries()]
        .map(([evaluador, evaluatorRows]) => {
            const trimestres = [...new Set(evaluatorRows.map((row) => quarterOf(evaluationDate(row))))].sort();
            return {
                evaluador,
                porTrimestre: trimestres.map((trimestre) => ({
                    trimestre,
                    valor: scoreValue(evaluatorRows.filter((row) => quarterOf(evaluationDate(row)) === trimestre)),
                })),
                total: scoreValue(evaluatorRows),
            };
        })
        .sort((a, b) => a.evaluador.localeCompare(b.evaluador));

    // `scoped` ya viene ordenado por fecha descendente (loadEvaluations hace
    // ORDER BY createdAt DESC) — se limita a las 30 más recientes; sin filtro
    // esto puede ser el historial completo de la flota (miles de filas).
    // desde/hasta (YYYY-MM-DD, inclusivos) acotan solo las observaciones.
    const desdeDate = desde ? new Date(`${desde}T00:00:00`) : null;
    const hastaDate = hasta ? new Date(`${hasta}T23:59:59.999`) : null;
    const comentarios = scoped
        .filter((row) => {
            const fecha = evaluationDate(row);
            return (!desdeDate || fecha >= desdeDate) && (!hastaDate || fecha <= hastaDate);
        })
        .flatMap((row) =>
            (row.respuestas || [])
                .filter((r) => r.answer && typeof SurveyScoring.asignarPuntaje(r.answer) !== 'number')
                .map((r) => ({ evaluado: row.evaluated, evaluador: row.evaluator, texto: r.answer, fecha: evaluationDate(row).toISOString() }))
        // Con un colaborador elegido se envían todos (el front los filtra por evaluador).
        ).slice(0, evaluado ? undefined : 30);

    return {
        years,
        kpisByYear,
        kpis: {
            calificacion: scoreValue(scoped),
            calificacionMax: scoresPerRow.length ? round2(Math.max(...scoresPerRow)) : null,
            calificacionMin: scoresPerRow.length ? round2(Math.min(...scoresPerRow)) : null,
            compliancePercent: compliancePercent(completadas, caducadas),
            completadas,
            caducadas,
        },
        avgByYate,
        monthlyCalificacion: monthlySeriesByYear(scoped, scoreValue),
        monthlyCompliance: monthlySeriesByYear(complianceScoped, complianceValue),
        monthlyCalificacionByYate,
        months,
        porEvaluado,
        porEvaluadorMensual,
        porEvaluadorTrimestre,
        comentarios,
    };
}

function scoreForCompetencia(rows, competencia) {
    const numeric = rows.flatMap((row) =>
        (row.respuestas || [])
            .filter((r) => r.pregunta?.title === competencia)
            .map((r) => SurveyScoring.asignarPuntaje(r.answer))
            .filter((v) => typeof v === 'number')
    );
    return round2(average(numeric));
}

function porMesFor(rows, competencias) {
    const yearMonthKeys = [...new Set(rows.map((row) => {
        const date = evaluationDate(row);
        return `${date.getFullYear()}-${date.getMonth()}`;
    }))]
        .map((key) => {
            const [year, monthIndex] = key.split('-').map(Number);
            return { year, monthIndex };
        })
        .sort((a, b) => (a.year - b.year) || (a.monthIndex - b.monthIndex));

    return yearMonthKeys.map(({ year, monthIndex }) => {
        const monthRows = rows.filter((row) => {
            const date = evaluationDate(row);
            return date.getFullYear() === year && date.getMonth() === monthIndex;
        });
        return {
            year,
            month: MESES[monthIndex],
            monthIndex: monthIndex + 1,
            valores: competencias.map((competencia) => ({
                etiqueta: competencia,
                valor: scoreForCompetencia(monthRows, competencia),
            })),
        };
    });
}

async function getPreguntas({ evaluado, funcion, anio, yate, tipoEvaluacion } = {}) {
    const allRows = await loadEvaluations();
    const cargoMap = await buildCargoMap(allRows);
    const wantedType = tipoEvaluacion ? TIPO_EVALUACION_TYPES[tipoEvaluacion.trim().toLowerCase()] ?? null : null;

    const rows = allRows.filter((row) => {
        if (evaluado && row.evaluated?.trim().toLowerCase() !== evaluado.trim().toLowerCase()) return false;
        if (funcion && (cargoMap.get(row.evaluated) || '').toLowerCase() !== funcion.trim().toLowerCase()) return false;
        if (anio && evaluationDate(row).getFullYear() !== Number(anio)) return false;
        if (!matchesYate(row, yate)) return false;
        if (wantedType && formTypeLabel(row) !== wantedType) return false;
        return true;
    });

    const competencias = [];
    const seen = new Set();
    const questionIdByTitle = new Map();
    rows.forEach((row) => {
        (row.respuestas || []).forEach((r) => {
            const title = r.pregunta?.title;
            if (!title || seen.has(title)) return;
            if (typeof SurveyScoring.asignarPuntaje(r.answer) === 'number') {
                seen.add(title);
                competencias.push(title);
                questionIdByTitle.set(title, r.pregunta?.questionId ?? null);
            }
        });
    });

    // Categoría real del banco de preguntas (vía FormQuestion.questionId ->
    // Question.category), para poder filtrar "Promedio por pregunta" por
    // categoría en el frontend — mismo join que getColaborador().
    const questionIds = [...new Set([...questionIdByTitle.values()].filter(Boolean))];
    const bankQuestions = questionIds.length
        ? await Question.findAll({ where: { id: questionIds }, attributes: ['id', 'category'] })
        : [];
    const categoryById = new Map(bankQuestions.map((q) => [q.id, q.category || 'Sin categoría']));
    const categoriaPorPregunta = Object.fromEntries(competencias.map((title) => {
        const questionId = questionIdByTitle.get(title);
        return [title, questionId ? (categoryById.get(questionId) || 'Sin categoría') : 'Sin categoría'];
    }));

    const porMes = porMesFor(rows, competencias);

    const porFuncionMes = [...groupRowsBy(rows, (row) => cargoMap.get(row.evaluated) || null).entries()]
        .map(([funcionName, funcionRows]) => ({
            funcion: funcionName,
            porMes: porMesFor(funcionRows, competencias),
        }))
        .sort((a, b) => a.funcion.localeCompare(b.funcion));

    const porEvaluador = [...groupRowsBy(rows, (row) => row.evaluator).entries()]
        .map(([evaluador, evaluatorRows]) => ({
            evaluador,
            valores: competencias.map((competencia) => ({
                etiqueta: competencia,
                valor: scoreForCompetencia(evaluatorRows, competencia),
            })),
            calificacion: scoreValue(evaluatorRows),
        }))
        .sort((a, b) => a.evaluador.localeCompare(b.evaluador));

    return { competencias, categoriaPorPregunta, porMes, porFuncionMes, porEvaluador };
}

// Resumen completo de UN colaborador para Seguimiento: promedio por
// pregunta (con su categoría real del banco, vía FormQuestion.questionId
// -> Question.category — a diferencia de getPreguntas(), que trata cada
// título de pregunta como su propia "competencia" porque no hace este
// join), fortaleza/oportunidad de mejora e historial de evaluaciones
// individuales.
async function getColaborador({ evaluado, anio } = {}) {
    const empty = {
        calificacion: null, compliancePercent: null, completadas: 0, caducadas: 0,
        preguntas: [], competencias: [], fortaleza: null, oportunidad: null, historial: [],
    };
    if (!evaluado) return empty;

    const allRows = await loadEvaluations();
    const rows = allRows.filter((row) => {
        if (row.evaluated?.trim().toLowerCase() !== evaluado.trim().toLowerCase()) return false;
        if (anio && evaluationDate(row).getFullYear() !== Number(anio)) return false;
        return true;
    });

    const porPreguntaMap = new Map();
    rows.forEach((row) => {
        (row.respuestas || []).forEach((r) => {
            const title = r.pregunta?.title;
            const score = SurveyScoring.asignarPuntaje(r.answer);
            if (!title || typeof score !== 'number') return;
            if (!porPreguntaMap.has(title)) {
                porPreguntaMap.set(title, { scores: [], questionId: r.pregunta?.questionId ?? null });
            }
            porPreguntaMap.get(title).scores.push(score);
        });
    });

    const questionIds = [...new Set([...porPreguntaMap.values()].map((v) => v.questionId).filter(Boolean))];
    const bankQuestions = questionIds.length
        ? await Question.findAll({ where: { id: questionIds }, attributes: ['id', 'category'] })
        : [];
    const categoryById = new Map(bankQuestions.map((q) => [q.id, q.category || 'Sin categoría']));

    const preguntas = [...porPreguntaMap.entries()]
        .map(([title, { scores, questionId }]) => ({
            texto: title,
            valor: round2(average(scores)),
            respuestas: scores.length,
            categoria: questionId ? (categoryById.get(questionId) || 'Sin categoría') : 'Sin categoría',
        }))
        .sort((a, b) => b.valor - a.valor);

    const competenciaMap = new Map();
    preguntas.forEach((p) => {
        if (!competenciaMap.has(p.categoria)) competenciaMap.set(p.categoria, []);
        competenciaMap.get(p.categoria).push(p.valor);
    });
    const competencias = [...competenciaMap.entries()]
        .map(([categoria, valores]) => ({ competencia: categoria, valor: round2(average(valores)), preguntas: valores.length }))
        .sort((a, b) => b.valor - a.valor);

    const completadas = rows.filter((row) => row.state === 'Completada').length;
    const caducadas = rows.filter((row) => row.state === 'Caducada').length;

    const historial = rows
        .map((row) => ({
            id: row.id,
            formulario: row.formulario?.name || 'Formulario',
            tipo: formTypeLabel(row),
            evaluador: row.evaluator,
            estado: row.state,
            fecha: evaluationDate(row),
            valor: evaluationScore(row),
        }))
        .sort((a, b) => b.fecha - a.fecha)
        .slice(0, 30)
        .map((entry) => ({ ...entry, fecha: entry.fecha.toISOString() }));

    return {
        calificacion: scoreValue(rows),
        compliancePercent: compliancePercent(completadas, caducadas),
        completadas,
        caducadas,
        preguntas,
        competencias,
        fortaleza: preguntas[0] || null,
        oportunidad: preguntas.length ? preguntas[preguntas.length - 1] : null,
        historial,
    };
}

module.exports = {
    MESES,
    round2,
    average,
    evaluationDate,
    evaluationScore,
    yateName,
    matchesYate,
    compliancePercent,
    quarterOf,
    scoreValue,
    complianceValue,
    monthlySeriesByYear,
    loadEvaluations,
    buildCargoMap,
    getOverview,
    getYates,
    getPersonas,
    getPreguntas,
    getColaborador,
};
