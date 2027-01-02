const { DataTypes } = require('sequelize');
const db = require('./db');

const KeyValue = db.define(
  'KeyValue',
  {
    key: { type: DataTypes.STRING, allowNull: false, unique: true }, // up to 255 characters
    value: { type: DataTypes.TEXT, allowNull: false },
  },
  { tableName: 'key_values' }
);

module.exports = { KeyValue };
