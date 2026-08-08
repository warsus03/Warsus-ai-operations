'use strict';

/**
 * Conectores a los repositorios de aplicación (Mudarme D'1A, Cotizaciones SaaS).
 *
 * Principio: un conector solo se declara "connected" si su ruta resuelve a un
 * directorio que existe de verdad en este sistema de archivos. No se infiere,
 * no se clona nada y no se inventa un repositorio que no está.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const paths = require('./paths');

function readConfig() {
  return JSON.parse(fs.readFileSync(paths.CONNECTORS_CONFIG, 'utf8'));
}

function resolvePath(connector, env = process.env) {
  const fromEnv = connector.pathEnvVar ? env[connector.pathEnvVar] : undefined;
  const resolved = fromEnv || connector.path || null;
  return {
    resolved,
    origin: fromEnv ? `variable de entorno ${connector.pathEnvVar}` : connector.path ? 'campo path de connectors.json' : null,
  };
}

/** Estado git del repo conectado. Solo lectura; nunca modifica el repositorio. */
function inspectGit(repoPath) {
  const git = (args) => execFileSync('git', ['-C', repoPath, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    return {
      isRepo: true,
      branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
      head: git(['rev-parse', '--short', 'HEAD']),
      dirty: git(['status', '--porcelain']).length > 0,
    };
  } catch {
    return { isRepo: false, branch: null, head: null, dirty: null };
  }
}

function evaluate(connector, env = process.env) {
  const { resolved, origin } = resolvePath(connector, env);

  if (!resolved) {
    return {
      ...connector,
      resolvedPath: null,
      pathOrigin: null,
      status: 'not-configured',
      reachable: false,
      git: null,
      message: `Sin ruta configurada. Define ${connector.pathEnvVar} o el campo "path" en WAOS/config/connectors.json.`,
    };
  }

  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    return {
      ...connector,
      resolvedPath: resolved,
      pathOrigin: origin,
      status: 'unreachable',
      reachable: false,
      git: null,
      message: `La ruta configurada no existe o no es un directorio en este sistema: ${resolved}`,
    };
  }

  const git = inspectGit(resolved);
  return {
    ...connector,
    resolvedPath: resolved,
    pathOrigin: origin,
    status: git.isRepo ? 'connected' : 'connected-no-git',
    reachable: true,
    git,
    message: git.isRepo
      ? `Conectado a ${resolved} (rama ${git.branch}, HEAD ${git.head}${git.dirty ? ', con cambios sin confirmar' : ''}).`
      : `Directorio accesible en ${resolved}, pero no es un repositorio git: el control de cambios no puede aplicarse.`,
  };
}

function listConnectors(env = process.env) {
  const config = readConfig();
  return config.connectors.map((c) => evaluate(c, env));
}

function getConnectorForUnit(unit, env = process.env) {
  return listConnectors(env).find((c) => c.unit === unit) || null;
}

/**
 * Comprueba si una operación puede ejecutarse sobre la app de una unidad.
 * Devuelve siempre una razón: nada se autoriza sin explicación.
 */
function canOperate(unit, operation, env = process.env) {
  const connector = getConnectorForUnit(unit, env);
  if (!connector) {
    return { allowed: false, reason: `La unidad "${unit}" no tiene conector de aplicación declarado.` };
  }
  if (!connector.reachable) {
    return { allowed: false, reason: connector.message, connector: connector.id };
  }
  const value = connector.operations?.[operation];
  if (value === true) return { allowed: true, reason: 'Operación permitida por el conector.', connector: connector.id };
  if (value === 'requires-approval') {
    return { allowed: false, requiresApproval: true, reason: `"${operation}" exige aprobación explícita de un director.`, connector: connector.id };
  }
  return { allowed: false, reason: `"${operation}" no está habilitada para este conector.`, connector: connector.id };
}

module.exports = { readConfig, listConnectors, getConnectorForUnit, canOperate, evaluate, resolvePath };
