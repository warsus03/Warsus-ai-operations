'use strict';

/**
 * Construye la fotografía del sistema que consume el dashboard.
 *
 * El snapshot separa siempre lo REAL de lo DEMO. Los contadores de "agentes
 * trabajando" cuentan únicamente eventos REAL; los agentes sin telemetría se
 * agrupan como OFFLINE y el dashboard lo dice con esas palabras.
 */

const fs = require('fs');
const path = require('path');
const paths = require('./paths');
const registry = require('./registry');
const telemetry = require('./telemetry');
const connectors = require('./connectors');
const social = require('./social');
const memory = require('./memory');
const assign = require('./assign');
const { STATES } = require('./state');

function countStates(agents) {
  const counts = Object.fromEntries(STATES.map((s) => [s, 0]));
  for (const agent of agents) counts[agent.state] += 1;
  return counts;
}

function build(options = {}) {
  const { agents, issues, configs, telemetry: telemetryStats } = registry.loadRegistry(options);
  const company = configs.company;
  const env = options.env || process.env;

  const units = company.businessUnits.map((unitId) => {
    const unitAgents = agents.filter((a) => a.unit === unitId);
    const meta = company.units?.[unitId] || {};
    const policy = configs.permissions.units[unitId] || null;
    const connector = connectors.getConnectorForUnit(unitId, env);

    const departments = [...new Set(unitAgents.map((a) => a.department))].sort().map((dept) => ({
      name: dept,
      agents: unitAgents.filter((a) => a.department === dept).map((a) => a.id),
    }));

    return {
      id: unitId,
      displayName: meta.displayName || unitId,
      priority: meta.priority ?? null,
      agentCount: unitAgents.length,
      states: countStates(unitAgents),
      departments,
      policy: policy && {
        allowed: policy.allowed,
        requiresApproval: policy.requiresApproval,
        denied: policy.denied,
        rationale: policy.rationale,
      },
      // Qué se le puede pedir a esta unidad: alimenta el formulario de tareas.
      requestableCapabilities: assign.availableCapabilities(unitId, options),
      connector: connector && {
        id: connector.id,
        status: connector.status,
        reachable: connector.reachable,
        message: connector.message,
        git: connector.git,
      },
    };
  });

  const corporateAgents = agents.filter((a) => a.scope === 'corporate');
  const corporateDepartments = [...new Set(corporateAgents.map((a) => a.department))].sort().map((dept) => ({
    name: dept,
    agents: corporateAgents.filter((a) => a.department === dept).map((a) => a.id),
  }));

  const realAgents = agents.filter((a) => a.dataMode === 'REAL' && a.eventCount > 0);
  const demoAgents = agents.filter((a) => a.dataMode === 'DEMO');

  return {
    generatedAt: new Date().toISOString(),
    // El dashboard estático no puede crear tareas: sin servidor no hay dónde
    // escribirlas. Este indicador decide si se muestra el formulario o la nota
    // de cómo arrancar el servidor.
    serverMode: options.serverMode === true,
    dataIntegrity: {
      _doc: 'Separación explícita REAL / DEMO. Ningún indicador mezcla ambos.',
      totalAgentsDefined: agents.length,
      agentsWithRealActivity: realAgents.length,
      agentsWithDemoActivity: demoAgents.length,
      agentsWithoutTelemetry: agents.filter((a) => a.eventCount === 0).length,
      telemetryEvents: telemetryStats.total,
      telemetryReal: telemetryStats.real,
      telemetryDemo: telemetryStats.demo,
      corruptLogLines: telemetryStats.corruptLines.length,
      warning:
        telemetryStats.total === 0
          ? 'No hay ningún evento de telemetría registrado. Todos los agentes figuran OFFLINE porque no han ejecutado nada, no por un fallo.'
          : null,
    },
    organization: {
      company: company.companyName,
      ceo: company.ceo,
      operatingSystem: company.operatingSystem || 'WAOS',
      vision: company.vision,
      mission: company.mission,
      corporate: {
        agentCount: corporateAgents.length,
        states: countStates(corporateAgents),
        departments: corporateDepartments,
        policy: configs.permissions.units.corporate,
      },
      units,
    },
    agents,
    tasks: memory.tasks(options),
    social: social.listPlatforms(env),
    connectors: connectors.listConnectors(env),
    memoryLevels: {
      corporativa: memory.corporate().entries.length,
      equipo: memory.team().entries.length,
      unidad: Object.fromEntries(company.businessUnits.map((u) => [u, memory.unit(u).entries.length])),
      individual: memory.individual().entries.length,
      tarea: memory.tasks(options).length,
    },
    issues,
    events: telemetry.readEvents(options).slice(-50),
    stateCatalog: STATES,
  };
}

function write(options = {}) {
  const snapshot = build(options);
  const target = options.output || paths.SNAPSHOT;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(snapshot, null, 2), 'utf8');
  return { path: target, snapshot };
}

module.exports = { build, write };
