const db = require('../../utils/database');
const { DataTypes } = require('sequelize');

const Documentation = db.define('documentation', {

    id: {
        primaryKey: true,
        type: DataTypes.INTEGER,
        autoIncrement: true,
        allowNull: false,
    },
    name: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    description: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    required: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
    },
    type: {
        type: DataTypes.STRING,
        allowNull: true,
        validate: {
            isIn: [['omi_course', 'certification', 'health', 'personal']],
        },
    },
    positions: {
        type: DataTypes.JSON,
        allowNull: true,
    },
    // Deshabilitado = conserva el historial del staff pero ningún proceso lo toma en cuenta.
    active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
    }

});

module.exports = Documentation;