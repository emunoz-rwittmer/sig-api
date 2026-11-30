const db = require('../../../utils/database');
const { DataTypes } = require('sequelize');

const FormAnswers = db.define('form_answers', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  respuestaId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    field: "respuesta_form_id",
  },
  questionId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    field: 'pregunta_id'
  },
  answer: {
    type: DataTypes.TEXT,
    allowNull: false,
    field: 'respuesta'
  },
  // Valor de la respuesta, fijado al responder según la opción elegida (null = no puntúa).
  score: {
    type: DataTypes.FLOAT,
    allowNull: true,
  },
  description: {
    type: DataTypes.JSON
  }
});

module.exports = FormAnswers;