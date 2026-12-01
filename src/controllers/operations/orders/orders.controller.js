const OrderService = require('../../../services/operations/orders/orders.services');
const Utils = require('../../../utils/Utils');
const CompanyService = require('../../../services/catalogs/company.services');
const XLSX = require('xlsx');
const { sendEmailNewOrder, sendConfirmationEmail, sendDispatchEmail, sendEmailOrderNovelties } = require('../../../mails/mailer');
const Staffervice = require('../../../services/catalogs/staff.services');
const AppError = require('../../../errors/AppError');
const { buildOrderNoveltiesPDF } = require('../../../services/operations/orders/orderNoveltiesPDF');

const decodeId = (value, fieldName) => {
    let id;
    try {
        id = Utils.decode(value);
    } catch {
        throw new AppError(`${fieldName} inválido`, 400);
    }
    if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(`${fieldName} inválido`, 400);
    }
    return id;
};

const getAllOrders = async (req, res, next) => {
    try {
        const result = await OrderService.getAllOrders();
        if (result instanceof Array) {
            result.map((x) => {
                x.dataValues.id = Utils.encode(x.dataValues.id);
                x.dataValues.companyId = Utils.encode(x.dataValues.companyId);
            });
        }
        res.status(200).json(result);
    } catch (error) {
        next(error);
    }
}

const getOrderById = async (req, res, next) => {
    try {
        const orderId = decodeId(req.params.order_id, 'order_id');
        const result = await OrderService.getOrderById(orderId);
        if (!result) throw new AppError('Orden no encontrada', 404);
        result.id = Utils.encode(result.id);
        res.status(200).json(result);
    } catch (error) {
        next(error);
    }
}

const getDispatchSummary = async (req, res, next) => {
    try {
        const orderId = decodeId(req.params.order_id, 'order_id');
        const rows = await OrderService.getDispatchSummary(orderId);
        res.status(200).json(rows.map((row) => ({
            ...row,
            productId: row.productId ? Utils.encode(row.productId) : null,
        })));
    } catch (error) {
        next(error);
    }
}

const createOrder = async (req, res, next) => {
    try {
        if (!req.file) throw new AppError('Archivo Excel requerido', 400);

        const data = req.body;
        data.companyId = decodeId(data.companyId, 'companyId');
        data.userId = decodeId(data.userId, 'userId');

        const fieldMapping = {
            'sku': 'sku',
            'product': 'product',
            'quantity': 'quantity',
            'originalQuantity': 'originalQuantity',
        };

        const workbook = XLSX.readFile(req.file.path);
        const sheet_name_list = workbook.SheetNames;
        const jsonData = XLSX.utils.sheet_to_json(workbook.Sheets[sheet_name_list[0]]);
        const mappedData = jsonData.map(row => {
            const mappedRow = {};
            for (const [excelField, modelField] of Object.entries(fieldMapping)) {
                mappedRow[modelField] = row[excelField];
            }

            return mappedRow;
        });

        await OrderService.createOrder(data, mappedData);

        const company = await CompanyService.getCompanyById(data.companyId);
        const staff = await Staffervice.getStaffById(data.userId);
        const action = 'pedido';
        sendEmailNewOrder(company.name);
        sendConfirmationEmail(action, company.name, staff);
        res.status(200).json({ data: 'resource created successfully' });
    } catch (error) {
        next(error);
    }
}

const updateOrder = async (req, res, next) => {
    try {
        const orderId = decodeId(req.params.order_id, 'order_id');
        const data = req.body;
        const [affectedRows] = await OrderService.updateOrder(data, {
            where: { id: orderId },
        });
        if (affectedRows === 0) throw new AppError('Orden no encontrada', 404);
        // El aviso de faltantes no debe impedir el cierre: si falla, solo se registra.
        // El pedido ya quedó cerrado: el aviso de novedades nunca debe convertir esto en un error.
        if (data.status === 'Procesado') {
            try {
                if (await OrderService.hasNovelties(orderId)) {
                    Promise.resolve(sendEmailOrderNovelties(orderId)).catch((error) => console.error('Correo de novedades:', error));
                }
            } catch (error) {
                console.error('Correo de novedades:', error);
            }
        }
        res.status(200).json({ data: 'resource updated successfully' });
    } catch (error) {
        next(error);
    }
}

const getNoveltiesPdf = async (req, res, next) => {
    try {
        const orderId = decodeId(req.params.order_id, 'order_id');
        const { buffer, order } = await buildOrderNoveltiesPDF(orderId);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="Novedades_${String(order.name ?? order.id).replace(/[^\w-]+/g, '_')}.pdf"`);
        res.send(buffer);
    } catch (error) {
        next(error);
    }
}

const markItemUndelivered = async (req, res, next) => {
    try {
        const orderId = decodeId(req.params.order_id, 'order_id');
        const itemId = Number(req.params.item_id);
        if (!Number.isInteger(itemId) || itemId <= 0) throw new AppError('item_id inválido', 400);
        await OrderService.markItemUndelivered(orderId, itemId);
        res.status(200).json({ data: 'resource updated successfully' });
    } catch (error) {
        next(error);
    }
}

const deleteItem = async (req, res, next) => {
    try {
        const itemId = decodeId(req.params.item_id, 'item_id');
        const result = await OrderService.deleteItem(itemId);
        if (!result) throw new AppError('Item no encontrado', 404);
        res.status(200).json({ data: result });
    } catch (error) {
        next(error);
    }
}

const OrderController = {
    getAllOrders,
    getOrderById,
    getDispatchSummary,
    createOrder,
    updateOrder,
    markItemUndelivered,
    getNoveltiesPdf,
    deleteItem
}
module.exports = OrderController