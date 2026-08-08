# Warsus SAS v1.1

## Centro Inteligente de Operaciones Empresariales

Este repositorio ahora funciona como una base operativa para Warsus SAS con:

- documentación corporativa
- estructura por unidades de negocio
- agentes base
- memoria y conocimiento compartido
- dashboard de agentes
- automatización simple para regenerar el dashboard

## Estructura principal

- DOCUMENTACION/: 13 capítulos de referencia
- COMPANY/: configuración corporativa
- BUSINESSES/: unidades de negocio
- FRAMEWORK/: framework y registro de agentes
- MEMORY/: memoria corporativa y de equipos
- KNOWLEDGE/: mejores prácticas y estándares
- DOCUMENTACION/: guía rápida, onboarding y capítulos de referencia
- WAOS/: motor central de operaciones
- CONFIGS/: configuraciones
- TESTS/: pruebas básicas

## Cómo empezar

1. Revisa la documentación en DOCUMENTACION/.
2. Completa los valores de entorno en Warsus sas/config/.env.example.
3. Ajusta el manifest en Warsus sas/agents/manifest.json.
4. Ejecuta `npm run generate-dashboard`.
5. Revisa el dashboard generado en Warsus sas/agents/dashboard.html.

## Notas

- No agregues secretos reales al repositorio.
- Mantén la documentación actualizada.
- Usa el dashboard como vista general operativa.
