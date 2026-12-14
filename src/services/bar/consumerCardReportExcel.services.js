const { createReport, newSheet, writeKpis, writeTable, writeSection, saveWorkbook, formatDay, FIRST_ROW } = require('../../utils/excelReport');

const IVA = 0.15;
const isSet = (value) => value && value !== 'undefined' && value !== 'null';
// El total de la tarjeta incluye IVA: se desglosa igual que en el informe PDF.
const breakdown = (total) => {
    const subtotal = Number((Number(total || 0) / (1 + IVA)).toFixed(2));
    return { subtotal, iva: Number((subtotal * IVA).toFixed(2)), total: Number(total || 0) };
};
const sumOf = (rows, index) => Number(rows.reduce((sum, row) => sum + Number(row[index] || 0), 0).toFixed(2));

// Columnas en el mismo orden que el reporte original del bar.
const CONSUMER_COLS = [
    { title: 'Pasajero', kind: 'strong' }, { title: 'Identificación' }, { title: 'Tipo', kind: 'center' },
    { title: 'Inicio crucero', kind: 'day' }, { title: 'Fin crucero', kind: 'day' }, { title: 'Cabina', kind: 'center' },
    { title: 'Tarjeta N°', kind: 'mono' }, { title: 'Contado', kind: 'money' }, { title: 'Tarjeta', kind: 'money' },
    { title: 'Subtotal', kind: 'money' }, { title: 'IVA 15 %', kind: 'money' }, { title: 'Total', kind: 'money' },
    { title: 'Método de pago' }, { title: 'Recibo N°', kind: 'mono' },
    { title: 'Cuenta pagada', kind: 'yn' }, { title: 'Ítems', kind: 'int' },
];
const CONSUMER_MONEY = [7, 8, 9, 10, 11];
// El subtotal sin IVA va en Tarjeta si se pagó con tarjeta de crédito; efectivo y transferencia van en Contado.
const CARD_PAYMENT = 'tc';
const CORTECY_COLS = [
    { title: 'Tarjeta N°', kind: 'mono' }, { title: 'Subtotal', kind: 'money' }, { title: 'IVA 15 %', kind: 'money' },
    { title: 'Total', kind: 'money' }, { title: 'Observación' }, { title: 'Ítems', kind: 'int' },
    { title: 'Creada', kind: 'date' }, { title: 'Estado', kind: 'center' },
];
const CORTECY_MONEY = [1, 2, 3];

const consumerRow = (card) => {
    const money = breakdown(card.totalCount);
    const passenger = card.passenger || {};
    return [
        passenger.name || 'N/A', passenger.identificationNumber || '', passenger.type || 'N/A',
        passenger.cruiseStartDate, passenger.cruiseEndDate, String(passenger.cabin ?? 'N/A'), card.numberCard || 'N/A',
        card.paymentType === CARD_PAYMENT ? null : money.subtotal, card.paymentType === CARD_PAYMENT ? money.subtotal : null,
        money.subtotal, money.iva, money.total,
        card.paymentType || 'N/A', card.receiptNumber || 'N/A',
        card.paidAccount ? 'Sí' : 'No', card.items?.length || 0,
    ];
};
const cortecyRow = (card) => {
    const money = breakdown(card.totalCount);
    return [card.numberCard || 'N/A', money.subtotal, money.iva, money.total,
        card.observation || 'N/A', card.items?.length || 0, card.createdAt, card.status || 'Activa'];
};
// Fila de totales: texto en la 1.ª columna y SUM en las de dinero.
const totalsFor = (cols, moneyIdx, label) => cols.map((_, i) => (i === 0 ? label : moneyIdx.includes(i) ? 'sum' : null));

// Agrupa en el orden en que llegan, como el reporte original.
function groupByCruise(cards, cruiseOf) {
    const groups = new Map();
    cards.forEach((card) => {
        const cruise = cruiseOf(card);
        if (!cruise) return;
        if (!groups.has(cruise.code)) groups.set(cruise.code, { cruise, cards: [] });
        groups.get(cruise.code).cards.push(card);
    });
    return [...groups.values()];
}

// Bloque por crucero (Código, Inicio, Fin, Barman), su tabla con subtotal; al final los totales generales.
function writeGrouped(ws, st, startRow, cols, moneyIdx, groups, toRow, emptyText) {
    if (!groups.length) return writeTable(ws, st, startRow, cols, [], { emptyText });
    const lastCol = cols.length;
    let row = startRow;
    const all = [];
    groups.forEach(({ cruise, cards }) => {
        row = writeSection(ws, st, row, `Crucero: ${cruise.name || cruise.code}`, lastCol);
        [['Código', cruise.code], ['Fecha inicio', formatDay(cruise.startDate)], ['Fecha fin', formatDay(cruise.endDate)], ['Barman', cruise.barman]]
            .forEach(([label, value], i) => {
                const col = 2 * i + 2;
                const isBarman = i === 3; // dos celdas unidas para que el nombre del barman se lea completo
                ws.cell(row, col - 1).string(label).style(st.label);
                ws.cell(row, col, row, isBarman ? col + 1 : col, isBarman).string(String(value || 'N/A')).style(st.value);
            });
        ws.row(row).setHeight(32); // alto para dos líneas: nombres de barman largos se envuelven sin cortarse
        const rows = cards.map(toRow);
        all.push(...rows);
        row = writeTable(ws, st, row + 2, cols, rows, {
            emptyText, totals: totalsFor(cols, moneyIdx, `Subtotal ${cruise.code}`), freeze: false, filter: false,
        });
    });
    cols.forEach((col, i) => {
        const ref = ws.cell(row, i + 1);
        if (i === 0) ref.string('Totales generales').style(st.total());
        else if (moneyIdx.includes(i)) ref.number(sumOf(all, i)).style(st.total('money'));
        else ref.string('').style(st.total());
    });
    return row + 2;
}

/**
 * Hojas comunes de los reportes del bar: Consumer cards, Cortecy cards y Detalle de ítems.
 * consumerCards: tarjetas con `passenger` (y `passenger.cruise`); cortecyCards: con `cruise`.
 * grouped: true en el reporte por periodo (bloques por crucero), false en el de un crucero.
 */
function writeBarSheets(wb, st, { consumerCards, cortecyCards, subtitle, logo, footer, grouped = false }) {
    const consumerRows = consumerCards.map(consumerRow);
    const consumer = newSheet(wb, st, {
        name: 'Consumer cards',
        title: 'Consumer cards',
        subtitle,
        widths: [32, 16, 12, 13, 13, 12, 13, 12, 11, 12, 12, 12, 16, 14, 12, 8],
        logo,
        footer,
    });
    let next = writeKpis(consumer, st, FIRST_ROW, [
        { label: 'Tarjetas', value: consumerRows.length },
        { label: 'Subtotal', value: sumOf(consumerRows, 9), kind: 'money' },
        { label: 'IVA 15 %', value: sumOf(consumerRows, 10), kind: 'money' },
        { label: 'Total', value: sumOf(consumerRows, 11), kind: 'money' },
    ]);
    if (grouped) {
        writeGrouped(consumer, st, next, CONSUMER_COLS, CONSUMER_MONEY,
            groupByCruise(consumerCards, (card) => card.passenger?.cruise), consumerRow, 'Sin consumer cards');
    } else {
        writeTable(consumer, st, next, CONSUMER_COLS, consumerRows, {
            emptyText: 'Sin consumer cards', totals: totalsFor(CONSUMER_COLS, CONSUMER_MONEY, 'Totales'),
        });
    }

    const cortecyRows = cortecyCards.map(cortecyRow);
    const cortecy = newSheet(wb, st, {
        name: 'Cortecy cards',
        title: 'Cortecy cards (cortesías)',
        subtitle,
        widths: [30, 13, 13, 13, 36, 12, 12, 12],
        logo,
        footer,
    });
    next = writeKpis(cortecy, st, FIRST_ROW, [
        { label: 'Tarjetas', value: cortecyRows.length },
        { label: 'Total cortesías', value: sumOf(cortecyRows, 3), kind: 'money' },
    ]);
    if (grouped) {
        writeGrouped(cortecy, st, next, CORTECY_COLS, CORTECY_MONEY,
            groupByCruise(cortecyCards, (card) => card.cruise), cortecyRow, 'Sin cortecy cards');
    } else {
        writeTable(cortecy, st, next, CORTECY_COLS, cortecyRows, {
            emptyText: 'Sin cortecy cards', totals: totalsFor(CORTECY_COLS, CORTECY_MONEY, 'Totales'),
        });
    }

    const itemRows = [
        ...consumerCards.flatMap((card) => (card.items || []).map((item) => ['Consumer', card.numberCard, item])),
        ...cortecyCards.flatMap((card) => (card.items || []).map((item) => ['Cortecy', card.numberCard, item])),
    ].map(([type, numberCard, item]) => [
        type, numberCard || 'N/A', item.product?.name || 'N/A', Number(item.quantity || 0),
        Number(item.product?.price || 0), Number(item.price || 0),
    ]);
    const items = newSheet(wb, st, {
        name: 'Detalle de ítems',
        title: 'Detalle de ítems consumidos',
        subtitle,
        widths: [30, 16, 34, 11, 13, 13],
        logo,
        footer,
    });
    writeTable(items, st, FIRST_ROW, [
        { title: 'Tipo', kind: 'center', tone: (value) => (value === 'Cortecy' ? 'violet' : 'info') },
        { title: 'Tarjeta N°', kind: 'mono' }, { title: 'Producto', kind: 'strong' }, { title: 'Cantidad', kind: 'int' },
        { title: 'Precio unit.', kind: 'money' }, { title: 'Total', kind: 'money' },
    ], itemRows, { emptyText: 'Sin ítems consumidos' });
}

exports.generateConsumerCardReportExcel = async (yachtName, start, end, consumerCards, cortecyCards, filePath, { logo } = {}) => {
    const periodo = isSet(start) && isSet(end) ? `Del ${formatDay(start)} al ${formatDay(end)}` : 'Todo el periodo';
    const subtitle = `Yate ${yachtName} · ${periodo}`;
    const { wb, st } = createReport();

    // Resumen por crucero para las propinas: solo consumer cards (sin cortesías): sin IVA, IVA y total.
    const cruises = new Map();
    consumerCards.filter((card) => card.passenger?.cruise).forEach((card) => {
        const { cruise } = card.passenger;
        if (!cruises.has(cruise.code)) {
            cruises.set(cruise.code, [cruise.code, cruise.name || '', cruise.startDate, cruise.endDate, cruise.barman || 'N/A', 0, 0, 0, 0]);
        }
        const row = cruises.get(cruise.code);
        row[5] += 1;
        const money = breakdown(card.totalCount);
        [money.subtotal, money.iva, money.total].forEach((value, i) => { row[6 + i] = Number((row[6 + i] + value).toFixed(2)); });
    });
    const summaryRows = [...cruises.values()].sort((a, b) => new Date(a[2]) - new Date(b[2]));
    const summary = newSheet(wb, st, {
        name: 'Resumen',
        title: 'Reporte de consumos del bar',
        subtitle,
        widths: [30, 26, 13, 13, 26, 14, 18, 16, 18],
        logo,
    });
    const next = writeKpis(summary, st, FIRST_ROW, [
        { label: 'Cruceros', value: summaryRows.length },
        { label: 'Consumer cards', value: sumOf(summaryRows, 5) },
        { label: 'Vendido sin IVA', value: sumOf(summaryRows, 6), kind: 'money' },
        { label: 'IVA 15 %', value: sumOf(summaryRows, 7), kind: 'money' },
        { label: 'Total con IVA', value: sumOf(summaryRows, 8), kind: 'money' },
    ]);
    writeTable(summary, st, next, [
        { title: 'Crucero', kind: 'mono' }, { title: 'Nombre' }, { title: 'Inicio', kind: 'day' }, { title: 'Fin', kind: 'day' },
        { title: 'Barman' }, { title: 'Consumer cards', kind: 'int' }, { title: 'Vendido sin IVA', kind: 'money' },
        { title: 'IVA 15 %', kind: 'money' }, { title: 'Total con IVA', kind: 'money' },
    ], summaryRows, {
        emptyText: 'Sin consumos en el periodo',
        totals: ['Total', null, null, null, null, 'sum', 'sum', 'sum', 'sum'],
    });

    writeBarSheets(wb, st, {
        consumerCards, cortecyCards, subtitle, logo, footer: 'Reporte de consumos del bar', grouped: true,
    });
    return saveWorkbook(wb, filePath);
};

exports.writeBarSheets = writeBarSheets;
