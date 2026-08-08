#!/usr/bin/env node
'use strict';

/**
 * Servidor local de WAOS.
 *
 * Convierte el dashboard estático en un panel operativo donde se cargan las
 * tareas del día. Node http puro, sin dependencias, igual que el resto del
 * runtime.
 *
 * Escucha solo en 127.0.0.1: es una herramienta de escritorio, no un servicio
 * expuesto. No tiene autenticación precisamente porque no sale de la máquina.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const paths = require('./lib/paths');
paths.loadEnvFile();

const snapshot = require('./lib/snapshot');
const telemetry = require('./lib/telemetry');
const assign = require('./lib/assign');
const briefing = require('./lib/briefing');
const memory = require('./lib/memory');

const HOST = '127.0.0.1';
const DEFAULT_PORT = 4300;

/**
 * En Windows el ejecutable se llama `python`; en Linux y macOS, `python3`.
 * Se resuelve una vez y se cachea.
 */
let pythonCommand;
function resolvePython() {
  if (pythonCommand !== undefined) return pythonCommand;
  for (const candidate of ['python3', 'python']) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (probe.status === 0) {
      pythonCommand = candidate;
      return pythonCommand;
    }
  }
  pythonCommand = null;
  return null;
}

/**
 * Regenera snapshot + HTML usando el MISMO renderizador que `npm run
 * waos:dashboard`. No hay un segundo renderizador para el modo servidor.
 */
function renderDashboard() {
  snapshot.write({ serverMode: true });

  const python = resolvePython();
  if (!python) {
    return {
      ok: false,
      reason: 'No se encontró Python (probado "python3" y "python"). Se sirve el último dashboard generado.',
    };
  }

  const result = spawnSync(python, [path.join(paths.REPO_ROOT, 'scripts', 'generate_dashboard.py')], {
    cwd: paths.REPO_ROOT,
    encoding: 'utf8',
  });

  if (result.status !== 0) {
    return { ok: false, reason: `El renderizador falló: ${(result.stderr || '').trim().split('\n').slice(-3).join(' ')}` };
  }
  return { ok: true };
}

/** Siguiente ID legible: T-1, T-2, … a partir de los que ya existen. */
function nextTaskId() {
  const used = memory
    .tasks()
    .map((t) => /^T-(\d+)$/.exec(t.id))
    .filter(Boolean)
    .map((m) => Number(m[1]));
  return `T-${used.length ? Math.max(...used) + 1 : 1}`;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(new Error('Cuerpo de la petición demasiado grande'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseBody(raw, contentType = '') {
  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(raw || '{}');
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

function json(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) });
  res.end(body);
}

function text(res, status, body) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'content-length': Buffer.byteLength(body) });
  res.end(body);
}

function redirect(res, location) {
  res.writeHead(303, { location });
  res.end();
}

/** Un POST desde el formulario vuelve al dashboard; uno por API recibe JSON. */
function wantsHtml(req) {
  return (req.headers['content-type'] || '').includes('application/x-www-form-urlencoded');
}

// ------------------------------------------------------------------ handlers

function createTask(body) {
  const decision = assign.assign({
    title: body.title,
    unit: body.unit,
    capability: body.capability,
  });

  if (!decision.assigned) return { ok: false, status: 422, decision };

  const taskId = nextTaskId();
  const payload = { title: body.title, capability: decision.capability, reason: decision.reason };

  telemetry.emit({ type: 'task_created', agentId: 'system', unit: decision.unit, taskId, mode: 'REAL', payload });
  telemetry.emit({
    type: 'task_assigned',
    agentId: decision.agent.id,
    unit: decision.unit,
    taskId,
    mode: 'REAL',
    payload,
  });

  return { ok: true, status: 201, taskId, decision };
}

function completeTask(taskId, body) {
  const task = memory.tasks().find((t) => t.id === taskId);
  if (!task) return { ok: false, status: 404, reason: `La tarea "${taskId}" no existe.` };
  if (!task.assignedTo) return { ok: false, status: 422, reason: `La tarea "${taskId}" no tiene agente asignado.` };

  telemetry.emit({
    type: 'task_completed',
    agentId: task.assignedTo,
    unit: task.unit,
    taskId,
    mode: 'REAL',
    payload: { title: task.title, detail: body.detail || null },
  });
  return { ok: true, status: 200, taskId };
}

function handle(req, res, url) {
  const { pathname } = url;

  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    const render = renderDashboard();
    if (!fs.existsSync(paths.DASHBOARD_HTML)) {
      return text(res, 503, `No hay dashboard que servir. ${render.reason || ''}`);
    }
    const html = fs.readFileSync(paths.DASHBOARD_HTML, 'utf8');
    const banner = render.ok
      ? ''
      : `<div style="background:#fab219;color:#05220f;padding:10px 14px;font:14px system-ui">${render.reason}</div>`;
    const body = banner ? html.replace('<body>', `<body>${banner}`) : html;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(body);
  }

  if (req.method === 'GET' && pathname === '/api/snapshot') {
    return json(res, 200, snapshot.build({ serverMode: true }));
  }

  if (req.method === 'GET' && pathname === '/api/capabilities') {
    const unit = url.searchParams.get('unit');
    return json(res, 200, assign.availableCapabilities(unit));
  }

  const briefingMatch = /^\/api\/tasks\/([^/]+)\/briefing$/.exec(pathname);
  if (req.method === 'GET' && briefingMatch) {
    const result = briefing.build(decodeURIComponent(briefingMatch[1]));
    if (!result.ok) return text(res, 404, result.reason);
    return text(res, 200, result.text);
  }

  return null; // no coincide ninguna ruta GET
}

async function handlePost(req, res, url) {
  const raw = await readBody(req);
  const body = parseBody(raw, req.headers['content-type'] || '');
  const html = wantsHtml(req);

  if (url.pathname === '/api/tasks') {
    const result = createTask(body);
    if (html) {
      const flag = result.ok ? `creada=${result.taskId}` : `error=${encodeURIComponent(result.decision.reason)}`;
      return redirect(res, `/?${flag}`);
    }
    return json(res, result.status, result);
  }

  const completeMatch = /^\/api\/tasks\/([^/]+)\/complete$/.exec(url.pathname);
  if (completeMatch) {
    const result = completeTask(decodeURIComponent(completeMatch[1]), body);
    if (html) return redirect(res, result.ok ? `/?cerrada=${result.taskId}` : `/?error=${encodeURIComponent(result.reason)}`);
    return json(res, result.status, result);
  }

  if (url.pathname === '/api/events') {
    try {
      const record = telemetry.emit({
        type: body.type,
        agentId: body.agentId,
        unit: body.unit || null,
        taskId: body.taskId || null,
        mode: body.mode === 'DEMO' ? 'DEMO' : 'REAL',
        payload: body.payload || {},
      });
      if (html) return redirect(res, '/');
      return json(res, 201, record);
    } catch (err) {
      if (html) return redirect(res, `/?error=${encodeURIComponent(err.message)}`);
      return json(res, 422, { ok: false, reason: err.message });
    }
  }

  return null;
}

function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${HOST}`);
    try {
      if (req.method === 'GET' && handle(req, res, url) !== null) return;
      if (req.method === 'POST') {
        const handled = await handlePost(req, res, url);
        if (handled !== null) return;
      }
      text(res, 404, `Ruta no encontrada: ${req.method} ${url.pathname}`);
    } catch (err) {
      text(res, 500, `Error interno: ${err.message}`);
    }
  });
}

function start(port = Number(process.env.WAOS_PORT) || DEFAULT_PORT) {
  const server = createServer();
  server.listen(port, HOST, () => {
    console.log(`\nWAOS escuchando en http://${HOST}:${port}`);
    console.log('Solo accesible desde esta máquina. Ctrl+C para detenerlo.\n');
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`El puerto ${port} está ocupado. Usa WAOS_PORT=<otro> npm run waos:serve`);
      process.exitCode = 1;
    } else throw err;
  });
  return server;
}

if (require.main === module) start();

module.exports = { createServer, start, createTask, completeTask, nextTaskId, resolvePython, HOST, DEFAULT_PORT };
