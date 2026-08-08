'use strict';

/**
 * Telemetría WAOS.
 *
 * Log append-only en formato JSON Lines. Es la única fuente de verdad sobre
 * la actividad de los agentes: si algo no está aquí, no ocurrió, y el
 * dashboard debe mostrar el agente como OFFLINE.
 *
 * No hay base de datos ni dependencias externas a propósito: un archivo de
 * texto append-only es auditable, versionable y no puede "perder" historia
 * por una escritura parcial de otro proceso.
 */

const fs = require('fs');
const path = require('path');
const paths = require('./paths');

const EVENT_TYPES = [
  'agent_started',
  'agent_working',
  'agent_waiting',
  'agent_completed',
  'agent_error',
  'task_created',
  'task_assigned',
  'task_completed',
  'code_changed',
  'test_started',
  'test_passed',
  'test_failed',
];

const MODES = ['REAL', 'DEMO'];

function ensureRuntimeDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * Devuelve el siguiente número de secuencia leyendo el último evento válido.
 * Se recalcula en cada emisión en lugar de cachearse para que dos procesos
 * concurrentes no produzcan secuencias duplicadas silenciosas.
 */
function nextSeq(logPath) {
  const events = readEvents({ logPath, includeInvalid: false });
  return events.length === 0 ? 1 : events[events.length - 1].seq + 1;
}

function validate(event) {
  const errors = [];
  if (!EVENT_TYPES.includes(event.type)) {
    errors.push(`type "${event.type}" no pertenece al catálogo de eventos`);
  }
  if (!event.agentId || typeof event.agentId !== 'string') {
    errors.push('agentId es obligatorio');
  }
  if (!MODES.includes(event.mode)) {
    errors.push(`mode debe ser REAL o DEMO, recibido "${event.mode}"`);
  }
  if (event.payload !== undefined && (typeof event.payload !== 'object' || event.payload === null || Array.isArray(event.payload))) {
    errors.push('payload debe ser un objeto');
  }
  return errors;
}

/**
 * Registra un evento. Lanza si el evento es inválido: preferimos fallar
 * ruidosamente antes que contaminar la telemetría con basura.
 */
function emit(event, options = {}) {
  const logPath = options.logPath || paths.EVENTS_LOG;
  const errors = validate(event);
  if (errors.length > 0) {
    throw new Error(`Evento inválido: ${errors.join('; ')}`);
  }

  ensureRuntimeDir(path.dirname(logPath));

  const record = {
    seq: nextSeq(logPath),
    ts: event.ts || new Date().toISOString(),
    type: event.type,
    agentId: event.agentId,
    unit: event.unit ?? null,
    taskId: event.taskId ?? null,
    mode: event.mode,
    payload: event.payload || {},
  };

  fs.appendFileSync(logPath, JSON.stringify(record) + '\n', 'utf8');
  return record;
}

/**
 * Lee el log completo. Las líneas corruptas no rompen la lectura: se cuentan
 * y se devuelven aparte para que `doctor` pueda avisar en lugar de fingir que
 * el log está sano.
 */
function readEvents(options = {}) {
  const logPath = options.logPath || paths.EVENTS_LOG;
  if (!fs.existsSync(logPath)) {
    return options.includeInvalid ? { valid: [], invalid: [] } : [];
  }

  const lines = fs.readFileSync(logPath, 'utf8').split('\n').filter((l) => l.trim() !== '');
  const valid = [];
  const invalid = [];

  for (let i = 0; i < lines.length; i += 1) {
    try {
      const parsed = JSON.parse(lines[i]);
      if (validate(parsed).length === 0 && Number.isInteger(parsed.seq)) {
        valid.push(parsed);
      } else {
        invalid.push({ line: i + 1, reason: 'no valida contra el esquema' });
      }
    } catch {
      invalid.push({ line: i + 1, reason: 'JSON malformado' });
    }
  }

  if (options.includeInvalid) return { valid, invalid };
  return valid;
}

function eventsByAgent(options = {}) {
  const events = readEvents(options);
  const grouped = new Map();
  for (const event of events) {
    if (!grouped.has(event.agentId)) grouped.set(event.agentId, []);
    grouped.get(event.agentId).push(event);
  }
  return grouped;
}

function stats(options = {}) {
  const { valid, invalid } = readEvents({ ...options, includeInvalid: true });
  const byType = {};
  const byMode = { REAL: 0, DEMO: 0 };
  for (const event of valid) {
    byType[event.type] = (byType[event.type] || 0) + 1;
    byMode[event.mode] += 1;
  }
  return {
    total: valid.length,
    real: byMode.REAL,
    demo: byMode.DEMO,
    byType,
    corruptLines: invalid,
    firstEventAt: valid.length ? valid[0].ts : null,
    lastEventAt: valid.length ? valid[valid.length - 1].ts : null,
  };
}

/** Elimina únicamente los eventos DEMO. Los eventos REAL nunca se borran. */
function purgeDemo(options = {}) {
  const logPath = options.logPath || paths.EVENTS_LOG;
  const kept = readEvents({ logPath }).filter((e) => e.mode !== 'DEMO');
  const removed = readEvents({ logPath }).length - kept.length;
  ensureRuntimeDir(path.dirname(logPath));
  fs.writeFileSync(logPath, kept.map((e) => JSON.stringify(e)).join('\n') + (kept.length ? '\n' : ''), 'utf8');
  return { removed, kept: kept.length };
}

module.exports = { EVENT_TYPES, MODES, emit, readEvents, eventsByAgent, stats, purgeDemo, validate };
