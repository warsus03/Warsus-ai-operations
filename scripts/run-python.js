#!/usr/bin/env node
'use strict';

/**
 * Envoltorio para invocar Python desde los scripts de npm.
 *
 * Los scripts no pueden escribir "python3" directamente: en Windows ese
 * ejecutable no existe. Este envoltorio resuelve el nombre correcto y reenvía
 * los argumentos tal cual.
 *
 *   node scripts/run-python.js -m unittest discover -s "Warsus sas/tests" -v
 */

const path = require('path');
const { runPython } = require(path.join(__dirname, '..', 'Warsus sas', 'WAOS', 'lib', 'python.js'));

process.exitCode = runPython(process.argv.slice(2), { cwd: path.resolve(__dirname, '..') });
