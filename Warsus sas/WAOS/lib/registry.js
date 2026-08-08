'use strict';

/**
 * Registro de agentes.
 *
 * Carga TODOS los agentes que ya existen en el repositorio y los normaliza al
 * modelo de WAOS/schema/agent.json. No reescribe ni mueve los archivos de
 * origen: los campos que faltan (id, unidad, capacidades, autoridad,
 * colaboradores, estado) se derivan en memoria a partir de la configuración
 * declarativa de WAOS/config/.
 */

const fs = require('fs');
const path = require('path');
const paths = require('./paths');
const state = require('./state');
const telemetry = require('./telemetry');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function listJsonFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => path.join(dir, entry.name))
    .sort();
}

function loadConfigs() {
  return {
    company: readJson(paths.COMPANY_CONFIG),
    capabilities: readJson(paths.CAPABILITIES_CONFIG),
    permissions: readJson(paths.PERMISSIONS_CONFIG),
  };
}

function resolveAuthority(name, capabilitiesConfig) {
  const table = capabilitiesConfig.authority;
  for (const level of ['executive', 'director', 'lead', 'senior']) {
    if (Array.isArray(table[level]) && table[level].includes(name)) return level;
  }
  return 'specialist';
}

/**
 * Capacidades del rol = default del departamento + grants - revokes.
 * Después se cruzan con la política de la unidad, que puede permitirlas,
 * exigir aprobación o denegarlas. Ese cruce es lo que impide conceder
 * permisos globales indiscriminados.
 */
function resolveCapabilities(agentName, department, unit, configs) {
  const { capabilities: capConfig, permissions } = configs;

  const base = new Set(capConfig.byDepartment[department] || []);
  const override = capConfig.byAgent[agentName];
  if (override) {
    for (const cap of override.grant || []) base.add(cap);
    for (const cap of override.revoke || []) base.delete(cap);
  }

  const unitPolicy = permissions.units[unit];
  if (!unitPolicy) {
    return {
      capabilities: [],
      capabilitiesRequiringApproval: [],
      capabilitiesDenied: [...base].sort(),
      policyWarning: `No hay política definida para la unidad "${unit}". Se aplica defaultDecision=deny.`,
    };
  }

  const allowed = [];
  const requiresApproval = [];
  const denied = [];

  for (const cap of [...base].sort()) {
    if (unitPolicy.denied?.includes(cap)) denied.push(cap);
    else if (unitPolicy.requiresApproval?.includes(cap)) requiresApproval.push(cap);
    else if (unitPolicy.allowed?.includes(cap)) allowed.push(cap);
    else denied.push(cap); // defaultDecision: deny
  }

  return {
    capabilities: allowed,
    capabilitiesRequiringApproval: requiresApproval,
    capabilitiesDenied: denied,
    policyWarning: null,
  };
}

function buildId(scope, unit, name) {
  return `${scope}.${unit}.${name}`;
}

function normalizeAgent(raw, file, scope, unit, configs) {
  const name = raw.name;
  const department = raw.department || 'Sin departamento';
  const caps = resolveCapabilities(name, department, unit, configs);

  return {
    id: buildId(scope, unit, name),
    name,
    displayName: raw.role || name,
    role: raw.role || 'Sin rol',
    department,
    unit,
    scope,
    description: raw.description || '',
    authority: resolveAuthority(name, configs.capabilities),
    capabilities: caps.capabilities,
    capabilitiesRequiringApproval: caps.capabilitiesRequiringApproval,
    capabilitiesDenied: caps.capabilitiesDenied,
    policyWarning: caps.policyWarning,
    declaredStatus: raw.status || null,
    sourceFile: path.relative(paths.REPO_ROOT, file),
    collaborators: [],
  };
}

/** Carga los agentes sin estado (útil para tests y para `doctor`). */
function loadAgents() {
  const configs = loadConfigs();
  const agents = [];
  const issues = [];

  // Corporativos: AGENTES CORPORATIVOS/<NN-DEPARTAMENTO>/*.json
  const corporateRoot = paths.CORPORATE_AGENTS_DIR;
  if (fs.existsSync(corporateRoot)) {
    const departments = fs
      .readdirSync(corporateRoot, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();

    for (const dept of departments) {
      for (const file of listJsonFiles(path.join(corporateRoot, dept))) {
        try {
          const raw = readJson(file);
          if (!raw.name) {
            issues.push({ file: path.relative(paths.REPO_ROOT, file), issue: 'sin campo "name"' });
            continue;
          }
          agents.push(normalizeAgent(raw, file, 'corporate', 'corporate', configs));
        } catch (err) {
          issues.push({ file: path.relative(paths.REPO_ROOT, file), issue: `JSON ilegible: ${err.message}` });
        }
      }
    }
  }

  // Unidades: BUSINESSES/<unit>/agents/*.json
  const declaredUnits = configs.company.businessUnits || [];
  if (fs.existsSync(paths.BUSINESSES_DIR)) {
    const found = fs
      .readdirSync(paths.BUSINESSES_DIR, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();

    for (const dir of found) {
      if (!declaredUnits.includes(dir)) {
        issues.push({
          file: `Warsus sas/BUSINESSES/${dir}`,
          issue: `carpeta de unidad no declarada en company-config.json (posible duplicado o unidad huérfana)`,
        });
      }
      for (const file of listJsonFiles(path.join(paths.BUSINESSES_DIR, dir, 'agents'))) {
        try {
          const raw = readJson(file);
          if (!raw.name) {
            issues.push({ file: path.relative(paths.REPO_ROOT, file), issue: 'sin campo "name"' });
            continue;
          }
          if (raw.business && raw.business !== dir) {
            issues.push({
              file: path.relative(paths.REPO_ROOT, file),
              issue: `el campo business="${raw.business}" no coincide con la carpeta "${dir}"`,
            });
          }
          agents.push(normalizeAgent(raw, file, 'unit', dir, configs));
        } catch (err) {
          issues.push({ file: path.relative(paths.REPO_ROOT, file), issue: `JSON ilegible: ${err.message}` });
        }
      }
    }
  }

  // Colaboradores: mismo departamento y misma unidad.
  const byDeptUnit = new Map();
  for (const agent of agents) {
    const key = `${agent.unit}::${agent.department}`;
    if (!byDeptUnit.has(key)) byDeptUnit.set(key, []);
    byDeptUnit.get(key).push(agent);
  }
  for (const group of byDeptUnit.values()) {
    for (const agent of group) {
      agent.collaborators = group.filter((other) => other.id !== agent.id).map((other) => other.id);
    }
  }

  // IDs duplicados: señal de que dos archivos definen el mismo agente.
  const seen = new Map();
  for (const agent of agents) {
    if (seen.has(agent.id)) {
      issues.push({
        file: agent.sourceFile,
        issue: `ID duplicado "${agent.id}", ya definido en ${seen.get(agent.id)}`,
      });
    } else {
      seen.set(agent.id, agent.sourceFile);
    }
  }

  return { agents, issues, configs };
}

/** Carga los agentes y les aplica el estado derivado de la telemetría. */
function loadRegistry(options = {}) {
  const { agents, issues, configs } = loadAgents();
  const events = telemetry.eventsByAgent(options);
  const now = options.now || Date.now();

  const enriched = agents.map((agent) => ({
    ...agent,
    ...state.deriveState(events.get(agent.id) || [], now),
  }));

  return { agents: enriched, issues, configs, telemetry: telemetry.stats(options) };
}

module.exports = { loadAgents, loadRegistry, loadConfigs, resolveCapabilities, resolveAuthority, buildId };
