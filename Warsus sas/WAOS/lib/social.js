'use strict';

/**
 * Capa de redes sociales (FASE 9): arquitectura preparada, acceso NO activado.
 *
 * El estado de cada plataforma se calcula, no se declara. Una plataforma solo
 * alcanza nivel de escritura si (1) todas sus variables de entorno están
 * presentes y (2) existe una autorización registrada. Una URL pública no
 * concede nada.
 *
 * Este módulo nunca imprime el valor de una credencial: solo si está presente.
 */

const fs = require('fs');
const paths = require('./paths');

function readConfig() {
  return JSON.parse(fs.readFileSync(paths.SOCIAL_CONFIG, 'utf8'));
}

function evaluatePlatform(platform, config, env = process.env) {
  const missingEnvVars = platform.requiredEnvVars.filter((name) => !env[name] || env[name].trim() === '' || env[name].trim() === '#');
  const credentialsPresent = missingEnvVars.length === 0;
  const authorizationGranted = platform.authorization?.granted === true;
  const publishEnabled = config.policy.publishEnabled === true;

  let accessLevel = 'none';
  const blockers = [];

  if (!credentialsPresent) blockers.push(`faltan credenciales: ${missingEnvVars.join(', ')}`);
  if (!authorizationGranted) blockers.push('sin autorización registrada (authorization.granted = false)');
  if (!publishEnabled) blockers.push('policy.publishEnabled = false a nivel de sistema');

  if (credentialsPresent && authorizationGranted) {
    accessLevel = publishEnabled ? 'write' : 'read';
  }

  return {
    id: platform.id,
    displayName: platform.displayName,
    api: platform.api,
    publicUrl: platform.publicUrl,
    requiredEnvVars: platform.requiredEnvVars,
    // Solo se reporta presencia, jamás el valor.
    credentialsPresent,
    missingEnvVars,
    authorizationGranted,
    accessLevel,
    canRead: accessLevel === 'read' || accessLevel === 'write',
    canPublish: accessLevel === 'write',
    blockers,
    status: accessLevel === 'none' ? 'not-activated' : accessLevel,
  };
}

function listPlatforms(env = process.env) {
  const config = readConfig();
  return config.platforms.map((p) => evaluatePlatform(p, config, env));
}

/** Puerta única de publicación. Devuelve siempre el motivo del rechazo. */
function canPublish(platformId, env = process.env) {
  const platform = listPlatforms(env).find((p) => p.id === platformId);
  if (!platform) return { allowed: false, reason: `Plataforma "${platformId}" no declarada en WAOS/config/social.json.` };
  if (!platform.canPublish) {
    return { allowed: false, reason: `Publicación bloqueada en ${platform.displayName}: ${platform.blockers.join('; ')}.` };
  }
  return { allowed: true, reason: 'Credenciales presentes, autorización concedida y publicación habilitada.' };
}

module.exports = { readConfig, listPlatforms, canPublish, evaluatePlatform };
