const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const Order = require('../../../models/operations/orders/order.models');
const orderItems = require('../../../models/operations/orders/orderItems.models');
const Company = require('../../../models/catalogs/company.models');
const Staff = require('../../../models/catalogs/staff.models');
const AppError = require('../../../errors/AppError');
const { itemShortfall } = require('../../../utils/orderShortfall');

const C = {
    navy: '#0B2A45',
    teal: '#0F6E8C',
    text: '#2E4455',
    muted: '#7A8B99',
    line: '#E3E9EE',
    zebra: '#F7F9FB',
    red: '#B91C1C',
    redBg: '#FDECEC',
    amber: '#B45309',
    amberBg: '#FEF3E2',
};

const MARGIN = 40;
const COLUMNS = [
    { key: 'sku', label: 'SKU', width: 80 },
    { key: 'product', label: 'Producto', width: 175 },
    { key: 'ordered', label: 'Pedido', width: 58, align: 'right' },
    { key: 'received', label: 'Recibido', width: 58, align: 'right' },
    { key: 'undelivered', label: 'No entregado', width: 80, align: 'right' },
    { key: 'shortfall', label: 'Faltante', width: 64, align: 'right' },
];

const formatDate = (date) => new Date(date).toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Guayaquil' });

// Filas con novedad: ítems ya recibidos (o marcados) que quedaron cortos o con algo no entregado.
const noveltyRows = (items) => items
    .filter(item => item.status !== 'en espera')
    .map(item => ({
        sku: item.sku ?? '',
        product: item.product,
        ordered: Number(item.originalQuantity ?? item.quantity) || 0,
        received: Number(item.quantity) || 0,
        undelivered: Number(item.undeliveredQuantity) || 0,
        shortfall: itemShortfall(item),
    }))
    .filter(row => row.shortfall > 0 || row.undelivered > 0);

const loadOrder = async (orderId) => {
    const order = await Order.findOne({
        where: { id: orderId },
        include: [
            { model: orderItems, as: 'orderItems' },
            { model: Company, as: 'company', attributes: ['name'] },
            { model: Staff, as: 'responsible', attributes: ['firstName', 'lastName', 'email'] },
        ],
    });
    if (!order) throw new AppError('Pedido no encontrado', 404);
    return order;
};

const drawHeader = (doc, order) => {
    const width = doc.page.width;
    doc.rect(0, 0, width, 92).fill(C.navy);
    const logoPath = path.resolve('./uploads/companies/logo_rwittmer.png');
    if (fs.existsSync(logoPath)) {
        doc.roundedRect(width - MARGIN - 108, 18, 108, 56, 6).fill('#FFFFFF');
        doc.image(logoPath, width - MARGIN - 100, 24, { fit: [92, 44], align: 'center', valign: 'center' });
    }
    doc.fillColor('#9FC3D6').font('Helvetica-Bold').fontSize(9).text('NOVEDADES DE RECEPCIÓN', MARGIN, 26, { characterSpacing: 1.2 });
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20).text(order.name || `Pedido ${order.id}`, MARGIN, 40, { width: width - MARGIN * 2 - 120, ellipsis: true });
    doc.fillColor('#CFE0EA').font('Helvetica').fontSize(9.5).text(order.company?.name ?? '', MARGIN, 66);
};

const drawMeta = (doc, order, y) => {
    const responsible = order.responsible ? `${order.responsible.firstName} ${order.responsible.lastName}` : '—';
    const fields = [
        ['Fecha del pedido', formatDate(order.createdAt)],
        ['Guía', order.guide || '—'],
        ['Responsable', responsible],
        ['Estado', order.status],
    ];
    const colWidth = (doc.page.width - MARGIN * 2) / fields.length;
    fields.forEach(([label, value], index) => {
        const x = MARGIN + index * colWidth;
        doc.fillColor(C.muted).font('Helvetica-Bold').fontSize(7.5).text(label.toUpperCase(), x, y, { characterSpacing: 0.6 });
        doc.fillColor(C.navy).font('Helvetica-Bold').fontSize(10).text(value, x, y + 12, { width: colWidth - 10, height: 13, ellipsis: true });
    });
    return y + 40;
};

const drawTiles = (doc, rows, y) => {
    const sum = (key) => rows.reduce((acc, row) => acc + row[key], 0);
    const tiles = [
        { label: 'Ítems con novedad', value: rows.length, color: C.navy, bg: C.zebra },
        { label: 'Unidades faltantes', value: sum('shortfall'), color: C.red, bg: C.redBg },
        { label: 'No entregadas', value: sum('undelivered'), color: C.amber, bg: C.amberBg },
    ];
    const gap = 12;
    const width = (doc.page.width - MARGIN * 2 - gap * (tiles.length - 1)) / tiles.length;
    tiles.forEach((tile, index) => {
        const x = MARGIN + index * (width + gap);
        doc.roundedRect(x, y, width, 58, 8).fill(tile.bg);
        doc.fillColor(C.muted).font('Helvetica-Bold').fontSize(7.5).text(tile.label.toUpperCase(), x + 14, y + 12, { characterSpacing: 0.6 });
        doc.fillColor(tile.color).font('Helvetica-Bold').fontSize(22).text(String(tile.value), x + 14, y + 26);
    });
    return y + 78;
};

const drawTableHeader = (doc, y) => {
    doc.rect(MARGIN, y, doc.page.width - MARGIN * 2, 24).fill(C.navy);
    let x = MARGIN;
    for (const column of COLUMNS) {
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8)
            .text(column.label.toUpperCase(), x + 6, y + 8, { width: column.width - 12, align: column.align ?? 'left' });
        x += column.width;
    }
    return y + 24;
};

const drawRow = (doc, row, index, y) => {
    const height = 26;
    if (index % 2) doc.rect(MARGIN, y, doc.page.width - MARGIN * 2, height).fill(C.zebra);
    let x = MARGIN;
    for (const column of COLUMNS) {
        const value = row[column.key];
        let color = C.text;
        let font = 'Helvetica';
        if (column.key === 'shortfall' && value > 0) { color = C.red; font = 'Helvetica-Bold'; }
        if (column.key === 'undelivered' && value > 0) { color = C.amber; font = 'Helvetica-Bold'; }
        if (column.key === 'product') { color = C.navy; font = 'Helvetica-Bold'; }
        doc.fillColor(color).font(font).fontSize(8.5)
            .text(String(value), x + 6, y + 9, { width: column.width - 12, height: 11, align: column.align ?? 'left', ellipsis: true });
        x += column.width;
    }
    doc.moveTo(MARGIN, y + height).lineTo(doc.page.width - MARGIN, y + height).lineWidth(0.5).strokeColor(C.line).stroke();
    return y + height;
};

const drawFooters = (doc) => {
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        doc.page.margins.bottom = 0; // si no, escribir en el pie abre una página nueva
        const y = doc.page.height - 30;
        doc.fillColor(C.muted).font('Helvetica').fontSize(7.5)
            .text(`Generado el ${formatDate(new Date())} · SIG Rolf Wittmer`, MARGIN, y, { lineBreak: false })
            .text(`Página ${i + 1} de ${range.count}`, MARGIN, y, { width: doc.page.width - MARGIN * 2, align: 'right', lineBreak: false });
    }
};

// PDF con los faltantes y lo no entregado del pedido; lo usan el correo y la descarga.
const buildOrderNoveltiesPDF = async (orderId) => {
    const order = await loadOrder(orderId);
    const rows = noveltyRows(order.orderItems ?? []);

    const doc = new PDFDocument({ size: 'A4', margin: MARGIN, bufferPages: true, info: { Title: `Novedades ${order.name ?? ''}` } });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    const done = new Promise((resolve, reject) => { doc.on('end', resolve); doc.on('error', reject); });

    drawHeader(doc, order);
    let y = drawMeta(doc, order, 112);
    y = drawTiles(doc, rows, y);

    if (!rows.length) {
        doc.fillColor(C.text).font('Helvetica').fontSize(11).text('El pedido se recibió completo, sin novedades.', MARGIN, y);
    } else {
        y = drawTableHeader(doc, y);
        const bottom = doc.page.height - 50;
        rows.forEach((row, index) => {
            if (y + 26 > bottom) {
                doc.addPage();
                y = drawTableHeader(doc, MARGIN);
            }
            y = drawRow(doc, row, index, y);
        });
        doc.fillColor(C.muted).font('Helvetica').fontSize(8)
            .text('Faltante: pendiente de llegar. No entregado: el proveedor no lo entregará; queda como historial.', MARGIN, y + 12, { width: doc.page.width - MARGIN * 2 });
    }

    drawFooters(doc);
    doc.end();
    await done;
    return { buffer: Buffer.concat(chunks), order, rows };
};

module.exports = { buildOrderNoveltiesPDF, noveltyRows };
