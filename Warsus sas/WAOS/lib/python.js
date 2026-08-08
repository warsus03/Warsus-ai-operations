'use strict';

/**
 * Resolución del intérprete de Python.
 *
 * En Linux y macOS el ejecutable es `python3`; en Windows la instalación
 * oficial solo deja `python`. Codificar cualquiera de los dos en los scripts de
 * npm rompe el proyecto en la mitad de los sistemas, así que se resuelve en
 * tiempo de ejecución y se cachea.
 */

const { spawnSync } = require('child_process');

const CANDIDATES = ['python3', 'python'];

let cached;

function resolvePython({ force = false } = {}) {
  if (!force && cached !== undefined) return cached;

  for (const candidate of CANDIDATES) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    // En Windows, `python` sin instalar abre la Microsoft Store y devuelve 9009.
    if (probe.status === 0 && /Python 3/.test(`${probe.stdout}${probe.stderr}`)) {
      cached = candidate;
      return cached;
    }
  }

  cached = null;
  return cached;
}

const NOT_FOUND_MESSAGE =
  'No se encontró Python 3. Se probó "python3" y "python". Instálalo desde python.org ' +
  'y marca la opción "Add Python to PATH" durante la instalación.';

/** Ejecuta Python heredando la consola. Devuelve el código de salida. */
function runPython(args, options = {}) {
  const python = resolvePython();
  if (!python) {
    console.error(NOT_FOUND_MESSAGE);
    return 1;
  }
  const result = spawnSync(python, args, { stdio: 'inherit', ...options });
  return result.status === null ? 1 : result.status;
}

module.exports = { resolvePython, runPython, NOT_FOUND_MESSAGE, CANDIDATES };
