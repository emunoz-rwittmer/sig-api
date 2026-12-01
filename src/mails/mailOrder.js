require('dotenv').config();
const { mailLayout } = require('./mailLayout');

class MailOrder {
  static htmlNewOrder(company) {
    const bodyHtml = `
              <div class="body-container">
                <p>Hola has recibido un nuevo pedido para la empresa</p>
                <p>${company}</p>
              </div>
              <div class="body-container">
                <p>Inicia sesión con tus credenciales para revisarlo</p>
              </div>
            `;
    return mailLayout({
      title: 'Has recibido un nuevo pedido',
      bodyHtml,
      button: { text: 'Iniciar sesión', href: process.env.URL_STAFFS }
    });
  }

  static htmlRegisterNovelty(counter, observations) {
    const safeObservations = String(observations ?? '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const bodyHtml = `
              <div class="body-container">
                <p>Galápagos ingresó el registro <strong>${counter}</strong> con diferencias frente a lo despachado.</p>
                <p>Observación: ${safeObservations}</p>
              </div>
              <div class="body-container">
                <p>Revisa el registro y aplica el ajuste en la bodega de origen.</p>
              </div>
            `;
    return mailLayout({
      title: 'Registro con novedad',
      bodyHtml,
      button: { text: 'Iniciar sesión', href: process.env.URL_STAFFS }
    });
  }

  static htmlOrderNovelties(order, rows) {
    const escape = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const shortfall = rows.reduce((acc, row) => acc + row.shortfall, 0);
    const undelivered = rows.reduce((acc, row) => acc + row.undelivered, 0);
    const bodyHtml = `
              <div class="body-container">
                <p>El pedido <strong>${escape(order.name)}</strong> de <strong>${escape(order.company?.name)}</strong> se cerró con diferencias frente a lo solicitado.</p>
                <p>${rows.length} ítems con novedad · ${shortfall} unidades faltantes · ${undelivered} no entregadas.</p>
              </div>
              <div class="body-container">
                <p>Adjunto encontrarás el detalle en PDF. También puedes revisarlo desde el botón "Novedades" del pedido.</p>
              </div>
            `;
    return mailLayout({
      title: 'Pedido con novedades',
      bodyHtml,
      button: { text: 'Iniciar sesión', href: process.env.URL_STAFFS }
    });
  }

  static htmlNewRequest(company) {
    const bodyHtml = `
              <div class="body-container">
                <p>Hola has recibido un nuevo requerimiento para la embarcación</p>
                <p>${company}</p>
              </div>
              <div class="body-container">
                <p>Inicia sesión con tus credenciales para revisarlo</p>
              </div>
            `;
    return mailLayout({
      title: 'Has recibido un nuevo pedido',
      bodyHtml,
      button: { text: 'Iniciar sesión', href: process.env.URL_STAFFS }
    });
  }
}

module.exports = MailOrder;
