'use strict';

/**
 * Máquina de estados de agente.
 *
 * Regla no negociable del sistema: el estado se DERIVA de la telemetría.
 * El campo "status": "activo" que traen los 74 archivos JSON de agente es una
 * declaración de intención escrita a mano, no evidencia de actividad, y por eso
 * nunca se usa aquí. Un agente sin eventos está OFFLINE.
 */

const STATES = ['ACTIVE', 'AVAILABLE', 'WAITING', 'BLOCKED', 'ERROR', 'OFFLINE'];

const EVENT_TO_STATE = {
  agent_started: 'ACTIVE',
  agent_working: 'ACTIVE',
  agent_waiting: 'WAITING',
  agent_completed: 'AVAILABLE',
  agent_error: 'ERROR',
  task_completed: 'AVAILABLE',
  code_changed: 'ACTIVE',
  test_started: 'ACTIVE',
  test_passed: 'AVAILABLE',
  test_failed: 'ERROR',
};

/** Eventos de coordinación: informan, pero no cambian el estado del agente. */
const NEUTRAL_EVENTS = new Set(['task_created', 'task_assigned']);

/**
 * Un agente ACTIVE cuyo último evento es más antiguo que este umbral se
 * considera STALE: seguía "trabajando" cuando su proceso murió. Preferimos
 * marcarlo que mostrarlo trabajando indefinidamente.
 */
const STALE_ACTIVE_MS = 30 * 60 * 1000;

function deriveState(events, now = Date.now()) {
  if (!events || events.length === 0) {
    return {
      state: 'OFFLINE',
      reason: 'Sin eventos de telemetría registrados. El agente está definido pero nunca ha ejecutado nada.',
      lastActivity: null,
      currentTask: null,
      lastResult: null,
      recentErrors: [],
      eventCount: 0,
      dataMode: 'REAL',
      stale: false,
    };
  }

  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  const last = ordered[ordered.length - 1];

  // El último evento neutral no debe borrar el estado real anterior.
  const lastMeaningful = [...ordered].reverse().find((e) => !NEUTRAL_EVENTS.has(e.type)) || last;

  let state = EVENT_TO_STATE[lastMeaningful.type] || 'OFFLINE';

  // agent_waiting distingue esperar de estar bloqueado según el payload.
  if (lastMeaningful.type === 'agent_waiting' && lastMeaningful.payload && lastMeaningful.payload.blocked === true) {
    state = 'BLOCKED';
  }

  const lastActivity = last.ts;
  const ageMs = now - Date.parse(lastActivity);
  const stale = state === 'ACTIVE' && Number.isFinite(ageMs) && ageMs > STALE_ACTIVE_MS;
  if (stale) state = 'BLOCKED';

  const openTaskEvent = [...ordered]
    .reverse()
    .find((e) => e.taskId && !['task_completed', 'agent_completed'].includes(e.type));
  const completedTaskIds = new Set(ordered.filter((e) => e.type === 'task_completed').map((e) => e.taskId));

  const currentTask =
    openTaskEvent && !completedTaskIds.has(openTaskEvent.taskId)
      ? {
          id: openTaskEvent.taskId,
          title: openTaskEvent.payload?.title || null,
          since: openTaskEvent.ts,
        }
      : null;

  const lastCompletion = [...ordered].reverse().find((e) => ['task_completed', 'agent_completed', 'test_passed'].includes(e.type));

  return {
    state,
    reason: stale
      ? `Último evento hace más de ${Math.round(STALE_ACTIVE_MS / 60000)} minutos con el agente en ejecución: se marca BLOCKED en lugar de mostrarlo trabajando.`
      : `Derivado del evento "${lastMeaningful.type}" (seq ${lastMeaningful.seq}).`,
    lastActivity,
    currentTask,
    lastResult: lastCompletion
      ? { type: lastCompletion.type, at: lastCompletion.ts, detail: lastCompletion.payload || {} }
      : null,
    recentErrors: ordered
      .filter((e) => ['agent_error', 'test_failed'].includes(e.type))
      .slice(-5)
      .map((e) => ({ type: e.type, at: e.ts, detail: e.payload || {} })),
    eventCount: ordered.length,
    dataMode: ordered.some((e) => e.mode === 'DEMO') ? 'DEMO' : 'REAL',
    stale,
  };
}

module.exports = { STATES, EVENT_TO_STATE, NEUTRAL_EVENTS, STALE_ACTIVE_MS, deriveState };
