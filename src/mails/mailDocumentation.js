require('dotenv').config();
const moment = require('moment');
const { mailLayout } = require('./mailLayout');

// Frase según la etapa del aviso (90 días, 30 días o el día que vence).
const describeStage = (stage, expiryDate, now = moment()) => {
  const daysLeft = moment(expiryDate).startOf('day').diff(moment(now).startOf('day'), 'days');

  if (stage === 'expired') return daysLeft === 0 ? 'vence hoy' : 'ya caducó';
  return `caduca en ${daysLeft} ${daysLeft === 1 ? 'día' : 'días'}`;
};

class MailDocumentation {
  static htmlStaffDocumentExpiring(staff, document, stage, expiryDate, yachts = []) {
    const formattedDate = moment(expiryDate).format('DD/MM/YYYY');
    const yachtNames = yachts.map((yacht) => yacht.name).filter(Boolean).join(', ');
    const bodyHtml = `
              <p>Hola, <strong>${staff.firstName} ${staff.lastName}</strong>.</p>
              <div class="body-container">
                <p>Tu documento <span class="highlight">${document.name}</span> ${describeStage(stage, expiryDate)}.</p>
                <p>Fecha de caducidad: <strong>${formattedDate}</strong></p>
                ${yachtNames ? `<p>Barco: <strong>${yachtNames}</strong></p>` : ''}
                <p>Por favor gestiona la renovación y actualiza el documento en el sistema lo antes posible.</p>
              </div>
            `;
    return mailLayout({
      title: stage === 'expired' ? 'Documento vencido' : 'Documento por caducar',
      bodyHtml,
      button: { text: 'Iniciar sesión', href: process.env.URL_STAFFS }
    });
  }
}

module.exports = MailDocumentation;
