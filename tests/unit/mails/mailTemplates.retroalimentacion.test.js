const Mails = require('../../../src/mails/mailTemplates');

describe('htmlContentRetoalimentationEvaluation', () => {
    it('conserva párrafos, líneas en blanco, viñetas y sangrías', () => {
        const html = Mails.htmlContentRetoalimentationEvaluation('Estimado Juan,\r\n\r\nTexto.\n  * Plan de Acción: curso 10:30\n    detalle');
        expect(html).toContain([
            '<p style="margin: 8px 0;">Estimado Juan,</p>',
            '<br>',
            '<p style="margin: 8px 0;">Texto.</p>',
            '<p style="margin: 8px 0 8px 20px;">• <strong>Plan de Acción:</strong> curso 10:30</p>',
            '<p style="margin: 8px 0 8px 32px;">detalle</p>',
        ].join('\n'));
    });

    it('escapa el HTML escrito en el mensaje', () => {
        const html = Mails.htmlContentRetoalimentationEvaluation('nota < 4 & <b>x</b>');
        expect(html).toContain('nota &lt; 4 &amp; &lt;b&gt;x&lt;/b&gt;');
    });
});
