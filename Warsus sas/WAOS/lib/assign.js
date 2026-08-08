'use strict';

/**
 * Motor de asignación de tareas.
 *
 * Elige qué agente toma una tarea cruzando la capacidad que la tarea necesita
 * con las capacidades que la política de la unidad realmente le concede. Dos
 * reglas que no se relajan:
 *
 * 1. Si nadie califica, no se asigna a nadie. Nunca se elige "el más parecido".
 * 2. La decisión es determinista y explicada. La misma entrada devuelve siempre
 *    el mismo agente y el mismo motivo, para que sea testeable y auditable.
 */

const registry = require('./registry');
const memory = require('./memory');

const CAPABILITIES = [
  'read_code', 'write_code', 'run_tests', 'review_code',
  'firebase', 'apis', 'docs', 'data', 'marketing',
];

// Menor es mejor: preferimos a quien está libre antes que a quien trabaja.
const STATE_PRIORITY = { AVAILABLE: 0, OFFLINE: 1, WAITING: 2, ACTIVE: 3, BLOCKED: 4, ERROR: 5 };
const AUTHORITY_PRIORITY = { executive: 0, director: 1, lead: 2, senior: 3, specialist: 4, operator: 5 };

function describe(agent) {
  return {
    id: agent.id,
    role: agent.role,
    department: agent.department,
    unit: agent.unit,
    authority: agent.authority,
    state: agent.state,
  };
}

/**
 * @param {{title: string, unit: string, capability: string}} request
 * @returns {{assigned: boolean, agent: object|null, reason: string, ...}}
 */
function assign(request, options = {}) {
  const { title, unit, capability } = request;

  if (!title || !String(title).trim()) {
    return { assigned: false, agent: null, reason: 'La tarea necesita un título.' };
  }
  if (!CAPABILITIES.includes(capability)) {
    return {
      assigned: false,
      agent: null,
      reason: `Capacidad desconocida "${capability}". Las válidas son: ${CAPABILITIES.join(', ')}.`,
    };
  }

  const { agents, configs } = registry.loadRegistry(options);
  const policy = configs.permissions.units[unit];
  if (!policy) {
    return {
      assigned: false,
      agent: null,
      reason: `La unidad "${unit}" no existe. Unidades declaradas: ${Object.keys(configs.permissions.units).join(', ')}.`,
    };
  }

  const inUnit = agents.filter((a) => a.unit === unit);

  // La política de la unidad se comprueba antes que los agentes: si la unidad
  // tiene la capacidad denegada, el motivo es la política, no la plantilla.
  if (policy.denied?.includes(capability)) {
    return {
      assigned: false,
      agent: null,
      reason: `"${capability}" está denegada para la unidad "${policy.displayName}". ${policy.rationale}`,
      blockedBy: 'politica-de-unidad',
    };
  }

  const candidates = inUnit.filter((a) => a.capabilities.includes(capability));
  const needApproval = inUnit.filter((a) => a.capabilitiesRequiringApproval.includes(capability));

  if (candidates.length === 0 && needApproval.length > 0) {
    const approvers = agents
      .filter((a) => configs.permissions.policy.approvalAuthorities.includes(a.authority))
      .filter((a) => a.unit === unit || a.unit === 'corporate');

    return {
      assigned: false,
      agent: null,
      requiresApproval: true,
      reason: `"${capability}" exige aprobación previa en "${policy.displayName}". ${needApproval.length} agente(s) podrían ejecutarla una vez aprobada.`,
      candidates: needApproval.map(describe),
      approvers: approvers.map(describe),
      blockedBy: 'aprobacion-pendiente',
    };
  }

  if (candidates.length === 0) {
    return {
      assigned: false,
      agent: null,
      reason: `Ningún agente de "${policy.displayName}" tiene la capacidad "${capability}".`,
      blockedBy: 'sin-agente-capaz',
    };
  }

  const openTasks = new Map();
  for (const agent of candidates) {
    openTasks.set(agent.id, memory.openTasksFor(agent.id, options).length);
  }

  const ranked = [...candidates].sort((a, b) => {
    const byLoad = openTasks.get(a.id) - openTasks.get(b.id);
    if (byLoad !== 0) return byLoad;

    const byState = STATE_PRIORITY[a.state] - STATE_PRIORITY[b.state];
    if (byState !== 0) return byState;

    const byAuthority = AUTHORITY_PRIORITY[a.authority] - AUTHORITY_PRIORITY[b.authority];
    if (byAuthority !== 0) return byAuthority;

    return a.id.localeCompare(b.id); // desempate estable
  });

  const chosen = ranked[0];
  return {
    assigned: true,
    agent: chosen,
    reason:
      `${chosen.role} tiene "${capability}" concedida en "${policy.displayName}", ` +
      `${openTasks.get(chosen.id)} tarea(s) abierta(s) y estado ${chosen.state}.`,
    alternatives: ranked.slice(1, 4).map(describe),
    capability,
    unit,
  };
}

/** Qué capacidades puede pedir una unidad, para poblar el formulario. */
function availableCapabilities(unit, options = {}) {
  const { agents, configs } = registry.loadRegistry(options);
  const policy = configs.permissions.units[unit];
  if (!policy) return [];

  const inUnit = agents.filter((a) => a.unit === unit);
  return CAPABILITIES.filter((cap) => !policy.denied?.includes(cap))
    .map((cap) => ({
      capability: cap,
      granted: inUnit.some((a) => a.capabilities.includes(cap)),
      requiresApproval: inUnit.some((a) => a.capabilitiesRequiringApproval.includes(cap)),
    }))
    .filter((c) => c.granted || c.requiresApproval);
}

module.exports = { assign, availableCapabilities, CAPABILITIES };
