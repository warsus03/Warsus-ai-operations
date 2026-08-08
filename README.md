# Warsus-ai-operations

Repositorio de **WAOS — Warsus AI Operations**, el sistema operativo corporativo
de Warsus SAS, y de los agentes personalizados de operaciones.

## Empezar

```bash
npm run waos:status       # ¿Qué está haciendo mi equipo ahora?
npm run waos:dashboard    # Genera Warsus sas/agents/dashboard.html
npm run waos:doctor       # Verificación de salud y escaneo de secretos
npm test                  # 41 pruebas (Node + Python)
```

No hay dependencias que instalar: solo Node.js y Python 3.

## Qué hay aquí

| Ruta | Contenido |
|---|---|
| [Warsus sas/WAOS/](Warsus%20sas/WAOS/) | Runtime: registro, permisos, telemetría, estados, conectores |
| [Warsus sas/AGENTES CORPORATIVOS/](Warsus%20sas/AGENTES%20CORPORATIVOS/) | 46 agentes en 8 departamentos |
| [Warsus sas/BUSINESSES/](Warsus%20sas/BUSINESSES/) | 3 unidades de negocio con 28 agentes |
| [Warsus sas/COMPANY/](Warsus%20sas/COMPANY/) | Configuración corporativa (fuente de verdad) |
| [Warsus sas/MEMORY/](Warsus%20sas/MEMORY/) | Memoria corporativa, de equipo e individual |
| [Warsus sas/agents/dashboard.html](Warsus%20sas/agents/dashboard.html) | Dashboard organizacional |
| [INFORME-AUDITORIA.md](INFORME-AUDITORIA.md) | Auditoría del 2026-08-08 y decisiones tomadas |
| [agentes/](agentes/) | Agentes de prompt para Copilot Chat (operaciones, automatización, documentación) |

Documentación completa del runtime en [Warsus sas/WAOS/README.md](Warsus%20sas/WAOS/README.md).

## Cómo leer el dashboard

Un agente aparece como **OFFLINE** cuando no tiene eventos de telemetría
registrados. Eso significa que no ha ejecutado nada, no que el sistema falle.

El estado nunca se declara a mano: se deriva del log de eventos. Los datos de
demostración van siempre etiquetados como **DEMO** y no se suman a los reales.

## Estado actual

- Registro operativo con los 74 agentes, sus capacidades y sus límites por unidad.
- Telemetría funcionando (`npm run waos:selftest` produce eventos reales).
- Conexión con las aplicaciones de Mudarme D'1A y Cotizaciones SaaS: **preparada,
  pendiente de configurar la ruta de cada repositorio**.
- Redes sociales (Instagram, Facebook, TikTok, YouTube): **declaradas, no activadas**.
