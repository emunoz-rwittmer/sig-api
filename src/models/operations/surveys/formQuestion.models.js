const db = require('../../../utils/database');
const { DataTypes } = require('sequelize');

const FormQuestion = db.define('form_question', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  formId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    field: 'form_id'
  },
  title: {
    type: DataTypes.TEXT,
    allowNull: false,
  },
  questionId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    field: 'question_id',
  },
  type: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  required: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  scaleMin: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  scaleMax: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  options: {
    type: DataTypes.JSON, // [{ text, score }]: score es el valor de la opción (null = no puntúa)
    field: 'opciones'
  }
});

module.exports = FormQuestion;