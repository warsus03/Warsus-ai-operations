# Informe de auditoría y activación de WAOS

**Fecha:** 2026-08-08 · **Rama:** `waos/activacion` · **Base auditada:** commit `ecc81b1`

Documento de referencia de la auditoría previa a la activación. Registra el
estado encontrado y las decisiones tomadas, para que cualquier consolidación
futura se apoye en hechos y no en suposiciones.

---

## 1. Estado encontrado

Dos capas superpuestas que no se conocían entre sí:

| Capa | Contenido | Conexión con la ejecución |
|---|---|---|
| Raíz | `.agent.md`, `agentes/*/.agent.md`, `scripts/` | Prompts de Copilot, no ejecutables |
| `Warsus sas/` | 114 JSON, 43 MD, 2 JS, 2 HTML | El 90 % sin ningún lector |

Ningún archivo superaba 4 KB. Los dos dashboards leían 2 archivos de 114.

## 2. Agentes

| Origen | Cantidad |
|---|---|
| `AGENTES CORPORATIVOS/**` (8 departamentos) | 46 |
| `BUSINESSES/*/agents/**` | 28 únicos (+10 duplicados) |
| **Total normalizado por WAOS** | **74** |

Los 74 compartían el mismo esquema plano de 6 claves (`name`, `role`,
`department`, `status`, `description`, `business`). No existía `id`, `tools`,
`permissions`, `capabilities`, `authority`, `unit`, `currentTask` ni
`lastActivity`: eran etiquetas descriptivas, no agentes con capacidades.

## 3. Duplicados y decisiones

| # | Hallazgo | Decisión | Estado |
|---|---|---|---|
| D1 | `BUSINESSES/Mudarme-D-1A/` idéntica byte a byte a `mudarme-d1a/` (16 archivos, MD5 verificado) | Eliminar la primera; `mudarme-d1a` es la referenciada por la configuración | Aplicado |
| D2 | `agents/` vs `AGENTS/` — difieren solo en mayúsculas | `AGENTS/` → `FRAMEWORK/` | Aplicado |
| D3 | `docs/` vs `DOCS/` — difieren solo en mayúsculas | `DOCS/` fusionada en `DOCUMENTACION/` | Aplicado |
| D4 | `COMPANY/` vs `EMPRESA WARSUS/` con CEO contradictorio | `COMPANY/company-config.json` marcada `sourceOfTruth: true`, CEO unificado a "Warsus" | Aplicado |
| D5 | `config/.env.example` vs `CONFIGS/environment.json` | Sin consolidar; ninguna rompe nada hoy | Pendiente |
| D6 | `GUIA-IMPLEMENTACION.md` vs `docs/implementacion-guia.md` | Sin consolidar; contenido casi idéntico | Pendiente |
| D7 | Agentes corporativos vs de unidad con roles equivalentes | **No es duplicación.** Es el patrón correcto: corporativo define estándar, unidad ejecuta | Formalizado como herencia |

**D2 y D3 eran el riesgo más serio del repositorio:** en Windows y macOS, dos
carpetas que difieren solo en mayúsculas colisionan al clonar. Con `Warsus sas`
sincronizada en OneDrive/Windows, el checkout se habría corrompido.

## 4. Seguridad

Escaneo sobre todo el árbol (`AIza…`, `sk-…`, `ghp_…`, `AKIA…`, JWT `eyJ…`,
`BEGIN PRIVATE KEY`, service accounts, bearer tokens):

**Cero secretos expuestos.** `config/.env.example` solo contiene placeholders.
`.gitignore` ya cubría `.env`, `*.pem`, `*.key`, `*.p12`. No hubo nada que
migrar.

El escaneo quedó automatizado: `npm run waos:doctor` lo ejecuta y falla si
encuentra algo, y una prueba lo verifica en cada `npm test`.

## 5. Riesgos detectados y su tratamiento

| Riesgo | Tratamiento |
|---|---|
| R1 — El código de las apps no existe en el workspace | Conectores configurables por variable de entorno. Estado real `not-configured`; WAOS no finge la conexión |
| R2 — Colisión de mayúsculas en Windows/macOS | Resuelto con `git mv` |
| R3 — CEO contradictorio entre dos configuraciones | `COMPANY/` designada fuente de verdad |
| R4 — Actividad simulada (`activeAgents: 46` sin telemetría) | Estado derivado solo de eventos. `board-data.json` etiquetado `DEMO` con banner visible |
| R5 — Literal `'Warsus sas'` incrustado en los scripts | `WAOS/lib/paths.js` deriva todas las rutas |
| R6 — Test discovery del IDE apuntando a una carpeta sin tests | `.vscode/settings.json` corregido a `./tests` |
| R7 — `__pycache__` sin ignorar | Añadido a `.gitignore` junto con `runtime/` |
| R8 — `agent-factory.js` sin validación y nunca invocado | Documentado; sin uso en producción, no se toca |

## 6. Lo que se construyó

- **Registro** que carga los 74 agentes y les asigna ID, unidad, autoridad, capacidades y colaboradores sin modificar los archivos de origen.
- **Modelo de permisos en dos pasos** con `defaultDecision: deny`.
- **Telemetría** append-only con los 12 tipos de evento pedidos.
- **Máquina de estados** de 6 estados derivada solo de eventos, con detección de agentes ACTIVE obsoletos.
- **Dashboard organizacional** que sustituye al listado plano de 3 agentes.
- **Conectores** a las apps y **arquitectura de redes** para las 4 plataformas, ambos inactivos y honestos sobre su estado.
- **41 pruebas** (32 Node + 9 Python).

## 7. Lo que queda pendiente

1. **Conectar las apps** — falta la ruta de los repos de Mudarme D'1A y Cotizaciones SaaS. Hoy viven en el equipo local (Windows/OneDrive) y no son alcanzables desde Codespaces. Una vez conectados, falta rellenar `testCommand` en `WAOS/config/connectors.json`.
2. **Instrumentar a los agentes** — la telemetría existe y funciona, pero ningún agente la emite todavía porque ningún agente ejecuta trabajo real aún. La única fuente de eventos REAL hoy es `npm run waos:selftest`.
3. **Consolidar D5 y D6** — duplicados menores, sin riesgo.
4. **`EMPRESA WARSUS/`** — conservada como histórico; decidir si se archiva.
5. **Redes sociales** — activación pendiente de credenciales y autorización explícita.
