'use strict';

/**
 * Pruebas del runtime WAOS. Se ejecutan con el runner nativo de Node:
 *   node --test "Warsus sas/tests/"
 *
 * Las pruebas de telemetría escriben en un log temporal, nunca en el log real
 * del sistema: una suite de pruebas no debe inyectar actividad falsa.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const waos = require('../WAOS/waos-core.js');
const telemetry = require('../WAOS/lib/telemetry.js');
const state = require('../WAOS/lib/state.js');
const registry = require('../WAOS/lib/registry.js');
const connectors = require('../WAOS/lib/connectors.js');
const social = require('../WAOS/lib/social.js');
const snapshot = require('../WAOS/lib/snapshot.js');

function tempLog() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waos-test-'));
  return path.join(dir, 'events.jsonl');
}

// ---------------------------------------------------------------- compatibilidad

test('la API original de waos-core se mantiene intacta', () => {
  const summary = waos.getSystemSummary();
  assert.equal(summary.company, 'Warsus SAS');
  assert.equal(summary.units, 3);
  assert.equal(typeof waos.loadCorporateConfig().vision, 'string');
});

// ---------------------------------------------------------------- registro

test('el registro carga todos los agentes definidos en el repositorio', () => {
  const { agents } = registry.loadAgents();
  const corporate = agents.filter((a) => a.scope === 'corporate');
  const units = agents.filter((a) => a.scope === 'unit');

  assert.equal(corporate.length, 46, 'los 46 agentes corporativos deben cargarse');
  assert.equal(units.length, 28, 'los 28 agentes de unidad deben cargarse');
  assert.equal(agents.length, 74);
});

test('cada agente tiene un ID único y trazable a su archivo de origen', () => {
  const { agents } = registry.loadAgents();
  const ids = new Set(agents.map((a) => a.id));
  assert.equal(ids.size, agents.length, 'no puede haber IDs duplicados');
  for (const agent of agents) {
    assert.match(agent.id, /^(corporate|unit)\./);
    assert.ok(agent.sourceFile.endsWith('.json'));
    assert.ok(fs.existsSync(path.join(waos.paths.REPO_ROOT, agent.sourceFile)));
  }
});

test('el registro no carga la carpeta duplicada de Mudarme', () => {
  const { agents, issues } = registry.loadAgents();
  assert.ok(!agents.some((a) => a.unit === 'Mudarme-D-1A'), 'la carpeta duplicada no debe existir');
  assert.ok(!issues.some((i) => i.file.includes('Mudarme-D-1A')));
});

// ---------------------------------------------------------------- permisos

test('redes-sociales no puede tocar codigo bajo ninguna circunstancia', () => {
  const { agents } = registry.loadRegistry();
  const redes = agents.filter((a) => a.unit === 'redes-sociales');
  assert.ok(redes.length > 0);
  for (const agent of redes) {
    for (const forbidden of ['read_code', 'write_code', 'run_tests', 'firebase']) {
      assert.ok(!agent.capabilities.includes(forbidden), `${agent.id} no debe poder ${forbidden}`);
    }
  }
});

test('write_code nunca se concede directamente: siempre requiere aprobacion o esta denegado', () => {
  const { agents } = registry.loadRegistry();
  const granted = agents.filter((a) => a.capabilities.includes('write_code'));
  assert.equal(granted.length, 0, `ningún agente debe tener write_code directo, encontrados: ${granted.map((a) => a.id)}`);
});

test('los revisores de codigo pueden revisar pero no escribir', () => {
  const { agents } = registry.loadRegistry();
  const reviewer = agents.find((a) => a.name === 'senior-code-reviewer');
  assert.ok(reviewer, 'senior-code-reviewer debe existir');
  assert.ok(reviewer.capabilities.includes('review_code'));
  assert.ok(!reviewer.capabilities.includes('write_code'));
  assert.ok(!reviewer.capabilitiesRequiringApproval.includes('write_code'));
});

test('solo los expertos Firebase declarados tienen la capacidad firebase', () => {
  const { agents } = registry.loadRegistry();
  const withFirebase = agents.filter(
    (a) => a.capabilities.includes('firebase') || a.capabilitiesRequiringApproval.includes('firebase')
  );
  for (const agent of withFirebase) {
    assert.match(agent.name, /firebase|devops/, `${agent.id} no debería tener acceso a Firebase`);
  }
});

test('authorize() explica siempre su decision', () => {
  const { agents } = registry.loadRegistry();
  const engineer = agents.find((a) => a.unit === 'cotizaciones-saas' && a.name === 'react-expert-cotizaciones');

  const read = waos.authorize(engineer.id, 'read_code');
  assert.equal(read.allowed, true);
  assert.ok(read.reason.length > 0);

  const write = waos.authorize(engineer.id, 'write_code');
  assert.equal(write.allowed, false);
  assert.equal(write.requiresApproval, true);

  const ghost = waos.authorize('unit.inexistente.nadie', 'read_code');
  assert.equal(ghost.allowed, false);
  assert.match(ghost.reason, /no existe/);
});

// ---------------------------------------------------------------- telemetría

test('emit rechaza eventos fuera del catalogo', () => {
  const logPath = tempLog();
  assert.throws(() => telemetry.emit({ type: 'inventado', agentId: 'x', mode: 'REAL' }, { logPath }), /no pertenece al catálogo/);
  assert.throws(() => telemetry.emit({ type: 'agent_started', agentId: 'x', mode: 'FALSO' }, { logPath }), /REAL o DEMO/);
  assert.throws(() => telemetry.emit({ type: 'agent_started', mode: 'REAL' }, { logPath }), /agentId es obligatorio/);
});

test('los eventos se numeran de forma monotona y se persisten', () => {
  const logPath = tempLog();
  for (let i = 0; i < 5; i += 1) {
    telemetry.emit({ type: 'agent_working', agentId: 'system', mode: 'REAL' }, { logPath });
  }
  const events = telemetry.readEvents({ logPath });
  assert.deepEqual(events.map((e) => e.seq), [1, 2, 3, 4, 5]);
});

test('una linea corrupta no rompe la lectura, se reporta', () => {
  const logPath = tempLog();
  telemetry.emit({ type: 'agent_started', agentId: 'system', mode: 'REAL' }, { logPath });
  fs.appendFileSync(logPath, 'esto no es json\n');
  telemetry.emit({ type: 'agent_completed', agentId: 'system', mode: 'REAL' }, { logPath });

  const { valid, invalid } = telemetry.readEvents({ logPath, includeInvalid: true });
  assert.equal(valid.length, 2);
  assert.equal(invalid.length, 1);
  assert.equal(invalid[0].line, 2);
});

test('purge-demo elimina solo los eventos DEMO', () => {
  const logPath = tempLog();
  telemetry.emit({ type: 'agent_started', agentId: 'system', mode: 'REAL' }, { logPath });
  telemetry.emit({ type: 'agent_working', agentId: 'system', mode: 'DEMO' }, { logPath });
  telemetry.emit({ type: 'agent_completed', agentId: 'system', mode: 'REAL' }, { logPath });

  const result = telemetry.purgeDemo({ logPath });
  assert.equal(result.removed, 1);
  assert.equal(result.kept, 2);
  assert.ok(telemetry.readEvents({ logPath }).every((e) => e.mode === 'REAL'));
});

// ---------------------------------------------------------------- estados

test('sin eventos el agente esta OFFLINE, no activo', () => {
  const derived = state.deriveState([]);
  assert.equal(derived.state, 'OFFLINE');
  assert.equal(derived.lastActivity, null);
  assert.equal(derived.eventCount, 0);
  assert.match(derived.reason, /Sin eventos/);
});

test('cada tipo de evento produce el estado esperado', () => {
  const now = Date.parse('2026-08-08T12:00:00.000Z');
  const cases = [
    ['agent_started', 'ACTIVE'],
    ['agent_working', 'ACTIVE'],
    ['agent_waiting', 'WAITING'],
    ['agent_completed', 'AVAILABLE'],
    ['agent_error', 'ERROR'],
    ['test_failed', 'ERROR'],
    ['test_passed', 'AVAILABLE'],
    ['code_changed', 'ACTIVE'],
  ];
  for (const [type, expected] of cases) {
    const derived = state.deriveState([{ seq: 1, ts: '2026-08-08T11:59:00.000Z', type, agentId: 'a', mode: 'REAL', payload: {} }], now);
    assert.equal(derived.state, expected, `${type} debería producir ${expected}`);
  }
});

test('agent_waiting con blocked=true produce BLOCKED', () => {
  const now = Date.parse('2026-08-08T12:00:00.000Z');
  const derived = state.deriveState(
    [{ seq: 1, ts: '2026-08-08T11:59:00.000Z', type: 'agent_waiting', agentId: 'a', mode: 'REAL', payload: { blocked: true } }],
    now
  );
  assert.equal(derived.state, 'BLOCKED');
});

test('un agente ACTIVE con telemetria vieja pasa a BLOCKED en vez de fingir trabajo', () => {
  const now = Date.parse('2026-08-08T12:00:00.000Z');
  const derived = state.deriveState(
    [{ seq: 1, ts: '2026-08-08T10:00:00.000Z', type: 'agent_working', agentId: 'a', mode: 'REAL', payload: {} }],
    now
  );
  assert.equal(derived.state, 'BLOCKED');
  assert.equal(derived.stale, true);
});

test('los eventos de coordinacion no borran el estado real anterior', () => {
  const now = Date.parse('2026-08-08T12:00:00.000Z');
  const derived = state.deriveState(
    [
      { seq: 1, ts: '2026-08-08T11:58:00.000Z', type: 'agent_error', agentId: 'a', mode: 'REAL', payload: {} },
      { seq: 2, ts: '2026-08-08T11:59:00.000Z', type: 'task_assigned', agentId: 'a', taskId: 'T-1', mode: 'REAL', payload: {} },
    ],
    now
  );
  assert.equal(derived.state, 'ERROR');
});

test('un evento DEMO marca el agente como DEMO, nunca como REAL', () => {
  const derived = state.deriveState([{ seq: 1, ts: new Date().toISOString(), type: 'agent_working', agentId: 'a', mode: 'DEMO', payload: {} }]);
  assert.equal(derived.dataMode, 'DEMO');
});

// ---------------------------------------------------------------- conectores

test('un conector sin ruta se reporta como no configurado, no como conectado', () => {
  const list = connectors.listConnectors({});
  assert.ok(list.length >= 2);
  for (const conn of list) {
    assert.equal(conn.reachable, false);
    assert.equal(conn.status, 'not-configured');
    assert.ok(conn.message.includes(conn.pathEnvVar));
  }
});

test('una ruta inexistente se reporta unreachable, no se inventa', () => {
  const conn = connectors.listConnectors({ WAOS_MUDARME_APP_PATH: '/ruta/que/no/existe/jamas' })[0];
  assert.equal(conn.status, 'unreachable');
  assert.equal(conn.reachable, false);
});

test('un conector real se detecta y expone su estado git', () => {
  const conn = connectors.listConnectors({ WAOS_MUDARME_APP_PATH: waos.paths.REPO_ROOT })[0];
  assert.equal(conn.status, 'connected');
  assert.equal(conn.git.isRepo, true);
  assert.equal(typeof conn.git.branch, 'string');
});

test('ninguna operacion se autoriza sobre un conector no alcanzable', () => {
  const decision = connectors.canOperate('mudarme-d1a', 'inspect_code', {});
  assert.equal(decision.allowed, false);
  assert.ok(decision.reason.length > 0);
});

test('aplicar cambios exige aprobacion incluso con la app conectada', () => {
  const decision = connectors.canOperate('cotizaciones-saas', 'apply_changes', {
    WAOS_COTIZACIONES_APP_PATH: waos.paths.REPO_ROOT,
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.requiresApproval, true);
});

// ---------------------------------------------------------------- redes sociales

test('las cuatro plataformas pedidas estan declaradas', () => {
  const ids = social.listPlatforms({}).map((p) => p.id);
  for (const expected of ['instagram', 'facebook', 'tiktok', 'youtube']) {
    assert.ok(ids.includes(expected), `falta la plataforma ${expected}`);
  }
});

test('sin credenciales ninguna plataforma puede publicar', () => {
  for (const platform of social.listPlatforms({})) {
    assert.equal(platform.canPublish, false);
    assert.equal(platform.status, 'not-activated');
    assert.ok(platform.blockers.length > 0);
  }
});

test('tener credenciales no basta: hace falta autorizacion explicita', () => {
  const env = { INSTAGRAM_ACCESS_TOKEN: 'valor-de-prueba', INSTAGRAM_BUSINESS_ACCOUNT_ID: '123' };
  const instagram = social.listPlatforms(env).find((p) => p.id === 'instagram');
  assert.equal(instagram.credentialsPresent, true);
  assert.equal(instagram.authorizationGranted, false);
  assert.equal(instagram.canPublish, false);

  const decision = social.canPublish('instagram', env);
  assert.equal(decision.allowed, false);
  assert.match(decision.reason, /autorización/);
});

test('social nunca expone el valor de una credencial', () => {
  const env = { TIKTOK_CLIENT_KEY: 'SECRETO-NO-DEBE-APARECER', TIKTOK_CLIENT_SECRET: 'x', TIKTOK_ACCESS_TOKEN: 'y' };
  const serialized = JSON.stringify(social.listPlatforms(env));
  assert.ok(!serialized.includes('SECRETO-NO-DEBE-APARECER'));
});

// ---------------------------------------------------------------- snapshot

test('el snapshot separa REAL de DEMO y no los suma', () => {
  const snap = snapshot.build();
  const di = snap.dataIntegrity;
  assert.equal(di.totalAgentsDefined, snap.agents.length);
  assert.equal(di.telemetryEvents, di.telemetryReal + di.telemetryDemo);
  assert.ok(di.agentsWithRealActivity + di.agentsWithDemoActivity + di.agentsWithoutTelemetry >= di.totalAgentsDefined - 1);
});

test('el snapshot describe la jerarquia completa de la organizacion', () => {
  const snap = snapshot.build();
  assert.equal(snap.organization.company, 'Warsus SAS');
  assert.equal(snap.organization.units.length, 3);
  assert.ok(snap.organization.corporate.departments.length === 8);
  for (const unit of snap.organization.units) {
    assert.ok(unit.departments.length > 0, `${unit.id} debe tener departamentos`);
    assert.ok(unit.policy, `${unit.id} debe tener politica de permisos`);
  }
});

test('los cuatro niveles de memoria estan presentes y separados', () => {
  const snap = snapshot.build();
  const levels = snap.memoryLevels;
  assert.ok(levels.corporativa > 0, 'debe existir memoria corporativa');
  assert.ok(levels.equipo > 0, 'debe existir memoria de equipo');
  assert.ok(Object.keys(levels.unidad).length === 3, 'debe haber memoria por unidad');
  assert.ok(levels.individual >= 0);
  assert.ok('tarea' in levels);
});

// ---------------------------------------------------------------- seguridad

test('no hay credenciales reales en el arbol del repositorio', () => {
  const cli = require('../WAOS/cli.js');
  assert.deepEqual(cli.scanSecrets(), [], 'se encontraron posibles secretos versionados');
});
