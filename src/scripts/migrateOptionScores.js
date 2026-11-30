// Migra las evaluaciones al esquema de valor por opción (ver
// docs/superpowers/specs/2026-11-30-form-answers-score-migration.sql):
//   1. form_questions.opciones: ["texto"] -> [{ text, score }]
//   2. form_answers.score: valor de cada respuesta ya guardada
//   3. tipos viejos 'Opción múltiple' / 'Lista desplegable' -> 'opcion multiple' / 'lista'
// Idempotente: las opciones ya convertidas se respetan y el score se recalcula.
//
// Uso:
//   npm run migrate:option-scores -- --dry-run   (solo reporta)
//   npm run migrate:option-scores                (aplica en una transacción)

const db = require("../utils/database");
const { answerScore } = require("../utils/answerScore");

// Única copia que queda de la antigua asignarPuntaje (+ typo "Exclenete" visto
// en producción): solo para traducir datos históricos, no usar en código nuevo.
const LEGACY_WORDS = {
    5: ["casi siempre", "excelente", "exclenete", "siempre"],
    4: ["con frecuencia", "muy bueno"],
    3: ["mas o menos", "más o menos", "bueno"],
    2: ["a veces", "regular"],
    1: ["casi nunca", "ineficiente"],
};
function legacyScore(text) {
    if (typeof text !== "string") return null;
    const t = text.replace(/✅|✔️|☑️/gu, "").replace(/\s+/g, " ").trim();
    const m = t.match(/^[1-5]$/) || t.match(/\(([1-5])\)\s*$/) || t.match(/\(([1-5])\)/) || t.match(/\b([1-5])\s*\(/) || t.match(/^([1-5])\b/);
    if (m) return Number(m[1] ?? m[0]);
    for (const [score, words] of Object.entries(LEGACY_WORDS)) {
        if (words.includes(t.toLowerCase())) return Number(score);
    }
    return null;
}

// Escalas de 5 opciones: si los números legibles siguen el orden 5..1 (o 1..5)
// se asigna por posición. Cubre opciones sin número legible como
// "❌Casi Nunca cumple (5 llamados de atención)" o "Rara vez".
function optionScores(texts) {
    const parsed = texts.map(legacyScore);
    if (texts.length === 5 && parsed.some((p) => p != null)) {
        if (parsed.every((p, i) => p == null || p === 5 - i)) return texts.map((_, i) => 5 - i);
        if (parsed.every((p, i) => p == null || p === i + 1)) return texts.map((_, i) => i + 1);
    }
    return parsed;
}

function toObjects(options) {
    if (!Array.isArray(options)) return options;
    if (options.every((o) => o && typeof o === "object")) return options; // ya migradas
    const texts = options.map((o) => String(o ?? ""));
    const scores = optionScores(texts);
    return texts.map((text, i) => ({ text: text.trim(), score: scores[i] }));
}

const TYPE_FIX = { "Opción múltiple": "opcion multiple", "Lista desplegable": "lista" };

async function run() {
    await db.authenticate();
    const dryRun = process.argv.includes("--dry-run");

    const [columns] = await db.query("SHOW COLUMNS FROM form_answers LIKE 'score'");
    if (!columns.length && !dryRun) throw new Error("Falta la columna form_answers.score: correr primero el .sql de la migración.");

    const [questions] = await db.query("SELECT id, type, opciones FROM form_questions");
    const migrated = new Map();
    const questionUpdates = [];
    for (const q of questions) {
        const raw = typeof q.opciones === "string" ? JSON.parse(q.opciones) : q.opciones;
        const options = toObjects(raw);
        const type = TYPE_FIX[q.type] ?? q.type;
        migrated.set(q.id, { type, options });
        if (JSON.stringify(options) !== JSON.stringify(raw) || type !== q.type) questionUpdates.push({ id: q.id, type, options });
    }

    console.log("=== Opciones (texto -> valor) ===");
    const seen = new Set();
    for (const { options } of questionUpdates) {
        for (const o of options ?? []) {
            const key = `${o.text} -> ${o.score ?? "sin valor"}`;
            if (!seen.has(key)) {
                seen.add(key);
                console.log("  ", key);
            }
        }
    }

    // Una actualización por (pregunta, texto de respuesta), no por fila.
    const [groups] = await db.query("SELECT pregunta_id, respuesta, COUNT(*) n FROM form_answers GROUP BY pregunta_id, respuesta");
    const answerUpdates = [];
    const stats = { porOpcion: 0, porTextoHistorico: 0, sinValor: 0, cambiaVsAntes: 0 };
    const cambios = new Map();
    for (const g of groups) {
        const q = migrated.get(g.pregunta_id);
        const n = Number(g.n);
        let score = answerScore(q, g.respuesta);
        if (score != null) {
            stats.porOpcion += n;
        } else if (legacyScore(g.respuesta) != null) {
            // Opciones que luego se renombraron ("Muy bueno") o texto que antes ya
            // puntuaba: se conserva el valor histórico para no mover notas ya dadas.
            score = legacyScore(g.respuesta);
            stats.porTextoHistorico += n;
        } else {
            stats.sinValor += n;
        }

        const antes = legacyScore(g.respuesta);
        if (antes !== score) {
            stats.cambiaVsAntes += n;
            const key = `"${g.respuesta}": ${antes ?? "sin valor"} -> ${score ?? "sin valor"}`;
            cambios.set(key, (cambios.get(key) ?? 0) + n);
        }
        answerUpdates.push({ preguntaId: g.pregunta_id, respuesta: g.respuesta, score });
    }

    console.log("\n=== Respuestas ===");
    console.log("Preguntas a actualizar:", questionUpdates.length);
    console.log(stats);
    console.log("Respuestas cuyo valor cambia respecto a su texto:");
    [...cambios].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => console.log(`  ${n}x ${k}`));

    if (dryRun) {
        console.log("\n--dry-run: no se escribió nada.");
        return;
    }

    await db.transaction(async (transaction) => {
        for (const { id, type, options } of questionUpdates) {
            await db.query("UPDATE form_questions SET type = ?, opciones = ? WHERE id = ?", {
                replacements: [type, options == null ? null : JSON.stringify(options), id],
                transaction,
            });
        }
        for (const { preguntaId, respuesta, score } of answerUpdates) {
            await db.query("UPDATE form_answers SET score = ? WHERE pregunta_id <=> ? AND respuesta = ?", {
                replacements: [score, preguntaId, respuesta],
                transaction,
            });
        }
    });
    console.log(`\nListo: ${questionUpdates.length} preguntas y ${answerUpdates.length} grupos de respuestas actualizados.`);
}

if (require.main === module) {
    run()
        .then(() => process.exit(0))
        .catch((error) => {
            console.error(error);
            process.exit(1);
        });
}

module.exports = { legacyScore, optionScores, toObjects };
