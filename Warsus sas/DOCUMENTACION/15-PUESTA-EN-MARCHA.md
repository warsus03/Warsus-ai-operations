# 15. Puesta en marcha en tu PC

Esta guía deja WAOS funcionando en Windows con las aplicaciones de Mudarme D'1A
y Cotizaciones SaaS conectadas. Es el único entorno donde los agentes pueden ver
tu código: desde un Codespace en la nube tus carpetas locales no existen.

## 1. Traer el repositorio

**Clónalo fuera de OneDrive.** OneDrive sincronizando una carpeta que contiene
`.git` corrompe repositorios: sube archivos internos de git a medio escribir y
deja el historial inconsistente. Usa una ruta sencilla:

```powershell
mkdir C:\dev
cd C:\dev
git clone https://github.com/warsus03/Warsus-ai-operations.git warsus
cd warsus
git checkout waos/activacion
```

## 2. Requisitos

- **Node.js 18 o superior** — https://nodejs.org
- **Python 3.10 o superior** — https://python.org (marca *Add Python to PATH*)

Comprueba que ambos responden:

```powershell
node --version
python --version
```

No hay dependencias que instalar: WAOS no usa paquetes de terceros.

## 3. Configurar las rutas de tus aplicaciones

Copia el archivo de ejemplo y rellénalo:

```powershell
copy "Warsus sas\config\.env.example" .env
```

Abre `.env` y pon las rutas reales de tus dos aplicaciones:

```
WAOS_MUDARME_APP_PATH=C:\dev\mudarme-d1a
WAOS_COTIZACIONES_APP_PATH=C:\dev\cotizaciones-saas
```

Las líneas que sigan con `#` se ignoran: son placeholders sin rellenar. El `.env`
está en `.gitignore` y nunca se sube.

Verifica que WAOS las ve:

```powershell
npm run waos:connectors
```

Debe decir `connected` y mostrar la rama y el HEAD de cada repositorio. Si dice
`unreachable`, la ruta está mal escrita. Si dice `not-configured`, el `.env` no
se está leyendo.

## 4. Indicar cómo se prueban tus apps

Abre `Warsus sas/WAOS/config/connectors.json` y rellena `testCommand` en cada
conector con el comando real de pruebas de esa aplicación, por ejemplo
`"npm test"` o `"npm run test:ci"`. WAOS no adivina comandos: si lo dejas en
`null`, el briefing le dirá al agente que pregunte antes de suponer uno.

## 5. Comprobar que todo está sano

```powershell
npm run waos:doctor
```

Debe terminar con «Sin problemas bloqueantes». Ejecuta también las pruebas:

```powershell
npm test
```

## 6. Trabajar a diario

```powershell
npm run waos:serve
```

Abre **http://localhost:4300**. El panel solo escucha en tu máquina; no queda
expuesto a la red.

El ciclo de trabajo es:

1. Escribes la tarea del día en el formulario: qué hay que hacer, en qué unidad
   y qué capacidad necesita.
2. WAOS elige el agente adecuado y te explica por qué. Si nadie puede tomarla
   —porque la política de esa unidad lo prohíbe o hace falta aprobación— te lo
   dice en vez de asignarla igualmente.
3. Pulsas **Ver briefing** y **Copiar**.
4. Pegas ese texto en Claude Code. Lleva la identidad del agente, sus límites
   reales, la ruta de tu aplicación y el procedimiento de control de cambios.
5. Al terminar, Claude Code ejecuta los comandos `emit` que vienen al final del
   briefing. Ahí es cuando el dashboard pasa a mostrar actividad real.

Todo esto también funciona por línea de comandos:

```powershell
npm run waos:task -- "Revisar el flujo de login" --unit mudarme-d1a --capability review_code
npm run waos:brief -- T-1
npm run waos:tasks
```

## 7. Qué esperar del dashboard

Un agente sale **OFFLINE** mientras no tenga eventos registrados. Eso significa
que no ha ejecutado nada, no que algo falle. El estado nunca se escribe a mano:
se calcula a partir del log de telemetría.

Los datos de demostración van siempre marcados como **DEMO** y no se suman a los
reales en ningún contador.

## 8. Problemas frecuentes

| Síntoma | Causa |
|---|---|
| `not-configured` en los conectores | Falta el `.env` o la variable sigue con `#` |
| `unreachable` | La ruta existe en el `.env` pero no en el disco |
| «No se encontró Python» | Python no está en el PATH; reinstálalo marcando esa opción |
| El puerto está ocupado | `set WAOS_PORT=4400` y vuelve a arrancar |
| Todos los agentes OFFLINE | Correcto si aún no has cerrado ninguna tarea |
