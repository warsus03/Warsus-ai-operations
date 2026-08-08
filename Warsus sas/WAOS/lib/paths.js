'use strict';

/**
 * Resolución central de rutas.
 *
 * Motivo: los scripts previos incrustaban el literal "Warsus sas" (con espacio),
 * de modo que renombrar la carpeta los rompía en silencio. Aquí todas las rutas
 * se derivan de la ubicación de este archivo.
 */

const fs = require('fs');
const path = require('path');

const WAOS_DIR = path.resolve(__dirname, '..');
const COMPANY_ROOT = path.resolve(WAOS_DIR, '..');
const REPO_ROOT = path.resolve(COMPANY_ROOT, '..');

/**
 * Carga el .env de la raíz en process.env.
 *
 * Parser propio en lugar de una dependencia: solo necesitamos KEY=VALOR. Nunca
 * pisa una variable ya definida en el entorno, para que la línea de comandos
 * siga ganando al archivo. Los valores "#" del .env.example se ignoran, porque
 * son placeholders sin rellenar y una ruta "#" solo produciría un conector
 * roto con un mensaje confuso.
 */
function loadEnvFile(file = path.join(REPO_ROOT, '.env'), env = process.env) {
  if (!fs.existsSync(file)) return { loaded: false, keys: [] };

  const keys = [];
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    const separator = line.indexOf('=');
    if (separator === -1) continue;

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);

    if (!key || value === '' || value === '#') continue;
    if (env[key] !== undefined) continue;

    env[key] = value;
    keys.push(key);
  }
  return { loaded: true, keys };
}

module.exports = {
  loadEnvFile,
  REPO_ROOT,
  COMPANY_ROOT,
  WAOS_DIR,
  RUNTIME_DIR: path.join(WAOS_DIR, 'runtime'),
  EVENTS_LOG: path.join(WAOS_DIR, 'runtime', 'events.jsonl'),
  SNAPSHOT: path.join(WAOS_DIR, 'runtime', 'snapshot.json'),

  COMPANY_CONFIG: path.join(COMPANY_ROOT, 'COMPANY', 'company-config.json'),
  CORPORATE_AGENTS_DIR: path.join(COMPANY_ROOT, 'AGENTES CORPORATIVOS'),
  BUSINESSES_DIR: path.join(COMPANY_ROOT, 'BUSINESSES'),
  FRAMEWORK_DIR: path.join(COMPANY_ROOT, 'FRAMEWORK'),

  CORPORATE_MEMORY_DIR: path.join(COMPANY_ROOT, 'MEMORY', 'corporate-memory'),
  TEAM_MEMORY_DIR: path.join(COMPANY_ROOT, 'MEMORY', 'team-memory'),
  INDIVIDUAL_MEMORY_DIR: path.join(COMPANY_ROOT, 'MEMORY', 'individual-memory'),

  CAPABILITIES_CONFIG: path.join(WAOS_DIR, 'config', 'capabilities.json'),
  PERMISSIONS_CONFIG: path.join(WAOS_DIR, 'config', 'permissions.json'),
  CONNECTORS_CONFIG: path.join(WAOS_DIR, 'config', 'connectors.json'),
  SOCIAL_CONFIG: path.join(WAOS_DIR, 'config', 'social.json'),
  EVENTS_SCHEMA: path.join(WAOS_DIR, 'schema', 'events.json'),
  AGENT_SCHEMA: path.join(WAOS_DIR, 'schema', 'agent.json'),

  DASHBOARD_HTML: path.join(COMPANY_ROOT, 'agents', 'dashboard.html'),
  LEGACY_MANIFEST: path.join(COMPANY_ROOT, 'agents', 'manifest.json'),
  LEGACY_BOARD_DATA: path.join(COMPANY_ROOT, 'agents', 'board-data.json'),
};
