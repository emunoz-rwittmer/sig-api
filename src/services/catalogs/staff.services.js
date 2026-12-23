const Staff = require('../../models/catalogs/staff.models');
const Yachts = require('../../models/catalogs/yacht.models');
const Positions = require('../../models/catalogs/positions.models');
const Departaments = require('../../models/catalogs/departament.models')
const Roles = require('../../models/catalogs/roles.models');
const Company = require('../../models/catalogs/company.models');
const StaffCompany = require('../../models/catalogs/staffCompany.models');
const db = require('../../utils/database');
const { Op } = require("sequelize");
const Regulation = require('../../models/rrhh/regulation.models');
const StaffReadRegulation = require('../../models/rrhh/readRegulation.models');
const StaffDocumentation = require('../../models/catalogs/staffDocumentation.models');
const StaffDocumentationHistory = require('../../models/catalogs/staffDocumentationHistory.models');
const Documentation = require('../../models/catalogs/documentation.models');
const Yacht = require('../../models/catalogs/yacht.models');
const ShipmentDates = require('../../models/operations/surveys/shipmentDates.models');
const Utils = require('../../utils/Utils');
const AppError = require('../../errors/AppError');

const CI_DUPLICATE_MESSAGE = 'Ya existe un colaborador registrado con esta cédula';

// Pre-chequeo para dar un 409 claro; el índice único de BD cubre la carrera entre dos requests.
const assertCiAvailable = async (ciStaff, transaction, excludeId) => {
    if (!ciStaff) return;
    const where = { ciStaff };
    if (excludeId) where.id = { [Op.ne]: excludeId };
    if (await Staff.findOne({ where, attributes: ['id'], transaction })) {
        throw new AppError(CI_DUPLICATE_MESSAGE, 409);
    }
};

const mapUniqueError = (error) => {
    if (error.name === 'SequelizeUniqueConstraintError' && error.fields && 'ci_staff' in error.fields) {
        return new AppError(CI_DUPLICATE_MESSAGE, 409);
    }
    return error;
};

const DOCUMENT_EXPIRY_WINDOW_DAYS = 30;

// Ventana "por vencer" por días calendario, igual que computeExpiryStage del
// cron: hoy (aunque la hora de expiryDate ya pasó) hasta hoy + 30 días inclusive.
const getExpiringWindow = () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const endExclusive = new Date(start);
    endExclusive.setDate(start.getDate() + DOCUMENT_EXPIRY_WINDOW_DAYS + 1);
    return { [Op.gte]: start, [Op.lt]: endExclusive };
};

class Staffervice {
    static async getAll() {
        try {
            const result = await Staff.findAll({
                attributes: { exclude: ['role_id', 'position_id', 'departament_id'] },
                order: [
                    ['lastName', 'ASC']
                ],
                include: [
                    {
                        model: StaffCompany,
                        as: 'companies',
                        attributes: ['companyId'],
                        include: [{
                            model: Company,
                            as: 'company',
                            include: [{
                                model: Yachts,
                                as: 'yacht'
                            }]
                        }]
                    },
                    {
                        model: Departaments,
                        as: 'staff_departament',
                        attributes: ['id', 'name'],
                    }, {
                        model: Positions,
                        as: 'staff_position',
                        attributes: ['id', 'name'],
                    }],
            });
            return result;
        } catch (error) {
            throw error;
        }
    }

    // Mismo criterio "on board" que usa el cron generateWeeklyEvaluationCrew
    // (cronJobs.controller.js): now cae dentro de [shipmentDate, dischargeDate].
    static async getEmbarkedTodayCount() {
        const now = new Date();

        return ShipmentDates.count({
            distinct: true,
            col: 'id',
            where: {
                shipmentDate: { [Op.lte]: now },
                [Op.or]: [
                    { dischargeDate: null },
                    { dischargeDate: { [Op.gte]: now } }
                ]
            },
            include: [{
                model: StaffCompany,
                as: 'empresa',
                required: true,
                attributes: [],
                include: [{
                    model: Staff,
                    as: 'staff',
                    required: true,
                    where: { active: true },
                    attributes: []
                }]
            }]
        });
    }

    // Total histórico de embarques (registros de shipmentDate/dischargeDate)
    // de un colaborador, sumando todas sus asignaciones de empresa/yate.
    static async getEmbarquesCountByStaffId(staffId) {
        return ShipmentDates.count({
            distinct: true,
            col: 'id',
            include: [{
                model: StaffCompany,
                as: 'empresa',
                required: true,
                attributes: [],
                where: { staffId },
            }],
        });
    }

    // Mismo criterio que el cron checkExpiringStaffDocuments
    // (cronJobs.controller.js/computeExpiryStage): documentos vigentes que
    // vencen dentro de los próximos DOCUMENT_EXPIRY_WINDOW_DAYS días.
    static async getDocumentsExpiringSoonCount() {
        return StaffDocumentation.count({
            distinct: true,
            col: 'id',
            where: {
                expiryDate: getExpiringWindow()
            },
            include: [{
                model: Staff,
                as: 'staff',
                required: true,
                where: { active: true },
                attributes: []
            }, {
                model: Documentation,
                as: 'document',
                required: true,
                where: { active: true },
                attributes: []
            }]
        });
    }

    // Mismo criterio "on board" que getEmbarkedTodayCount, pero trayendo el
    // detalle (staff/empresa/yate) en vez de solo el conteo, para el reporte
    // Excel de "Embarcados hoy".
    static async getEmbarkedTodayReport() {
        const now = new Date();

        return ShipmentDates.findAll({
            where: {
                shipmentDate: { [Op.lte]: now },
                [Op.or]: [
                    { dischargeDate: null },
                    { dischargeDate: { [Op.gte]: now } }
                ]
            },
            attributes: ['id', 'shipmentDate', 'dischargeDate'],
            include: [{
                model: StaffCompany,
                as: 'empresa',
                required: true,
                attributes: ['id'],
                include: [
                    {
                        model: Staff,
                        as: 'staff',
                        required: true,
                        where: { active: true },
                        attributes: ['firstName', 'lastName', 'email']
                    },
                    {
                        model: Company,
                        as: 'company',
                        attributes: ['name'],
                        include: [{
                            model: Yacht,
                            as: 'yacht',
                            attributes: ['name']
                        }]
                    }
                ]
            }]
        });
    }

    // Mismo criterio que getDocumentsExpiringSoonCount / el cron
    // checkExpiringStaffDocuments, pero trayendo el detalle (staff/documento/
    // empresas) en vez de solo el conteo, para el reporte Excel de
    // "Documentos por vencer".
    static async getExpiringDocumentsReport() {
        return StaffDocumentation.findAll({
            where: {
                expiryDate: getExpiringWindow()
            },
            attributes: ['id', 'expiryDate'],
            include: [
                {
                    model: Staff,
                    as: 'staff',
                    required: true,
                    where: { active: true },
                    attributes: ['firstName', 'lastName', 'email'],
                    include: [{
                        model: StaffCompany,
                        as: 'companies',
                        attributes: ['id'],
                        include: [{
                            model: Company,
                            as: 'company',
                            attributes: ['name']
                        }]
                    }]
                },
                {
                    model: Documentation,
                    as: 'document',
                    required: true,
                    where: { active: true },
                    attributes: ['name']
                }
            ],
            order: [['expiryDate', 'ASC']]
        });
    }

    static async getStaffByEmail(email) {
        try {
            const result = await Staff.findOne({
                where: { email },
                attributes: { exclude: ['role_id', 'position_id', 'departament_id'] },
            });
            return result;
        } catch (error) {
            throw error;
        }
    }

    static async getPositionsByFullNames(namePairs) {
        try {
            if (!namePairs || namePairs.length === 0) return new Map();

            const staff = await Staff.findAll({
                where: {
                    active: true,
                    [Op.or]: namePairs.map(({ firstName, lastName }) => ({ firstName, lastName })),
                },
                attributes: ['id', 'firstName', 'lastName'],
                include: [{
                    model: Positions,
                    as: 'staff_position',
                    attributes: ['id', 'name'],
                }],
            });

            return new Map(
                staff.map(s => [`${s.firstName} ${s.lastName}`, s.staff_position?.name || null])
            );
        } catch (error) {
            throw error;
        }
    }

    static async getDepartmentsByFullNames(namePairs) {
        try {
            if (!namePairs || namePairs.length === 0) return new Map();

            const staff = await Staff.findAll({
                where: {
                    active: true,
                    [Op.or]: namePairs.map(({ firstName, lastName }) => ({ firstName, lastName })),
                },
                attributes: ['id', 'firstName', 'lastName'],
                include: [{
                    model: Departaments,
                    as: 'staff_departament',
                    attributes: ['id', 'name'],
                }],
            });

            return new Map(
                staff.map(s => [`${s.firstName} ${s.lastName}`, s.staff_departament?.name || null])
            );
        } catch (error) {
            throw error;
        }
    }

    static async getStaffCompanies(staffId) {
        try {
            const result = await StaffCompany.findAll({
                where: { staffId },
                attributes: ['id'],
                include: [
                    {
                        model: Company,
                        as: 'company',
                        attributes: ['name'],
                        include: [
                            {
                                model: Yacht,
                                as: 'yacht',
                                attributes: ['id', 'name', 'code']

                            }
                        ]
                    }
                ]
            });
            return result;
        } catch (error) {
            throw error;
        }
    }


    static async getStaffById(id) {
        try {
            const result = await Staff.findOne({
                where: { id },
                include: [
                    {
                        model: StaffCompany,
                        as: 'companies',
                        attributes: ['companyId'],
                        include: [
                            {
                                model: Company,
                                as: 'company',
                                attributes: ['name', 'logo'],
                                include: [
                                    {
                                        model: Yacht,
                                        as: 'yacht',
                                        attributes: ['name']

                                    }
                                ]
                            }
                        ]
                    },
                    {
                        model: StaffDocumentation,
                        as: 'documentation',
                        required: false,
                        attributes: ['id', 'status', 'file', 'expiryDate', 'fileName', 'fileSize', 'uploadedAt'],
                        include: [
                            {
                                model: Documentation,
                                as: 'document',
                                required: true,
                                where: { active: true },
                                attributes: ['name', 'description', 'required'],
                            }
                        ]
                    },
                    {
                        model: Departaments,
                        as: 'staff_departament',
                        attributes: ['id', 'name'],
                    }, {
                        model: Roles,
                        as: 'rol',
                        attributes: ['id', 'name'],
                    }, {
                        model: Positions,
                        as: 'staff_position',
                        attributes: ['id', 'name'],
                    }],
            });

            return result;
        } catch (error) {
            throw error;
        }
    }

    static async createStaff(staffData) {
        const transaction = await db.transaction();

        try {
            const { companyId = [], ...staff } = staffData;
            if (typeof staff.ciStaff === 'string') staff.ciStaff = staff.ciStaff.trim();
            await assertCiAvailable(staff.ciStaff, transaction);

            const newStaff = await Staff.create(staff, { transaction });

            // Incluye los deshabilitados: su pendiente queda oculto y aparece al volver a habilitarlos.
            const documents = await Documentation.findAll({
                attributes: ['id', 'positions'],
                transaction
            });

            const applicableDocuments = documents.filter(document => {
                let positions = document.positions;

                if (typeof positions === 'string') {
                    try {
                        positions = JSON.parse(positions);
                    } catch (error) {
                        return false;
                    }
                }

                if (!Array.isArray(positions)) positions = [positions];

                return positions.some(position => {
                    if (String(position) === String(staff.positionId)) return true;

                    try {
                        return Utils.decode(position) === staff.positionId;
                    } catch (error) {
                        return false;
                    }
                });
            });

            if (applicableDocuments.length) {
                const staffDocumentations = applicableDocuments.map(document => ({
                    staffId: newStaff.id,
                    documentId: document.id,
                    status: 'pending',
                }));

                await StaffDocumentation.bulkCreate(staffDocumentations, { transaction });
            }

            if (companyId.length) {

                const relations = companyId.map(company => ({
                    staffId: newStaff.id,
                    companyId: company
                }));

                await StaffCompany.bulkCreate(relations, { transaction });

                const regulations = await Regulation.findAll({
                    where: { companyId },
                    transaction
                });

                if (regulations.length) {
                    const readRegulations = regulations.map(reg => ({
                        staffId: newStaff.id,
                        regulationId: reg.id,
                        read: false,
                    }));

                    await StaffReadRegulation.bulkCreate(readRegulations, { transaction });
                }
            }

            await transaction.commit();
            return newStaff;

        } catch (error) {
            await transaction.rollback();
            throw mapUniqueError(error);
        }
    }

    static async updateStaff(staffData, id) {
        const transaction = await db.transaction();

        try {
            const { companyId, ...staff } = staffData;
            if (typeof staff.ciStaff === 'string') staff.ciStaff = staff.ciStaff.trim();
            await assertCiAvailable(staff.ciStaff, transaction, id);

            await Staff.update(staff, {
                where: { id },
                transaction
            });

            const currentRelations = await StaffCompany.findAll({
                where: { staffId: id },
                transaction
            });

            const currentCompanyIds = currentRelations.map(rel => rel.companyId);
            const newCompanyIds = companyId || [];

            const companiesToRemove = currentCompanyIds.filter(
                company => !newCompanyIds.includes(company)
            );

            const companiesToAdd = newCompanyIds.filter(
                company => !currentCompanyIds.includes(company)
            );

            if (companiesToRemove.length > 0) {
                await StaffCompany.destroy({
                    where: {
                        staffId: id,
                        companyId: companiesToRemove
                    },
                    transaction
                });
            }

            if (companiesToAdd.length > 0) {
                const newRelations = companiesToAdd.map(company => ({
                    staffId: id,
                    companyId: company
                }));
                await StaffCompany.bulkCreate(newRelations, { transaction });
            }

            await transaction.commit();
            return true;
        } catch (error) {
            await transaction.rollback();
            throw mapUniqueError(error);
        }
    }


    static async delete(staffId) {
        try {
            await Staff.destroy({ where: { id: staffId } });
            return 'resource deleted successfully'

        } catch (error) {
            throw error;
        }
    }


    static async getEvaluators(search) {
        try {
            const result = await Staff.findAll({
                where: {
                    positionId: { [Op.ne]: search },
                    active: true
                },
                attributes: ['id', 'first_name', 'last_name', 'email', 'cell_phone', 'active'],
                order: [
                    ['last_name', 'ASC']
                ],
                include: [{
                    model: Positions,
                    as: 'staff_position',
                    attributes: ['id', 'name'],
                }]
            });
            return result;
        } catch (error) {
            throw error;
        }
    }

    static async getEvaluatorsByFilters(search, companyId, departamentId, positionId) {

        try {

            const where = { active: true };

            if (departamentId) {
                where.departamentId = departamentId;
            }

            if (positionId) {
                where.positionId = positionId;
            } else {
                where.positionId = { [Op.ne]: search };
            }

            const yachtInclude = {
                model: StaffCompany,
                as: 'companies',
                attributes: ['id'],
                ...(companyId && { where: { companyId } })
            };

            const result = await Staff.findAll({
                where,
                attributes: ['id', 'first_name', 'last_name', 'email', 'cell_phone', 'active'],
                order: [['last_name', 'ASC']],
                include: [
                    {
                        model: Positions,
                        as: 'staff_position',
                        attributes: ['id', 'name'],
                    },
                    yachtInclude
                ]
            });

            return result;
        } catch (error) {
            throw error;
        }
    }


    static async getEvaluatorsById(arrayIds) {
        try {
            const result = await Staff.findAll({
                where: {
                    id: {
                        [Op.in]: arrayIds
                    }
                },
                attributes: ['id', 'first_name', 'last_name', 'email', 'cell_phone', 'active']
            });
            return result;
        } catch (error) {
            throw error;
        }
    }


    static async getEvaluateds(search) {
        try {
            const result = await Staff.findAll({
                where: {
                    positionId: {
                        [Op.in]: search
                    },
                    active: true
                },
                attributes: ['id', 'first_name', 'last_name', 'email', 'cell_phone', 'active'],
                order: [
                    ['last_name', 'ASC']
                ],
                include: [{
                    model: Positions,
                    as: 'staff_position',
                    attributes: ['id', 'name'],
                }]
            });
            return result;
        } catch (error) {
            throw error;
        }
    }

    static async getEvaluatedsByFilters(positionId, companyId) {
        try {

            const where = { active: true };

            if (positionId) {
                where.positionId = {
                    [Op.in]: positionId
                };
            }

            const yachtInclude = {
                model: StaffCompany,
                as: 'companies',
                attributes: ['id'],
                ...(companyId && { where: { companyId } })
            };

            const result = await Staff.findAll({
                where,
                attributes: ['id', 'first_name', 'last_name', 'email', 'cell_phone', 'active'],
                order: [
                    ['last_name', 'ASC']
                ],
                include: [{
                    model: Positions,
                    as: 'staff_position',
                    attributes: ['id', 'name'],
                },
                    yachtInclude
                ]
            });
            return result;
        } catch (error) {
            throw error;
        }
    }

    static async getEvaluatedsById(arrayIds) {
        try {
            const result = await Staff.findAll({
                where: {
                    id: {
                        [Op.in]: arrayIds
                    }
                },
                attributes: ['id', 'first_name', 'last_name', 'email', 'cell_phone', 'active']
            });
            return result;
        } catch (error) {
            throw error;
        }
    }



    static async uploadImage(data, id) {
        try {
            await Staff.update(data, {
                where: { id }
            });

            return true;
        } catch (error) {
            throw error;
        }
    }

    static async uploadStaffDocumentation(document) {
        const transaction = await db.transaction();
        try {
            // Antes de sobrescribir se guarda la versión anterior (si tenía archivo) en el historial.
            const previous = await StaffDocumentation.findByPk(document.id, { transaction });
            if (previous?.file) {
                await StaffDocumentationHistory.create({
                    staffDocumentationId: previous.id,
                    staffId: previous.staffId,
                    documentId: previous.documentId,
                    status: previous.status,
                    file: previous.file,
                    fileName: previous.fileName,
                    expiryDate: previous.expiryDate,
                    uploadedAt: previous.uploadedAt,
                    replacedAt: new Date(),
                }, { transaction });
            }

            await StaffDocumentation.update(
                {
                    file: document.file,
                    fileName: document.fileName,
                    fileSize: document.fileSize,
                    status: document.status,
                    expiryDate: document.expiryDate,
                    uploadedAt: new Date(),
                    notifiedStage: null,
                    notifiedAt: null
                },
                {
                    where: { id: document.id },
                    transaction
                }
            );

            await transaction.commit();
            return true;

        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    }
}

module.exports = Staffervice;