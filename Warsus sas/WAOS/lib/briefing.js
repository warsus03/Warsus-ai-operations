'use strict';

/**
 * Generador de briefings.
 *
 * Convierte una tarea asignada en el prompt que se pega en Claude Code. El
 * briefing es el contrato del agente: lleva su identidad, sus límites reales
 * tomados del registro (no escritos a mano) y el procedimiento de control de
 * cambios. Al final incluye los comandos exactos para devolver el resultado a
 * WAOS, que es lo que cierra el bucle y hace que el dashboard muestre actividad
 * real en vez de suposiciones.
 *
 * Nunca incluye credenciales: solo nombres de variables de entorno.
 */

const registry = require('./registry');
const memory = require('./memory');
const connectors = require('./connectors');

function list(items, empty = 'nada') {
  return items && items.length ? items.join(', ') : empty;
}

function connectorSection(agent, env) {
  if (agent.unit === 'corporate') {
    return 'Ámbito corporativo: no operas sobre el repositorio de una aplicación concreta.';
  }

  const connector = connectors.getConnectorForUnit(agent.unit, env);
  if (!connector) {
    return `La unidad "${agent.unit}" no tiene conector de aplicación declarado. Trabaja solo dentro del repositorio de WAOS.`;
  }
  if (!connector.reachable) {
    return [
      `APLICACIÓN NO CONECTADA — ${connector.message}`,
      `No inventes la ruta ni el contenido del repositorio. Si la tarea requiere tocar el código de la app,`,
      `detente y avisa de que falta configurar ${connector.pathEnvVar} en el archivo .env.`,
    ].join('\n');
  }

  return [
    `Repositorio de la aplicación: ${connector.resolvedPath}`,
    `Rama actual: ${connector.git?.branch ?? 'desconocida'} · HEAD ${connector.git?.head ?? 'desconocido'}` +
      (connector.git?.dirty ? ' · ATENCIÓN: hay cambios sin confirmar' : ''),
    connector.testCommand
      ? `Comando de pruebas: ${connector.testCommand}`
      : 'Comando de pruebas: sin definir en WAOS/config/connectors.json. Pregunta antes de suponer uno.',
  ].join('\n');
}

/**
 * @param {string} taskId
 * @returns {{ok: boolean, text?: string, reason?: string}}
 */
function build(taskId, options = {}) {
  const env = options.env || process.env;
  const task = memory.tasks(options).find((t) => t.id === taskId);
  if (!task) return { ok: false, reason: `La tarea "${taskId}" no existe en la telemetría.` };
  if (!task.assignedTo) return { ok: false, reason: `La tarea "${taskId}" no tiene agente asignado.` };

  const { agents } = registry.loadRegistry(options);
  const agent = agents.find((a) => a.id === task.assignedTo);
  if (!agent) {
    return { ok: false, reason: `La tarea está asignada a "${task.assignedTo}", que no existe en el registro.` };
  }

  const canWrite = agent.capabilities.includes('write_code');
  const canTest = agent.capabilities.includes('run_tests');

  const text = `Actúa como ${agent.role} de Warsus SAS.

IDENTIDAD
  Agente ......... ${agent.id}
  Cargo .......... ${agent.role}
  Departamento ... ${agent.department}
  Unidad ......... ${agent.unit}
  Autoridad ...... ${agent.authority}

TAREA (${task.id})
  ${task.title || 'Sin título'}
  Capacidad requerida: ${task.capability || 'no especificada'}

LÍMITES — no los excedas
  Puedes ................. ${list(agent.capabilities)}
  Requiere aprobación .... ${list(agent.capabilitiesRequiringApproval, 'nada')}
  Prohibido .............. ${list(agent.capabilitiesDenied, 'nada')}

  Lo que exige aprobación NO se ejecuta sin el visto bueno explícito de un
  director. Si la tarea te obliga a cruzar ese límite, para y pídelo.

CONTEXTO DE LA APLICACIÓN
${connectorSection(agent, env)}

CONTROL DE CAMBIOS — obligatorio si modificas código
  1. Comprueba el estado de git y en qué rama estás.
  2. Crea una rama de trabajo; no trabajes directamente sobre main.
  3. Haz un commit de checkpoint antes de tocar nada.
  4. Aplica el cambio más pequeño que resuelva la tarea.
  5. ${canTest ? 'Ejecuta las pruebas.' : 'No ejecutas pruebas: no tienes esa capacidad. Deja indicado qué habría que probar.'}
  6. Revisa el diff completo antes de dar nada por terminado.
  7. Documenta qué cambiaste y por qué.
  ${canWrite ? '' : 'NOTA: no tienes write_code concedido. Propón el cambio, no lo apliques.'}

SEGURIDAD
  No escribas claves, tokens ni credenciales en el código, la documentación ni
  los commits. Usa variables de entorno. Si encuentras un secreto expuesto,
  detente y repórtalo sin copiar su valor.

AL TERMINAR — devuelve el resultado a WAOS
  Ejecuta estos comandos desde la raíz del repositorio de WAOS para que el
  dashboard refleje lo que realmente pasó:

    node "Warsus sas/WAOS/cli.js" emit agent_started ${agent.id} --task ${task.id}
    ${canTest ? `node "Warsus sas/WAOS/cli.js" emit test_passed ${agent.id} --task ${task.id}` : `node "Warsus sas/WAOS/cli.js" emit agent_working ${agent.id} --task ${task.id}`}
    node "Warsus sas/WAOS/cli.js" emit task_completed ${agent.id} --task ${task.id} --detail "resumen del resultado"

  Si algo falla:
    node "Warsus sas/WAOS/cli.js" emit agent_error ${agent.id} --task ${task.id} --detail "qué falló"

  Si quedas bloqueado esperando algo:
    node "Warsus sas/WAOS/cli.js" emit agent_waiting ${agent.id} --task ${task.id} --blocked --detail "qué esperas"
`;

  return { ok: true, text, agent, task };
}

module.exports = { build };
