#!/usr/bin/env node
'use strict';

/**
 * Autoverificación de WAOS.
 *
 * Ejecuta de verdad las dos suites de pruebas y registra el resultado como
 * eventos REAL en la telemetría. Es la única fuente de eventos REAL que el
 * sistema produce por sí mismo hoy: no se siembran eventos de agentes que no
 * han trabajado, así que el dashboard sigue diciendo la verdad.
 *
 * Los eventos se atribuyen a "system" porque quien ejecutó las pruebas fue el
 * propio WAOS, no un agente del organigrama.
 */

const { spawnSync } = require('child_process');
const telemetry = require('./lib/telemetry');
const paths = require('./lib/paths');
const { resolvePython, NOT_FOUND_MESSAGE } = require('./lib/python');

/**
 * El intérprete de Python se resuelve al ejecutar, no se codifica: en Windows
 * se llama `python` y en Linux/macOS `python3`.
 */
function suites() {
  const python = resolvePython();
  return [
    python
      ? { id: 'python-unittest', cmd: python, args: ['-m', 'unittest', 'discover', '-s', 'Warsus sas/tests', '-q'] }
      : { id: 'python-unittest', cmd: null, skipReason: NOT_FOUND_MESSAGE },
    { id: 'node-test', cmd: 'node', args: ['--test', 'Warsus sas/tests/waos.test.js'] },
  ];
}

function run() {
  let failures = 0;
  const SUITES = suites();

  for (const suite of SUITES) {
    // Una suite que no se puede ejecutar se salta y se dice; no se cuenta como
    // aprobada, que sería exactamente el tipo de dato falso que WAOS prohíbe.
    if (!suite.cmd) {
      console.log(`· ${suite.id} omitida — ${suite.skipReason}`);
      continue;
    }
    const taskId = `selftest-${suite.id}`;
    telemetry.emit({
      type: 'test_started',
      agentId: 'system',
      taskId,
      mode: 'REAL',
      payload: { suite: suite.id, command: `${suite.cmd} ${suite.args.join(' ')}` },
    });

    const result = spawnSync(suite.cmd, suite.args, { cwd: paths.REPO_ROOT, encoding: 'utf8' });
    const passed = result.status === 0;
    if (!passed) failures += 1;

    telemetry.emit({
      type: passed ? 'test_passed' : 'test_failed',
      agentId: 'system',
      taskId,
      mode: 'REAL',
      payload: {
        suite: suite.id,
        exitCode: result.status,
        // Solo la cola de la salida: suficiente para diagnosticar, sin volcar el log entero.
        output: (result.stderr || result.stdout || '').trim().split('\n').slice(-6).join('\n'),
      },
    });

    console.log(`${passed ? '✓' : '✕'} ${suite.id} (exit ${result.status})`);
    if (!passed) console.log((result.stderr || result.stdout || '').trim());
  }

  telemetry.emit({
    type: failures === 0 ? 'task_completed' : 'agent_error',
    agentId: 'system',
    taskId: 'selftest',
    mode: 'REAL',
    payload: { suites: SUITES.length, failures },
  });

  console.log(`\n${failures === 0 ? 'Autoverificación correcta' : `${failures} suite(s) con fallos`}. Eventos REAL registrados en ${paths.EVENTS_LOG}.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

if (require.main === module) run();
module.exports = { run, suites };
