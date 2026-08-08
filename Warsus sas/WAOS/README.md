# WAOS — Warsus AI Operations

Runtime del sistema operativo corporativo de Warsus SAS. Sin dependencias
externas: solo Node.js y Python 3 de la biblioteca estándar.

## Principio rector

**El estado se deriva de hechos, nunca se declara.** Los 74 archivos JSON de
agente traen `"status": "activo"` escrito a mano; WAOS ignora ese campo para
calcular el estado y usa exclusivamente el log de telemetría. Un agente sin
eventos aparece como `OFFLINE`, y el dashboard explica que es porque no ha
ejecutado nada, no porque algo falle.

## El ciclo de trabajo

WAOS **asigna y registra**; quien ejecuta es Claude Code. El bucle completo:

```
Tarea → WAOS elige agente según capacidades y límites
      → genera el briefing con esos límites
      → lo pegas en Claude Code
      → Claude Code trabaja y emite los eventos de cierre
      → el dashboard muestra actividad real
```

Los agentes **no se ejecutan solos**: son definiciones de rol con permisos, no
procesos autónomos. Lo que WAOS garantiza es que nadie trabaje fuera de sus
límites y que quede registro de lo que pasó de verdad.

## Comandos

```bash
npm run waos:serve        # Panel de tareas en http://localhost:4300
npm run waos:task -- "Revisar el login" --unit mudarme-d1a --capability review_code
npm run waos:brief -- T-1 # Prompt listo para pegar en Claude Code
npm run waos:tasks        # Bandeja de tareas

npm run waos:status       # Panorama de la organización
npm run waos:agents       # Listado de agentes con capacidades y estado
npm run waos:doctor       # Verificación de salud + escaneo de secretos
npm run waos:dashboard    # Snapshot + dashboard HTML estático
npm run waos:selftest     # Ejecuta las pruebas y registra eventos REAL
npm run waos:connectors   # Estado de conexión con las aplicaciones
npm run waos:social       # Estado de las plataformas de redes
npm test                  # Suite completa (Node + Python)

node "Warsus sas/WAOS/cli.js" agent unit.cotizaciones-saas.react-expert-cotizaciones
node "Warsus sas/WAOS/cli.js" agents --unit mudarme-d1a --capability read_code
node "Warsus sas/WAOS/cli.js" emit agent_started <agentId> --task T-100
```

Para ponerlo en marcha en tu PC:
[DOCUMENTACION/15-PUESTA-EN-MARCHA.md](../DOCUMENTACION/15-PUESTA-EN-MARCHA.md).

## Estructura

```
WAOS/
├── cli.js                  Interfaz de línea de comandos
├── server.js               Panel de tareas local (solo 127.0.0.1)
├── selftest.js             Ejecuta las pruebas y emite telemetría REAL
├── waos-core.js            API programática (conserva la original intacta)
├── config/
│   ├── capabilities.json   Matriz departamento × rol → capacidades
│   ├── permissions.json    Límites por unidad de negocio
│   ├── connectors.json     Conexión a los repos de aplicación
│   └── social.json         Instagram, Facebook, TikTok, YouTube
├── schema/
│   ├── agent.json          Modelo normalizado de agente
│   └── events.json         Los 12 tipos de evento y su efecto sobre el estado
├── lib/
│   ├── paths.js            Rutas derivadas + carga de .env
│   ├── registry.js         Carga y normaliza los 74 agentes
│   ├── assign.js           Elige quién toma cada tarea, y explica por qué
│   ├── briefing.js         Genera el prompt para Claude Code
│   ├── telemetry.js        Log append-only JSONL
│   ├── state.js            Máquina de estados
│   ├── connectors.js       Resolución y verificación de repos externos
│   ├── social.js           Puerta de publicación en redes
│   ├── memory.js           Los cuatro niveles de memoria
│   └── snapshot.js         Fotografía que consume el dashboard
└── runtime/                Generado, ignorado por git
    ├── events.jsonl        Telemetría
    └── snapshot.json       Último snapshot
```

## Modelo de permisos

Las capacidades se calculan en dos pasos y ninguno concede nada por defecto:

1. **Capacidad del rol** = `capabilities.byDepartment[dept]` + `grant` − `revoke`.
2. **Política de la unidad** (`permissions.json`) clasifica cada una en
   `allowed`, `requiresApproval` o `denied`. Lo que no aparece en ninguna lista
   queda **denegado** (`defaultDecision: deny`).

Consecuencias verificadas por pruebas:

- Ningún agente tiene `write_code` concedido directamente. Siempre pasa por aprobación.
- Los agentes de `redes-sociales` no pueden leer, escribir ni probar código.
- Solo los expertos Firebase y DevOps declarados alcanzan la capacidad `firebase`.
- El nivel corporativo revisa y define estándares, pero no escribe código de las unidades.

Para consultar una decisión concreta:

```js
const waos = require('./Warsus sas/WAOS/waos-core.js');
waos.authorize('unit.mudarme-d1a.react-expert-mudarme', 'write_code');
// { allowed: false, requiresApproval: true, reason: '"write_code" exige aprobación previa…' }
```

## Telemetría

Los 12 tipos de evento están en `schema/events.json`. Cada línea de
`runtime/events.jsonl` es un objeto con `seq`, `ts`, `type`, `agentId`, `unit`,
`taskId`, `mode` y `payload`.

`mode` es `REAL` o `DEMO` y **nunca se suman**. `npm run waos:purge-demo`
elimina los DEMO y conserva los REAL.

Un `emit` con un `agentId` que no existe en el registro se rechaza: no se
registran eventos de agentes inventados.

## Conectar una aplicación

Las apps de Mudarme D'1A y Cotizaciones SaaS viven fuera de este repositorio.
Para conectarlas:

```bash
export WAOS_MUDARME_APP_PATH=/ruta/al/repo/mudarme
export WAOS_COTIZACIONES_APP_PATH=/ruta/al/repo/cotizaciones
npm run waos:connectors
```

WAOS solo declara un conector como `connected` si la ruta resuelve a un
directorio real. Si no existe, informa `unreachable`; si no hay ruta,
`not-configured`. Nunca finge una conexión.

`apply_changes` está marcado como `requires-approval` en ambos conectores y
`deploy` está deshabilitado.

## Redes sociales

Las cuatro plataformas están declaradas pero **ninguna está activada**. Una
plataforma solo alcanza nivel de escritura si:

1. todas sus variables de entorno están presentes,
2. `authorization.granted` es `true`, y
3. `policy.publishEnabled` es `true`.

Una URL pública no concede nada. El módulo reporta si una credencial está
presente, nunca su valor.
