#!/usr/bin/env node
'use strict';

/**
 * CLI de WAOS. Punto de entrada operativo del sistema.
 *
 *   node "Warsus sas/WAOS/cli.js" <comando> [opciones]
 */

const paths = require('./lib/paths');
paths.loadEnvFile();

const registry = require('./lib/registry');
const telemetry = require('./lib/telemetry');
const snapshot = require('./lib/snapshot');
const connectors = require('./lib/connectors');
const social = require('./lib/social');
const memory = require('./lib/memory');
const assign = require('./lib/assign');
const briefing = require('./lib/briefing');

const COLORS = { reset: '\x1b[0m', dim: '\x1b[2m', bold: '\x1b[1m', red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m' };
const c = (color, text) => (process.stdout.isTTY ? `${COLORS[color]}${text}${COLORS.reset}` : text);

const STATE_ICON = { ACTIVE: '●', AVAILABLE: '○', WAITING: '◐', BLOCKED: '◼', ERROR: '✕', OFFLINE: '·' };

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      const [key, inline] = argv[i].slice(2).split('=');
      if (inline !== undefined) args[key] = inline;
      else if (argv[i + 1] && !argv[i + 1].startsWith('--')) args[key] = argv[(i += 1)];
      else args[key] = true;
    } else args._.push(argv[i]);
  }
  return args;
}

function cmdStatus() {
  const snap = snapshot.build();
  const org = snap.organization;

  console.log(`\n${c('bold', org.company)}  ·  CEO: ${org.ceo}  ·  SO: ${org.operatingSystem}`);
  console.log(c('dim', `Snapshot ${snap.generatedAt}\n`));

  const di = snap.dataIntegrity;
  console.log(c('bold', 'INTEGRIDAD DE DATOS'));
  console.log(`  Agentes definidos ............ ${di.totalAgentsDefined}`);
  console.log(`  Con actividad REAL ........... ${di.agentsWithRealActivity}`);
  console.log(`  Con actividad DEMO ........... ${di.agentsWithDemoActivity}`);
  console.log(`  Sin telemetría (OFFLINE) ..... ${di.agentsWithoutTelemetry}`);
  console.log(`  Eventos: ${di.telemetryEvents} (REAL ${di.telemetryReal} / DEMO ${di.telemetryDemo})`);
  if (di.warning) console.log(c('yellow', `  ⚠ ${di.warning}`));

  console.log(`\n${c('bold', 'CORPORATIVO')}  ${org.corporate.agentCount} agentes`);
  for (const dept of org.corporate.departments) console.log(`  ${dept.name.padEnd(26)} ${dept.agents.length}`);

  console.log(`\n${c('bold', 'UNIDADES DE NEGOCIO')}`);
  for (const unit of org.units) {
    const conn = unit.connector ? unit.connector.status : 'sin conector';
    const color = conn === 'connected' ? 'green' : 'yellow';
    console.log(`  ${c('cyan', unit.displayName)} — ${unit.agentCount} agentes — app: ${c(color, conn)}`);
    const active = Object.entries(unit.states).filter(([, n]) => n > 0).map(([s, n]) => `${STATE_ICON[s]} ${s} ${n}`).join('  ');
    console.log(c('dim', `    ${active}`));
  }

  if (snap.issues.length) {
    console.log(`\n${c('yellow', `INCIDENCIAS DE REGISTRO (${snap.issues.length})`)}`);
    for (const issue of snap.issues.slice(0, 10)) console.log(`  ${issue.file}: ${issue.issue}`);
  }
  console.log();
}

function cmdAgents(args) {
  const { agents } = registry.loadRegistry();
  let list = agents;
  if (args.unit) list = list.filter((a) => a.unit === args.unit);
  if (args.department) list = list.filter((a) => a.department.toLowerCase().includes(String(args.department).toLowerCase()));
  if (args.state) list = list.filter((a) => a.state === String(args.state).toUpperCase());
  if (args.capability) list = list.filter((a) => a.capabilities.includes(args.capability));

  if (args.json) return console.log(JSON.stringify(list, null, 2));

  console.log(`\n${list.length} agente(s)\n`);
  for (const a of list) {
    console.log(`${STATE_ICON[a.state]} ${c('bold', a.id)}`);
    console.log(`   ${a.role} · ${a.department} · ${a.unit} · autoridad: ${a.authority}`);
    console.log(`   estado: ${a.state} ${c('dim', `(${a.reason})`)}`);
    console.log(`   puede: ${a.capabilities.join(', ') || c('dim', 'nada')}`);
    if (a.capabilitiesRequiringApproval.length) console.log(c('yellow', `   con aprobación: ${a.capabilitiesRequiringApproval.join(', ')}`));
    if (a.capabilitiesDenied.length) console.log(c('dim', `   denegado por la unidad: ${a.capabilitiesDenied.join(', ')}`));
    console.log();
  }
}

function cmdAgent(args) {
  const id = args._[1];
  if (!id) return fail('Uso: cli.js agent <agentId>');
  const { agents } = registry.loadRegistry();
  const agent = agents.find((a) => a.id === id || a.name === id);
  if (!agent) return fail(`Agente "${id}" no encontrado. Usa "cli.js agents" para listarlos.`);
  console.log(JSON.stringify(agent, null, 2));
}

function cmdEmit(args) {
  const [, type, agentId] = args._;
  if (!type || !agentId) return fail('Uso: cli.js emit <tipo> <agentId> [--unit u] [--task T-1] [--title "..."] [--demo]');
  const { agents } = registry.loadRegistry();
  if (!agents.some((a) => a.id === agentId) && agentId !== 'system') {
    return fail(`Agente "${agentId}" no existe en el registro. No se emiten eventos de agentes inventados.`);
  }
  const payload = {};
  if (args.title) payload.title = args.title;
  if (args.detail) payload.detail = args.detail;
  if (args.blocked) payload.blocked = true;

  const record = telemetry.emit({
    type,
    agentId,
    unit: args.unit || agents.find((a) => a.id === agentId)?.unit || null,
    taskId: args.task || null,
    mode: args.demo ? 'DEMO' : 'REAL',
    payload,
  });
  console.log(c('green', `✓ evento #${record.seq} ${record.type} → ${record.agentId} [${record.mode}]`));
}

function cmdEvents(args) {
  const events = telemetry.readEvents();
  const limit = Number(args.limit || 20);
  const shown = events.slice(-limit);
  if (args.json) return console.log(JSON.stringify(shown, null, 2));
  if (!shown.length) return console.log(c('dim', '\nSin eventos registrados. El sistema no ha ejecutado nada todavía.\n'));
  console.log();
  for (const e of shown) {
    const tag = e.mode === 'DEMO' ? c('yellow', '[DEMO]') : c('green', '[REAL]');
    console.log(`${String(e.seq).padStart(4)} ${e.ts} ${tag} ${e.type.padEnd(16)} ${e.agentId}${e.taskId ? ` (${e.taskId})` : ''}`);
  }
  console.log();
}

function cmdConnectors() {
  console.log();
  for (const conn of connectors.listConnectors()) {
    const color = conn.status === 'connected' ? 'green' : conn.status === 'unreachable' ? 'red' : 'yellow';
    console.log(`${c('bold', conn.displayName)}  [${c(color, conn.status)}]`);
    console.log(`  unidad: ${conn.unit}`);
    console.log(`  ${conn.message}`);
    if (conn.pathEnvVar) console.log(c('dim', `  variable: ${conn.pathEnvVar}`));
    console.log();
  }
}

function cmdSocial() {
  console.log();
  for (const p of social.listPlatforms()) {
    const color = p.status === 'not-activated' ? 'yellow' : 'green';
    console.log(`${c('bold', p.displayName)}  [${c(color, p.status)}]  publicar: ${p.canPublish ? 'sí' : 'NO'}`);
    for (const b of p.blockers) console.log(c('dim', `  · ${b}`));
    console.log();
  }
}

function cmdMemory(args) {
  const level = args._[1];
  const map = {
    corporativa: () => memory.corporate(),
    equipo: () => memory.team(),
    unidad: () => memory.unit(args.unit || 'mudarme-d1a'),
    individual: () => memory.individual(args.agent),
    tarea: () => (args.task ? memory.task(args.task) : { level: 'tarea', tasks: memory.tasks() }),
  };
  if (!level || !map[level]) return console.log(JSON.stringify(memory.overview(), null, 2));
  console.log(JSON.stringify(map[level](), null, 2));
}

/** Verificación de salud. Sale con código 1 si hay algo roto. */
function cmdDoctor() {
  const problems = [];
  const warnings = [];
  console.log(`\n${c('bold', 'WAOS DOCTOR')}\n`);

  const { agents, issues } = registry.loadRegistry();
  console.log(`  Registro .................... ${agents.length} agentes cargados`);
  for (const issue of issues) warnings.push(`${issue.file}: ${issue.issue}`);

  const stats = telemetry.stats();
  console.log(`  Telemetría .................. ${stats.total} eventos (${stats.real} REAL / ${stats.demo} DEMO)`);
  for (const line of stats.corruptLines) problems.push(`events.jsonl línea ${line.line}: ${line.reason}`);

  const orphanCaps = agents.filter((a) => a.policyWarning);
  for (const a of orphanCaps) warnings.push(`${a.id}: ${a.policyWarning}`);

  const noCaps = agents.filter((a) => a.capabilities.length === 0);
  console.log(`  Agentes sin capacidad ....... ${noCaps.length}`);

  for (const conn of connectors.listConnectors()) {
    console.log(`  Conector ${conn.unit.padEnd(18)} ${conn.status}`);
    if (conn.status === 'unreachable') problems.push(`Conector ${conn.id}: ${conn.message}`);
  }

  for (const p of social.listPlatforms()) {
    if (p.canPublish) warnings.push(`${p.displayName} tiene permiso de publicación activo: verifica que sea intencional.`);
  }

  const sec = scanSecrets();
  console.log(`  Escaneo de secretos ......... ${sec.length === 0 ? c('green', 'limpio') : c('red', `${sec.length} hallazgo(s)`)}`);
  for (const s of sec) problems.push(`Posible secreto en ${s}`);

  if (warnings.length) {
    console.log(`\n${c('yellow', `AVISOS (${warnings.length})`)}`);
    for (const w of warnings) console.log(`  · ${w}`);
  }
  if (problems.length) {
    console.log(`\n${c('red', `PROBLEMAS (${problems.length})`)}`);
    for (const p of problems) console.log(`  ✕ ${p}`);
    console.log();
    process.exitCode = 1;
    return;
  }
  console.log(`\n${c('green', '✓ Sin problemas bloqueantes.')}\n`);
}

/** Busca credenciales reales en el árbol versionado. Ignora placeholders. */
function scanSecrets() {
  const fs = require('fs');
  const path = require('path');
  const PATTERNS = [/AIza[0-9A-Za-z_-]{20,}/, /sk-[A-Za-z0-9]{20,}/, /ghp_[A-Za-z0-9]{20,}/, /AKIA[0-9A-Z]{16}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/];
  const SKIP = new Set(['.git', 'node_modules', '__pycache__', 'runtime']);
  const hits = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(json|md|js|py|html|env|example|yml|yaml|txt)$/.test(entry.name) || entry.name.startsWith('.env')) {
        const text = fs.readFileSync(full, 'utf8');
        if (PATTERNS.some((re) => re.test(text))) hits.push(path.relative(paths.REPO_ROOT, full));
      }
    }
  };
  walk(paths.REPO_ROOT);
  return hits;
}

function cmdTask(args) {
  const title = args._.slice(1).join(' ') || args.title;
  if (!title || !args.unit || !args.capability) {
    return fail('Uso: cli.js task "<titulo>" --unit <unidad> --capability <capacidad>');
  }

  const server = require('./server');
  const result = server.createTask({ title, unit: args.unit, capability: args.capability });

  if (!result.ok) {
    console.error(c('red', `✕ No se asignó: ${result.decision.reason}`));
    if (result.decision.approvers?.length) {
      console.log(c('dim', `  Pueden aprobarla: ${result.decision.approvers.map((a) => a.role).join(', ')}`));
    }
    process.exitCode = 1;
    return;
  }

  console.log(c('green', `✓ ${result.taskId} → ${result.decision.agent.role}`));
  console.log(c('dim', `  ${result.decision.reason}`));
  console.log(`\nObtén el prompt con:\n  node "Warsus sas/WAOS/cli.js" brief ${result.taskId}\n`);
}

function cmdBrief(args) {
  const taskId = args._[1];
  if (!taskId) return fail('Uso: cli.js brief <taskId>');
  const result = briefing.build(taskId);
  if (!result.ok) return fail(result.reason);
  console.log(result.text);
}

function cmdTasks(args) {
  const tasks = memory.tasks();
  if (args.json) return console.log(JSON.stringify(tasks, null, 2));
  if (!tasks.length) return console.log(c('dim', '\nSin tareas registradas.\n'));

  console.log();
  for (const task of tasks) {
    const color = task.completed ? 'dim' : task.failed ? 'red' : 'cyan';
    console.log(`${c(color, task.id.padEnd(10))} ${task.status.padEnd(10)} ${task.title || '(sin título)'}`);
    console.log(c('dim', `           ${task.assignedTo || 'sin asignar'} · ${task.capability || 'sin capacidad'} · ${task.events} evento(s)`));
  }
  console.log();
}

function cmdServe(args) {
  require('./server').start(args.port ? Number(args.port) : undefined);
}

function cmdSnapshot(args) {
  const { path: out, snapshot: snap } = snapshot.write(args);
  console.log(c('green', `✓ snapshot escrito en ${out}`));
  console.log(c('dim', `  ${snap.agents.length} agentes · ${snap.dataIntegrity.telemetryEvents} eventos · ${snap.issues.length} incidencias`));
}

function cmdPurgeDemo() {
  const result = telemetry.purgeDemo();
  console.log(c('green', `✓ ${result.removed} evento(s) DEMO eliminados. ${result.kept} evento(s) REAL conservados.`));
}

function fail(message) {
  console.error(c('red', message));
  process.exitCode = 1;
}

function usage() {
  console.log(`
${c('bold', 'WAOS — Warsus AI Operations')}

  serve [--port 4300]         Panel de tareas en http://localhost:4300
  task "<titulo>" --unit <u> --capability <c>
                              Crea una tarea y asigna el agente adecuado
  brief <taskId>              Prompt listo para pegar en Claude Code
  tasks [--json]              Bandeja de tareas

  status                      Panorama de la organización
  agents [--unit] [--department] [--state] [--capability] [--json]
  agent <agentId>             Ficha completa de un agente
  emit <tipo> <agentId> [--unit] [--task] [--title] [--blocked] [--demo]
  events [--limit N] [--json] Últimos eventos de telemetría
  connectors                  Estado de conexión con las aplicaciones
  social                      Estado de las plataformas de redes
  memory [nivel] [--unit|--agent|--task]
  snapshot                    Escribe WAOS/runtime/snapshot.json
  purge-demo                  Elimina eventos DEMO (conserva los REAL)
  doctor                      Verificación de salud del sistema
`);
}

const COMMANDS = {
  serve: cmdServe,
  task: cmdTask,
  tasks: cmdTasks,
  brief: cmdBrief,
  status: cmdStatus,
  agents: cmdAgents,
  agent: cmdAgent,
  emit: cmdEmit,
  events: cmdEvents,
  connectors: cmdConnectors,
  social: cmdSocial,
  memory: cmdMemory,
  snapshot: cmdSnapshot,
  'purge-demo': cmdPurgeDemo,
  doctor: cmdDoctor,
};

function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];
  if (!command || command === 'help') return usage();
  const handler = COMMANDS[command];
  if (!handler) return fail(`Comando desconocido: "${command}". Usa "help".`);
  handler(args);
}

if (require.main === module) main();

module.exports = { main, parseArgs, scanSecrets };
