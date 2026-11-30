// Valor de una respuesta: el `score` configurado en la opción elegida; en
// escalas, el número marcado. Texto libre u opción sin valor → null.
function answerScore(question, answer) {
    if (!question || answer == null) return null;
    if (question.type === 'scale') {
        const n = Number(answer);
        return Number.isFinite(n) ? n : null;
    }
    const text = String(answer).trim();
    const option = (question.options ?? []).find((o) => String(o?.text ?? '').trim() === text);
    return typeof option?.score === 'number' ? option.score : null;
}

module.exports = { answerScore };
