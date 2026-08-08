# Log de decisiones

## 2026-08-02
- Se organiza la carpeta Warsus SAS como un centro operativo modular.
- Se incorpora documentación base y un dashboard inicial.
- Se deja un archivo de ejemplo para variables de entorno y secretos.

## 2026-08-08 — Auditoría y activación de WAOS

Decisiones tomadas tras auditar el workspace completo (informe en
`INFORME-AUDITORIA.md`):

- `COMPANY/` queda designada **fuente de verdad** corporativa (`sourceOfTruth: true`).
  Se unifica el CEO a "Warsus"; `EMPRESA WARSUS/` pasa a ser histórico.
- Se elimina `BUSINESSES/Mudarme-D-1A/`, copia byte a byte de `mudarme-d1a/`.
- Se renombra `AGENTS/` a `FRAMEWORK/` y se fusiona `DOCS/` en `DOCUMENTACION/`:
  ambos pares difieren solo en mayúsculas y corrompen el checkout en Windows/macOS.
- El estado de un agente se deriva **exclusivamente** de la telemetría. El campo
  `"status": "activo"` de los archivos JSON se conserva como declaración de
  intención pero no se usa para calcular estado.
- `board-data.json` y `executive-board.html` quedan etiquetados como DEMO con
  banner visible. El panel con datos reales es `agents/dashboard.html`.
- Ningún agente recibe `write_code` de forma directa: siempre requiere aprobación
  de un director. La unidad `redes-sociales` no accede a código en ninguna forma.
- Las cuatro plataformas de redes quedan declaradas pero no activadas. Una URL
  pública no constituye autorización de escritura.
