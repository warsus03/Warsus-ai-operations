# WAOS — Warsus AI Operations

Sistema operativo corporativo de Warsus SAS. Node.js + Python 3, **sin
dependencias de terceros**. No añadas paquetes sin una razón fuerte.

## Comandos

```bash
npm run waos:serve       # Panel de tareas en http://localhost:4300
npm run waos:status      # Panorama de la organización
npm run waos:doctor      # Salud del sistema + escaneo de secretos
npm test                 # 65 pruebas (Node + Python)
npm run waos:dashboard   # Regenera el HTML estático
```

Ejecuta `npm run waos:doctor` antes de dar por terminado cualquier cambio.

## Arquitectura

```
Warsus sas/
├── WAOS/                    Runtime
│   ├── lib/registry.js      Carga y normaliza los 74 agentes
│   ├── lib/assign.js        Elige quién toma cada tarea
│   ├── lib/briefing.js      Genera el prompt para Claude Code
│   ├── lib/telemetry.js     Log append-only JSONL
│   ├── lib/state.js         Máquina de 6 estados
│   ├── config/              capabilities, permissions, connectors, social
│   └── runtime/             Generado, ignorado por git
├── AGENTES CORPORATIVOS/    46 agentes en 8 departamentos
├── BUSINESSES/              3 unidades, 28 agentes
└── COMPANY/                 Configuración corporativa (fuente de verdad)
```

## Reglas que no se rompen

**El estado se deriva de la telemetría, nunca se declara.** Los 74 JSON de
agente traen `"status": "activo"` escrito a mano; ese campo NO se usa para
calcular estado. Un agente sin eventos está `OFFLINE`.

**Nunca inventes actividad.** No crees eventos, tareas ni métricas que no
correspondan a algo que ocurrió. Los datos de ejemplo se marcan `DEMO` y jamás
se suman a los `REAL`.

**Los permisos se calculan, no se conceden.** Capacidad del rol
(`config/capabilities.json`) cruzada con la política de la unidad
(`config/permissions.json`), con `defaultDecision: deny`. Ningún agente tiene
`write_code` directo. `redes-sociales` no accede a código.

**Nada de secretos en el repositorio.** Solo nombres de variables de entorno.
Si encuentras uno expuesto, detente y repórtalo sin copiar su valor.

**No inventes conexiones.** Un conector solo es `connected` si su ruta resuelve
a un directorio real. Una URL pública no autoriza a escribir en una red social.

## Portabilidad

El proyecto se ejecuta en Windows. Dos trampas ya resueltas, no las reintroduzcas:

- **Los scripts de npm usan comillas dobles escapadas**, no simples: `cmd.exe`
  no interpreta `'...'` y las rutas llevan un espacio (`Warsus sas`).
- **Python se invoca por `scripts/run-python.js`**, nunca como `python3`: en
  Windows el ejecutable se llama `python`.

Hay pruebas que fallan si se rompe cualquiera de las dos.

Las rutas se derivan siempre de `WAOS/lib/paths.js`. No incrustes el literal
`Warsus sas` en ningún archivo.

## Control de cambios

Rama de trabajo, commit de checkpoint, cambio mínimo, `npm test`, revisar el
diff, documentar. No trabajes directamente sobre `main`.

## Contexto adicional

- [INFORME-AUDITORIA.md](INFORME-AUDITORIA.md) — auditoría del 2026-08-08 y por
  qué la estructura es como es.
- [Warsus sas/WAOS/README.md](Warsus%20sas/WAOS/README.md) — runtime en detalle.
- [Warsus sas/DOCUMENTACION/15-PUESTA-EN-MARCHA.md](Warsus%20sas/DOCUMENTACION/15-PUESTA-EN-MARCHA.md) — instalación.
