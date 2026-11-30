const { answerScore } = require('../../../src/utils/answerScore');

describe('answerScore', () => {
    const choice = { type: 'opcion multiple', options: [{ text: 'Siempre', score: 5 }, { text: 'Sí', score: null }] };

    it('usa el valor configurado de la opción elegida', () => {
        expect(answerScore(choice, 'Siempre')).toBe(5);
        expect(answerScore(choice, ' Siempre ')).toBe(5);
    });

    it('devuelve null para opciones sin valor, texto libre o pregunta desconocida', () => {
        expect(answerScore(choice, 'Sí')).toBeNull();
        expect(answerScore(choice, 'otra cosa')).toBeNull();
        expect(answerScore({ type: 'texto' }, 'Todo bien')).toBeNull();
        expect(answerScore(undefined, '5')).toBeNull();
    });

    it('en escalas toma el número marcado', () => {
        expect(answerScore({ type: 'scale' }, '4')).toBe(4);
        expect(answerScore({ type: 'scale' }, 'x')).toBeNull();
    });
});
