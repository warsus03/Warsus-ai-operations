const fs = require('fs');
const path = require('path');

function createAgent(name, role, business) {
  const templatePath = path.join(__dirname, 'agent-template.json');
  const template = JSON.parse(fs.readFileSync(templatePath, 'utf8'));

  const newAgent = {
    ...template,
    name,
    role,
    business,
    description: `Agente especializado en ${role}`
  };

  const targetDir = path.join(__dirname, '..', 'BUSINESSES', business, 'agents');
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const targetPath = path.join(targetDir, `${name}.json`);
  fs.writeFileSync(targetPath, JSON.stringify(newAgent, null, 2));
  return targetPath;
}

module.exports = { createAgent };
