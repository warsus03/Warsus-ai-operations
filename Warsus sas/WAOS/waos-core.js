const fs = require('fs');
const path = require('path');

function loadCorporateConfig() {
  const configPath = path.join(__dirname, '..', 'COMPANY', 'company-config.json');
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

function getSystemSummary() {
  const config = loadCorporateConfig();
  return {
    company: config.companyName,
    vision: config.vision,
    units: config.businessUnits.length
  };
}

module.exports = { loadCorporateConfig, getSystemSummary };
