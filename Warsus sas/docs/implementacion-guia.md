# Guía de implementación fusionada

## Propósito
Esta carpeta debe funcionar como un centro operativo para Warsus SAS, con una estructura clara, documentación base, configuración segura y un dashboard simple para ver los agentes del proyecto.

## Componentes incluidos
- Documentación principal de la carpeta.
- Guía de configuración y variables de entorno.
- Ejemplo de archivo .env para credenciales.
- Manifesto de agentes con roles y estados.
- Script de generación de dashboard para visualizar agentes.
- Pruebas básicas para validar la generación del dashboard.

## Flujo recomendado
1. Completa el archivo de variables de entorno con valores reales.
2. Ajusta el manifest de agentes con roles, estados y prioridades.
3. Ejecuta el script de generación del dashboard.
4. Revisa el archivo HTML resultante y usa esa vista como panel operativo.

## Automatización
- El dashboard se genera a partir de un archivo JSON de definición de agentes.
- Si cambias el manifest, puedes regenerar el dashboard con el script.

## Pendientes por definir
- Tecnologías exactas del proyecto.
- Servicios reales a integrar.
- URLs y credenciales definitivas.
- Reglas de despliegue y mantenimiento.

## Nota importante
No subas secretos reales al repositorio. Usa solo archivos de ejemplo o variables locales.
