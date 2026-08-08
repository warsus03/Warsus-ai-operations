'use strict';

/**
 * WAOS core — punto de entrada programático del sistema operativo corporativo.
 *
 * Las dos funciones originales (loadCorporateConfig, getSystemSummary) se
 * conservan con la misma firma y el mismo comportamiento para no romper nada
 * que ya dependiera de ellas. El resto son capacidades nuevas.
 */

const fs = require('fs');
const path = require('path');

const paths = require('./lib/paths');
const registry = require('./lib/registry');
const telemetry = require('./lib/telemetry');
const state = require('./lib/state');
const snapshot = require('./lib/snapshot');
const connectors = require('./lib/connectors');
const social = require('./lib/social');
const memory = require('./lib/memory');

function loadCorporateConfig() {
  const configPath = path.join(__dirname, '..', 'COMPANY', 'company-config.json');
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

function getSystemSummary() {
  const config = loadCorporateConfig();
  return {
    company: config.companyName,
    vision: config.vision,
    units: config.businessUnits.length,
  };
}

/**
 * Resuelve si un agente puede ejercer una capacidad. Es la puerta que deben
 * atravesar las integraciones: devuelve siempre un motivo, y nunca concede
 * algo que la política de la unidad no contemple.
 */
function authorize(agentId, capability, options = {}) {
  const { agents } = registry.loadRegistry(options);
  const agent = agents.find((a) => a.id === agentId);
  if (!agent) return { allowed: false, reason: `Agente "${agentId}" no existe en el registro.` };

  if (agent.capabilities.includes(capability)) {
    return { allowed: true, agent: agent.id, reason: `Permitido por la política de la unidad "${agent.unit}".` };
  }
  if (agent.capabilitiesRequiringApproval.includes(capability)) {
    return {
      allowed: false,
      requiresApproval: true,
      approvalAuthorities: registry.loadConfigs().permissions.policy.approvalAuthorities,
      agent: agent.id,
      reason: `"${capability}" exige aprobación previa en la unidad "${agent.unit}".`,
    };
  }
  return {
    allowed: false,
    agent: agent.id,
    reason: agent.capabilitiesDenied.includes(capability)
      ? `"${capability}" está denegada para la unidad "${agent.unit}".`
      : `El rol "${agent.role}" no tiene la capacidad "${capability}".`,
  };
}

module.exports = {
  // API original — no modificar la firma.
  loadCorporateConfig,
  getSystemSummary,

  // API WAOS.
  paths,
  registry,
  telemetry,
  state,
  snapshot,
  connectors,
  social,
  memory,
  authorize,
};
