const db = require('../../utils/database');
const { DataTypes } = require('sequelize');

// Versiones anteriores de un documento del staff. `staff_documentation` guarda solo
// la versión vigente y se sobrescribe al renovar; aquí queda la que se reemplazó,
// para saber qué estaba vigente en una fecha pasada (p. ej. al cierre de un semestre del bono).
const StaffDocumentationHistory = db.define('staff_documentation_history', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    staffDocumentationId: { type: DataTypes.INTEGER, allowNull: false, field: 'staff_documentation_id' },
    staffId: { type: DataTypes.INTEGER, allowNull: false, field: 'staff_id' },
    documentId: { type: DataTypes.INTEGER, allowNull: false, field: 'document_id' },
    status: { type: DataTypes.STRING, allowNull: true },
    file: { type: DataTypes.TEXT, allowNull: true },
    fileName: { type: DataTypes.TEXT, allowNull: true, field: 'file_name' },
    expiryDate: { type: DataTypes.DATE, allowNull: true, field: 'expiry_date' },
    uploadedAt: { type: DataTypes.DATE, allowNull: true, field: 'uploaded_at' },
    // Cuándo la reemplazó la versión siguiente.
    replacedAt: { type: DataTypes.DATE, allowNull: false, field: 'replaced_at' },
}, { tableName: 'staff_documentation_history' });

module.exports = StaffDocumentationHistory;
