const fs = require('fs').promises;
const Mails = require('./mailTemplates');
const MailsConfirmation = require('./mailConfirmation');
const MailsOrder = require('./mailOrder');
const MailsSolicitudes = require('./mailRequests');
const MailsDocumentation = require('./mailDocumentation');
const MailsMaintenance = require('./mailMaintenance');
require('dotenv').config();
const sgMail = require('@sendgrid/mail');
sgMail.setApiKey(process.env.SENDGRID_API_KEY);

const FROM_EMAIL = 'notify-sig@rwittmer.com';

const RECIPIENTS = {
    edison: 'edison@tiptoptravel.ec',
    belen: 'belen@rwittmer.com',
    edwin: 'edwin@rwittmer.com',
    fabian: 'fabian@rwittmer.com',
    felix: 'felix@rwittmer.com',
    enrique: 'enrique@rwittmer.com',
    mirian: 'mirian@rwittmer.com',
    marjuri: 'marjuri@rwittmer.com',
    rosa: 'rosa@tiptoptravel.ec',
    javier: 'javier@tiptoptravel.ec',
    lorena: 'lorena@tiptoptravel.ec',
    charles: 'charles@rwittmer.com',
    bryan: 'garciapomader28@gmail.com',
};

const sendMail = (msg) =>
    sgMail
        .send(msg)
        .then(() => {
            console.log('Email sent')
        })
        .catch((error) => {
            console.error(error)
        });

const EMAIL_ACTIONS = {
    'new user': {
        subject: 'Acceso sistema interno',
        buildHtml: (user, passwordGenerated) => Mails.htmlNewUser(user, passwordGenerated),
    },
    'forgot passowrd': {
        subject: 'Restablecimiento de contraseña',
        buildHtml: (user, passwordGenerated) => Mails.htmlForgotPassword(user, passwordGenerated),
    },
    'new evaluation': {
        subject: 'Evaluación de desempeño',
        buildHtml: (user) => Mails.htmlContentNewEvaluations(user.dataValues),
    },
    'retroalimetation': {
        subject: 'Retroalimentación evaluaciones de desempeño',
        buildHtml: (_user, _passwordGenerated, _userCopy, bodyMail) => Mails.htmlContentRetoalimentationEvaluation(bodyMail),
    },
};

// Acción por defecto: replica el fallback original (subject de evaluación + html de forgot password)
// para cualquier action no reconocida.
const DEFAULT_EMAIL_ACTION = {
    subject: 'Evaluación de desempeño',
    buildHtml: (user, passwordGenerated) => Mails.htmlForgotPassword(user, passwordGenerated),
};

// SendGrid rechaza direcciones repetidas entre to/cc: el filtro recuerda las ya usadas.
const uniqueEmails = () => {
    const seen = new Set();
    return (emails) => emails.filter((email) => {
        const key = email?.trim().toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

const sendEmail = (user, passwordGenerated, action, userCopy, bodyMail) => {
    const { subject, buildHtml } = EMAIL_ACTIONS[action] || DEFAULT_EMAIL_ACTION;
    const unique = uniqueEmails();
    unique([user.email]);
    const msg = {
        to: user.email,
        from: FROM_EMAIL,
        cc: action === 'retroalimetation' ? unique([userCopy.email, RECIPIENTS.mirian, RECIPIENTS.belen]) : "",
        subject,
        html: buildHtml(user, passwordGenerated, userCopy, bodyMail),
    };
    return sendMail(msg);
}

// Prueba del correo de retroalimentación: solo a `to`, sin copias. No traga el error para poder avisar si falla.
const sendEmailRetroalimentacionTest = (to, bodyMail) => {
    const { subject, buildHtml } = EMAIL_ACTIONS.retroalimetation;
    return sgMail.send({
        to,
        from: FROM_EMAIL,
        subject: `[PRUEBA] ${subject}`,
        html: buildHtml(null, null, null, bodyMail),
    });
}

const sendEmailCommentCard = () => {
    const html = Mails.htmlContentCommentCards()
    return sendMail({
        to: RECIPIENTS.edison,
        from: FROM_EMAIL,
        subject: 'Comment Cards creadas con exito',
        html,
    });
}

const sendInvoiceEmail = async (data) => {
    const html = MailsConfirmation.htmlInvoicePassenger(data)

    try {
        const fileContent = await fs.readFile(data.invoicePath);
        const base64Content = fileContent.toString('base64');

        const msg = {
            to: data.passengerEmail,
            from: FROM_EMAIL,
            subject: 'Bar Notification',
            html,
            attachments: [
                {
                    content: base64Content,
                    filename: `Invoice_${data.passengerName.replace(/\s+/g, '_')}.pdf`,
                    type: 'application/pdf',
                    disposition: 'attachment'
                },
            ],
        }
        await sendMail(msg);
    } catch (error) {
        console.error(error)
    }
}

const sendBarConsumption = (data) => {
    const html = MailsConfirmation.htmlConsumoRealizado(data)
    return sendMail({
        to: data.passengerEmail,
        from: FROM_EMAIL,
        subject: 'Bar Consumption Notification',
        html,
    });
}

const sendEmailEvaluationCrew = () => {
    const html = Mails.htmlContentNewEvaluations()
    return sendMail({
        to: RECIPIENTS.belen,
        from: FROM_EMAIL,
        cc: RECIPIENTS.edison,
        subject: 'Evaluaciónes de desempeño creadas y enviadas',
        html,
    });
}

const sendEmailPasswordStaff = (user, passwordGenerated) => {
    const html = Mails.htmlStaffForgotPassword(user, passwordGenerated)
    return sendMail({
        to: user.email,
        from: FROM_EMAIL,
        subject: 'Restablecimiento de contraseña',
        html,
    });
}

const sendEmailNewOrder = (companyName) => {
    const html = MailsOrder.htmlNewOrder(companyName)
    return sendMail({
        to: RECIPIENTS.edwin,
        from: FROM_EMAIL,
        cc: RECIPIENTS.belen,
        subject: 'Pedido recibido',
        html,
    });
}

const sendEmailRegisterNovelty = (counter, observations) => {
    const html = MailsOrder.htmlRegisterNovelty(counter, observations)
    return sendMail({
        to: RECIPIENTS.edwin,
        from: FROM_EMAIL,
        cc: [RECIPIENTS.belen, RECIPIENTS.edison],
        subject: `Registro ${counter} ingresado con novedad`,
        html,
    });
}

// Requiere aquí para no cargar modelos al importar el mailer.
const sendEmailOrderNovelties = async (orderId) => {
    const { buildOrderNoveltiesPDF } = require('../services/operations/orders/orderNoveltiesPDF');
    const { buffer, order, rows } = await buildOrderNoveltiesPDF(orderId);
    const cc = [RECIPIENTS.edwin, RECIPIENTS.belen].filter(email => email !== order.responsible?.email);
    return sendMail({
        to: order.responsible?.email || RECIPIENTS.edwin,
        from: FROM_EMAIL,
        cc: order.responsible?.email ? cc : [RECIPIENTS.belen],
        subject: `Pedido ${order.name}: novedades de recepción`,
        html: MailsOrder.htmlOrderNovelties(order, rows),
        attachments: [{
            content: buffer.toString('base64'),
            filename: `Novedades_${String(order.name ?? order.id).replace(/[^\w-]+/g, '_')}.pdf`,
            type: 'application/pdf',
            disposition: 'attachment',
        }],
    });
}

const sendEmailNewRequest = (companyName) => {
    const html = MailsOrder.htmlNewRequest(companyName)
    return sendMail({
        to: RECIPIENTS.fabian,
        from: FROM_EMAIL,
        cc: RECIPIENTS.felix,
        subject: 'Requerimiento recibido',
        html,
    });
}

const sendConfirmationEmail = (action, companyName, user) => {
    const html = MailsConfirmation.htmlConfirmationOrder(action, companyName, user.dataValues)
    return sendMail({
        to: user.email,
        from: FROM_EMAIL,
        subject: `Su ${action} se envio correctamente`,
        html,
    });
}

const sendDispatchEmail = (action, content) => {
    const html = MailsConfirmation.htmlDispatch(action, content.dataValues)
    return sendMail({
        to: content.responsible.email,
        from: FROM_EMAIL,
        subject: `Su ${action} ha sido despachado`,
        html,
    });
}

// formatId -> constructor de la lista de CC. Agregar un nuevo formato con CC
// especial solo requiere añadir una entrada aquí, sin tocar sendEmailNuevaSolicitud.
const TICKET_CC = () => [RECIPIENTS.javier, RECIPIENTS.mirian, RECIPIENTS.marjuri, RECIPIENTS.rosa, RECIPIENTS.lorena];

const GPS_CC = (_yachtEmail, isGps) => (isGps ? [RECIPIENTS.mirian] : undefined);

const FORMAT_CC_MAP = {
    1: TICKET_CC, // Solicitud ticket trimestral
    2: TICKET_CC, // Solicitud ticket con descuento rol de pagos
    5: GPS_CC, // Solicitud anticipo de sueldo
    6: GPS_CC, // Solicitud de préstamo
    10: (yachtEmail) => [RECIPIENTS.mirian, `${yachtEmail}`],
    11: () => [RECIPIENTS.mirian],
    12: () => [RECIPIENTS.mirian],
};

const sendEmailNuevaSolicitud = async (formatId, dataMail, adjuntos, yachtEmail, isGps) => {
    try {
        const html = MailsSolicitudes.htmlNuevaSolicitud(dataMail);

        const msg = {
            to: [RECIPIENTS.belen],
            from: FROM_EMAIL,
            subject: `${dataMail.formato} de ${dataMail.staff}`,
            html,
            attachments: adjuntos,
        };

        const buildCc = FORMAT_CC_MAP[formatId];
        if (buildCc) {
            msg.cc = buildCc(yachtEmail, isGps);
        }

        await sgMail.send(msg);

    } catch (error) {
        console.error('Error enviando correo:', error);
    }
};

const sendEmailConfirmacion = (dataMail) => {
    const html = MailsSolicitudes.htmlConfirmacionLectura(dataMail);
    return sendMail({
        to: RECIPIENTS.belen,
        from: FROM_EMAIL,
        subject: 'Confirmación de lectura',
        html,
    });
}

// Un solo correo por documento: tripulante, barco(s), Mirian y Belén.
const buildDocumentExpiringRecipients = (staff, yachts = []) => {
    const unique = uniqueEmails();

    const to = unique([staff.email || RECIPIENTS.belen]);
    const cc = unique([...yachts.map((yacht) => yacht.email), RECIPIENTS.mirian, RECIPIENTS.belen]);
    return { to, cc };
}

// Devuelve la promesa de SendGrid sin tragar el error: si falla, el cron no marca el aviso como enviado.
const sendEmailStaffDocumentExpiring = (staff, document, stage, expiryDate, yachts = []) => {
    const html = MailsDocumentation.htmlStaffDocumentExpiring(staff, document, stage, expiryDate, yachts);
    const fullName = `${staff.firstName} ${staff.lastName}`;
    return sgMail.send({
        ...buildDocumentExpiringRecipients(staff, yachts),
        from: FROM_EMAIL,
        subject: stage === 'expired'
            ? `Documento vencido: ${document.name} - ${fullName}`
            : `Documento por caducar: ${document.name} - ${fullName}`,
        html,
    });
}

// Devuelve la promesa de SendGrid sin tragar el error: si falla, el cron no marca las alertas como avisadas.
const sendEmailMaintenanceAlerts = (groups, newIds) => {
    const overdue = groups.reduce((sum, group) => sum + group.alerts.filter((a) => a.status === 'vencida').length, 0);
    const total = groups.reduce((sum, group) => sum + group.alerts.length, 0);
    return sgMail.send({
        to: [RECIPIENTS.charles, RECIPIENTS.fabian, RECIPIENTS.bryan],
        from: FROM_EMAIL,
        subject: overdue
            ? `Mantenimiento: ${overdue} vencidos y ${total - overdue} próximos`
            : `Mantenimiento: ${total} próximos a vencer`,
        html: MailsMaintenance.htmlMaintenanceAlerts(groups, newIds),
    });
}

const sendEmailGuiaRemisionCreada = (dataMail, fileName, filePath) => {
    const html = MailsSolicitudes.htmlGuiaRemisionCreada(dataMail);
    return sendMail({
        to: RECIPIENTS.belen,
        from: FROM_EMAIL,
        cc: [RECIPIENTS.enrique, RECIPIENTS.edwin],
        subject: 'Confirmación de guía de remisión',
        html,
        attachments: [
            {
                content: filePath, // contenido en base64
                filename: fileName,
                type: 'application/pdf',
                disposition: 'attachment',
            },
        ],
    });
}

module.exports = {
    sendEmail,
    sendEmailRetroalimentacionTest,
    sendBarConsumption,
    sendInvoiceEmail,
    sendEmailEvaluationCrew,
    sendEmailCommentCard,
    sendEmailPasswordStaff,
    sendEmailNewOrder,
    sendEmailRegisterNovelty,
    sendEmailOrderNovelties,
    sendConfirmationEmail,
    sendDispatchEmail,
    sendEmailNewRequest,
    sendEmailNuevaSolicitud,
    sendEmailConfirmacion,
    sendEmailGuiaRemisionCreada,
    sendEmailStaffDocumentExpiring,
    buildDocumentExpiringRecipients,
    sendEmailMaintenanceAlerts
};
