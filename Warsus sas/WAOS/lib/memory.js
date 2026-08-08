'use strict';

/**
 * Acceso unificado a la memoria existente.
 *
 * No crea un sistema de memoria nuevo: lee el que ya está en el repositorio
 * (MEMORY/ y BUSINESSES/<unit>/memory/) y expone los cuatro niveles separados
 * que exige el gobierno de Warsus. La memoria de tarea, que no existía como
 * archivo, se deriva de la telemetría agrupada por taskId, de modo que también
 * está respaldada por hechos y no por texto escrito a mano.
 */

const fs = require('fs');
const path = require('path');
const paths = require('./paths');
const telemetry = require('./telemetry');

function readDir(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => {
      const file = path.join(dir, e.name);
      const content = fs.readFileSync(file, 'utf8');
      return {
        file: path.relative(paths.REPO_ROOT, file),
        format: e.name.endsWith('.json') ? 'json' : 'markdown',
        content: e.name.endsWith('.json') ? safeJson(content, file) : content,
      };
    })
    .sort((a, b) => a.file.localeCompare(b.file));
}

function safeJson(text, file) {
  try {
    return JSON.parse(text);
  } catch (err) {
    return { _error: `JSON ilegible en ${file}: ${err.message}` };
  }
}

function corporate() {
  return { level: 'corporativa', scope: 'Warsus SAS', entries: readDir(paths.CORPORATE_MEMORY_DIR) };
}

function team() {
  return { level: 'equipo', scope: 'transversal', entries: readDir(paths.TEAM_MEMORY_DIR) };
}

function unit(unitId) {
  return {
    level: 'unidad',
    scope: unitId,
    entries: readDir(path.join(paths.BUSINESSES_DIR, unitId, 'memory')),
  };
}

function individual(agentId) {
  const all = readDir(paths.INDIVIDUAL_MEMORY_DIR);
  const matched = agentId
    ? all.filter((e) => JSON.stringify(e.content).includes(agentId.split('.').pop()))
    : all;
  return { level: 'individual', scope: agentId || 'todos', entries: matched };
}

/** Memoria de tarea: reconstruida desde el log de eventos, no desde archivos. */
function task(taskId, options = {}) {
  const events = telemetry.readEvents(options).filter((e) => e.taskId === taskId);
  return {
    level: 'tarea',
    scope: taskId,
    derivedFrom: 'telemetría',
    eventCount: events.length,
    entries: events.map((e) => ({ seq: e.seq, ts: e.ts, type: e.type, agentId: e.agentId, payload: e.payload })),
  };
}

/**
 * Eventos que cierran una tarea. `task_completed` es el cierre explícito, pero
 * una tarea cuyo último evento es `test_passed` o `agent_completed` también
 * terminó: sin esto las suites del selftest figuraban abiertas para siempre.
 */
const TERMINAL_EVENTS = new Set(['task_completed', 'agent_completed', 'test_passed']);
const FAILURE_EVENTS = new Set(['agent_error', 'test_failed']);

function tasks(options = {}) {
  const grouped = new Map();
  for (const event of telemetry.readEvents(options)) {
    if (!event.taskId) continue;
    if (!grouped.has(event.taskId)) grouped.set(event.taskId, []);
    grouped.get(event.taskId).push(event);
  }

  return [...grouped.entries()].map(([id, events]) => {
    const last = events[events.length - 1];
    const closed = TERMINAL_EVENTS.has(last.type);
    const failed = FAILURE_EVENTS.has(last.type);

    // El agente asignado es el del último task_assigned; si no lo hay, el
    // primero que no sea el sistema.
    const assignment = [...events].reverse().find((e) => e.type === 'task_assigned');
    const assignedTo = assignment ? assignment.agentId : events.find((e) => e.agentId !== 'system')?.agentId || null;

    return {
      id,
      title: events.find((e) => e.payload?.title)?.payload.title || null,
      status: closed ? 'cerrada' : failed ? 'con error' : events.length > 1 ? 'en curso' : 'abierta',
      completed: closed,
      failed,
      assignedTo,
      unit: events.find((e) => e.unit)?.unit || null,
      capability: events.find((e) => e.payload?.capability)?.payload.capability || null,
      agents: [...new Set(events.map((e) => e.agentId))],
      events: events.length,
      startedAt: events[0].ts,
      lastEventAt: last.ts,
      mode: events.some((e) => e.mode === 'DEMO') ? 'DEMO' : 'REAL',
    };
  });
}

/** Tareas todavía abiertas para un agente. Lo usa el motor de asignación. */
function openTasksFor(agentId, options = {}) {
  return tasks(options).filter((t) => !t.completed && t.assignedTo === agentId);
}

function overview() {
  const company = JSON.parse(fs.readFileSync(paths.COMPANY_CONFIG, 'utf8'));
  return {
    corporativa: corporate(),
    equipo: team(),
    unidad: Object.fromEntries(company.businessUnits.map((u) => [u, unit(u)])),
    individual: individual(),
    tarea: tasks(),
  };
}

module.exports = { corporate, team, unit, individual, task, tasks, openTasksFor, overview };
