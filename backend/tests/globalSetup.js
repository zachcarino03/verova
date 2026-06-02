const path = require('path');

module.exports = async function () {
  require('dotenv').config({ path: path.join(__dirname, '../.env') });
  process.env.NODE_ENV = 'test';
  if (process.env.TEST_DATABASE_URL) {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  }
};
