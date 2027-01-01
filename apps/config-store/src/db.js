const { Sequelize } = require('sequelize');

const dbUrl = process.env.DB_URL;
if (!dbUrl) {
  console.error('DB_URL is not set');
  process.exit(1);
}

const sequelize = new Sequelize(dbUrl, { dialect: 'postgres' });

module.exports = sequelize;
