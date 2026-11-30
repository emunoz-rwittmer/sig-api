jest.mock('../../../src/utils/database', () => ({}));
const { legacyScore, toObjects } = require('../../../src/scripts/migrateOptionScores');

describe('migrateOptionScores', () => {
    it('asigna 5..1 por posición aunque una opción no tenga número legible', () => {
        const options = toObjects([
            '✅ Siempre 5 (0 a 1 llamados de atención)',
            '👍Casi siempre 4 (2 llamados de atención)',
            '🤔 A veces cumple 3 (3 llamados de atención)',
            '⚠️Rara vez cumple 2 (4 llamados de atención)',
            '❌Casi Nunca cumple  (5 llamados de atención)',
        ]);
        expect(options.map((o) => o.score)).toEqual([5, 4, 3, 2, 1]);
    });

    it('respeta escalas ascendentes y listas por palabras', () => {
        expect(toObjects(['Totalmente en desacuerdo (1)', 'En desacuerdo (2)', 'Neutral (3)', 'De acuerdo (4)', 'Totalmente de acuerdo (5)']).map((o) => o.score))
            .toEqual([1, 2, 3, 4, 5]);
        expect(toObjects(['Casi siempre', 'Con frecuencia', 'Mas o menos', 'Rara vez', 'Casi nunca']).map((o) => o.score))
            .toEqual([5, 4, 3, 2, 1]);
    });

    it('deja sin valor las opciones que no son escala y no toca las ya migradas', () => {
        expect(toObjects(['Sí', 'No'])).toEqual([{ text: 'Sí', score: null }, { text: 'No', score: null }]);
        const ya = [{ text: 'Siempre', score: 7 }];
        expect(toObjects(ya)).toBe(ya);
        expect(toObjects(null)).toBeNull();
    });

    it('legacyScore traduce textos históricos', () => {
        expect(legacyScore('✅ Siempre (5)')).toBe(5);
        expect(legacyScore('Muy Bueno')).toBe(4);
        expect(legacyScore('Exclenete')).toBe(5);
        expect(legacyScore('✅ Siempre (5) (0-1 llamados de atención)')).toBe(5);
        expect(legacyScore('Ninguna')).toBeNull();
    });
});
