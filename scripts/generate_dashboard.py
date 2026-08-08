"""Generador del dashboard de Warsus SAS.

Sustituye el contenido de ``Warsus sas/agents/dashboard.html`` (no crea un
dashboard paralelo). Acepta dos formatos de entrada:

* **snapshot WAOS** — el JSON que produce ``node "Warsus sas/WAOS/cli.js"
  snapshot``. Se reconoce por la clave ``organization`` y genera el dashboard
  organizacional completo.
* **manifest heredado** — el formato antiguo ``{project, agents:[...]}``. Se
  sigue soportando con el mismo resultado que antes para no romper a nadie que
  dependiera de él.

Sobre el color: los seis estados usan la paleta de estado reservada, que no
supera las comprobaciones de daltonismo como paleta categórica (ACTIVE frente a
ERROR quedan a ΔE 4.1 en deuteranopía). Por eso ningún estado se comunica solo
con color: siempre lleva glifo, etiqueta y número, y existe una vista de tabla.
"""

import json
from html import escape
from pathlib import Path

# Paleta de estado reservada + dos tintas neutras. Fija en ambos modos.
STATE_STYLE = {
    "ACTIVE": {"glyph": "●", "color": "var(--status-good)", "label": "Trabajando"},
    "AVAILABLE": {"glyph": "○", "color": "var(--text-secondary)", "label": "Disponible"},
    "WAITING": {"glyph": "◐", "color": "var(--status-warning)", "label": "En espera"},
    "BLOCKED": {"glyph": "▮", "color": "var(--status-serious)", "label": "Bloqueado"},
    "ERROR": {"glyph": "✕", "color": "var(--status-critical)", "label": "Error"},
    "OFFLINE": {"glyph": "·", "color": "var(--text-muted)", "label": "Sin actividad"},
}

STATE_ORDER = ["ACTIVE", "WAITING", "BLOCKED", "ERROR", "AVAILABLE", "OFFLINE"]

CSS = """
:root {
  color-scheme: light;
  --surface-1: #fcfcfb;
  --page: #f9f9f7;
  --text-primary: #0b0b0b;
  --text-secondary: #52514e;
  --text-muted: #898781;
  --gridline: #e1e0d9;
  --baseline: #c3c2b7;
  --border: rgba(11,11,11,0.10);
  --accent: #2a78d6;
  --status-good: #0ca30c;
  --status-warning: #fab219;
  --status-serious: #ec835a;
  --status-critical: #d03b3b;
}
@media (prefers-color-scheme: dark) {
  :root:where(:not([data-theme="light"])) {
    color-scheme: dark;
    --surface-1: #1a1a19;
    --page: #0d0d0d;
    --text-primary: #ffffff;
    --text-secondary: #c3c2b7;
    --text-muted: #898781;
    --gridline: #2c2c2a;
    --baseline: #383835;
    --border: rgba(255,255,255,0.10);
    --accent: #3987e5;
  }
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --surface-1: #1a1a19;
  --page: #0d0d0d;
  --text-primary: #ffffff;
  --text-secondary: #c3c2b7;
  --text-muted: #898781;
  --gridline: #2c2c2a;
  --baseline: #383835;
  --border: rgba(255,255,255,0.10);
  --accent: #3987e5;
}

* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--page);
  color: var(--text-primary);
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 14px;
  line-height: 1.5;
}
main { max-width: 1280px; margin: 0 auto; padding: 24px 20px 64px; }
h1 { font-size: 22px; margin: 0 0 2px; }
h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em;
     color: var(--text-secondary); margin: 28px 0 10px; font-weight: 600; }
h3 { font-size: 15px; margin: 0 0 4px; }
p  { margin: 0; }
.sub { color: var(--text-secondary); font-size: 13px; }
.mono { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 12px; }

.topbar { display: flex; justify-content: space-between; align-items: flex-start;
          gap: 16px; flex-wrap: wrap; }
button { font: inherit; cursor: pointer; border-radius: 8px;
         border: 1px solid var(--border); background: var(--surface-1);
         color: var(--text-primary); padding: 6px 12px; }
button:hover { border-color: var(--baseline); }

.banner { margin-top: 16px; padding: 12px 14px; border-radius: 10px;
          border: 1px solid var(--border); background: var(--surface-1);
          display: flex; gap: 10px; align-items: flex-start; }
.banner.warn { border-left: 3px solid var(--status-warning); }
.banner.ok   { border-left: 3px solid var(--status-good); }

.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
         gap: 10px; margin-top: 12px; }
.tile { background: var(--surface-1); border: 1px solid var(--border);
        border-radius: 10px; padding: 12px 14px; }
.tile .value { font-size: 26px; font-weight: 600; letter-spacing: -0.01em; }
.tile .label { font-size: 12px; color: var(--text-secondary); }

.legend { display: flex; flex-wrap: wrap; gap: 14px; margin: 10px 0 0;
          padding: 10px 14px; background: var(--surface-1);
          border: 1px solid var(--border); border-radius: 10px; }
.legend-item { display: flex; align-items: center; gap: 6px; font-size: 12.5px;
               color: var(--text-secondary); }
.glyph { font-size: 13px; line-height: 1; }

.layout { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
          gap: 16px; align-items: start; }
@media (max-width: 940px) { .layout { grid-template-columns: 1fr; } }

.node { background: var(--surface-1); border: 1px solid var(--border);
        border-radius: 12px; padding: 14px 16px; margin-bottom: 10px; }
.node.root { border-left: 3px solid var(--accent); }
.node-head { display: flex; justify-content: space-between; align-items: baseline;
             gap: 12px; flex-wrap: wrap; }
.chip { font-size: 11px; padding: 2px 8px; border-radius: 999px;
        border: 1px solid var(--border); color: var(--text-secondary);
        white-space: nowrap; }
.chip.live { border-color: var(--status-good); color: var(--status-good); }
.chip.off  { border-color: var(--baseline); }
.chip.warn { border-color: var(--status-warning); }

.states { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 8px;
          padding-top: 8px; border-top: 1px solid var(--gridline); }
.state-count { display: flex; align-items: center; gap: 5px; font-size: 12.5px;
               color: var(--text-secondary); }
.state-count b { color: var(--text-primary); font-variant-numeric: tabular-nums; }

details { margin-top: 8px; }
summary { cursor: pointer; font-size: 12.5px; color: var(--text-secondary);
          padding: 3px 0; }
summary:hover { color: var(--text-primary); }

.agent-row { display: flex; align-items: center; gap: 8px; width: 100%;
             text-align: left; padding: 5px 8px; border: 1px solid transparent;
             border-radius: 7px; background: none; font-size: 13px; }
.agent-row:hover { background: var(--page); border-color: var(--border); }
.agent-row[aria-current="true"] { border-color: var(--accent); background: var(--page); }
.agent-row .role { color: var(--text-secondary); font-size: 12px; margin-left: auto;
                   text-align: right; }

#detail { position: sticky; top: 16px; background: var(--surface-1);
          border: 1px solid var(--border); border-radius: 12px; padding: 16px 18px; }
.kv { display: grid; grid-template-columns: 130px 1fr; gap: 4px 10px;
      font-size: 13px; margin-top: 10px; }
.kv dt { color: var(--text-secondary); }
.kv dd { margin: 0; }
.pill { display: inline-block; font-size: 11.5px; padding: 2px 8px; margin: 2px 4px 2px 0;
        border-radius: 6px; border: 1px solid var(--border); color: var(--text-secondary); }
.pill.grant { border-color: var(--status-good); color: var(--status-good); }
.pill.approve { border-color: var(--status-warning); }
.pill.deny { border-color: var(--baseline); text-decoration: line-through; }

table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--gridline); }
th { color: var(--text-secondary); font-weight: 600; }
td.num { font-variant-numeric: tabular-nums; }
.hidden { display: none; }

.issue { font-size: 12.5px; color: var(--text-secondary); padding: 4px 0;
         border-bottom: 1px solid var(--gridline); }
footer { margin-top: 32px; padding-top: 14px; border-top: 1px solid var(--gridline);
         font-size: 12px; color: var(--text-muted); }

/* Bandeja de tareas */
.task-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 320px);
             gap: 16px; align-items: start; }
@media (max-width: 940px) { .task-grid { grid-template-columns: 1fr; } }
.task { background: var(--surface-1); border: 1px solid var(--border);
        border-radius: 10px; padding: 12px 14px; margin-bottom: 8px; }
.task.closed { opacity: 0.62; }
.task-head { display: flex; justify-content: space-between; gap: 10px;
             align-items: baseline; flex-wrap: wrap; }
.task-title { font-weight: 600; }
.task-meta { font-size: 12.5px; color: var(--text-secondary); margin-top: 3px; }
.task-actions { margin-top: 8px; display: flex; gap: 8px; flex-wrap: wrap; }
.task-actions button { font-size: 12.5px; padding: 4px 10px; }
form.newtask { background: var(--surface-1); border: 1px solid var(--border);
               border-radius: 12px; padding: 14px 16px; }
form.newtask label { display: block; font-size: 12.5px; color: var(--text-secondary);
                     margin: 10px 0 3px; }
form.newtask input, form.newtask select {
  width: 100%; font: inherit; padding: 7px 9px; border-radius: 8px;
  border: 1px solid var(--baseline); background: var(--page);
  color: var(--text-primary);
}
form.newtask button[type="submit"] { margin-top: 12px; width: 100%; padding: 9px;
  border-color: var(--accent); color: var(--accent); font-weight: 600; }
.flash { padding: 10px 14px; border-radius: 10px; margin-top: 12px;
         border: 1px solid var(--border); background: var(--surface-1); }
.flash.ok { border-left: 3px solid var(--status-good); }
.flash.bad { border-left: 3px solid var(--status-critical); }
dialog { border: 1px solid var(--border); border-radius: 12px; padding: 0;
         background: var(--surface-1); color: var(--text-primary);
         max-width: 780px; width: 92vw; }
dialog header { display: flex; justify-content: space-between; align-items: center;
                padding: 12px 16px; border-bottom: 1px solid var(--gridline); }
dialog pre { margin: 0; padding: 16px; max-height: 60vh; overflow: auto;
             font-size: 12px; line-height: 1.5; white-space: pre-wrap; }
dialog::backdrop { background: rgba(0,0,0,0.45); }
"""


def _state_counts_html(states):
    parts = []
    for name in STATE_ORDER:
        count = states.get(name, 0)
        if count == 0:
            continue
        style = STATE_STYLE[name]
        parts.append(
            f'<span class="state-count">'
            f'<span class="glyph" style="color:{style["color"]}" aria-hidden="true">{style["glyph"]}</span>'
            f'{escape(style["label"])} <b>{count}</b></span>'
        )
    if not parts:
        parts.append('<span class="state-count">Sin agentes</span>')
    return f'<div class="states">{"".join(parts)}</div>'


def _department_html(departments, agents_by_id):
    blocks = []
    for dept in departments:
        rows = []
        for agent_id in dept["agents"]:
            agent = agents_by_id.get(agent_id)
            if not agent:
                continue
            style = STATE_STYLE[agent["state"]]
            rows.append(
                f'<button class="agent-row" data-agent="{escape(agent_id)}">'
                f'<span class="glyph" style="color:{style["color"]}" aria-hidden="true">{style["glyph"]}</span>'
                f'<span>{escape(agent["role"])}</span>'
                f'<span class="role">{escape(style["label"])}</span></button>'
            )
        blocks.append(
            f'<details><summary>{escape(dept["name"])} · {len(dept["agents"])} agentes</summary>'
            f'{"".join(rows)}</details>'
        )
    return "".join(blocks)


def _age(iso_timestamp):
    """Antigüedad legible, calculada en el navegador para no congelarla en el HTML."""
    return f'<span class="age" data-since="{escape(iso_timestamp)}">…</span>'


def _tasks_html(data, agents_by_id):
    tasks = sorted(data.get("tasks", []), key=lambda t: t["startedAt"], reverse=True)
    if not tasks:
        return '<p class="sub">Todavía no hay tareas. Crea la primera con el formulario.</p>'

    blocks = []
    for task in tasks:
        agent = agents_by_id.get(task.get("assignedTo") or "")
        agent_label = agent["role"] if agent else (task.get("assignedTo") or "sin asignar")
        style = STATE_STYLE[agent["state"]] if agent else None

        state_html = (
            f'<span class="glyph" style="color:{style["color"]}" aria-hidden="true">{style["glyph"]}</span>'
            f' {escape(style["label"])}'
            if style
            else '<span class="sub">sin estado</span>'
        )

        mode_chip = "" if task["mode"] == "REAL" else '<span class="chip warn">DEMO</span>'
        actions = (
            f'<button data-briefing="{escape(task["id"])}">Ver briefing</button>'
            f'<form method="post" action="/api/tasks/{escape(task["id"])}/complete" style="display:inline">'
            f'<button type="submit">Marcar cerrada</button></form>'
            if data.get("serverMode") and not task["completed"]
            else (
                f'<button data-briefing="{escape(task["id"])}">Ver briefing</button>'
                if data.get("serverMode")
                else ""
            )
        )

        blocks.append(
            f'<article class="task {"closed" if task["completed"] else ""}">'
            f'<div class="task-head">'
            f'<span class="task-title">{escape(task["title"] or task["id"])}</span>'
            f'<span class="chip">{escape(task["status"])}</span>{mode_chip}</div>'
            f'<div class="task-meta"><span class="mono">{escape(task["id"])}</span> · '
            f'{escape(agent_label)} · {state_html} · '
            f'{escape(task.get("capability") or "sin capacidad")} · '
            f'iniciada hace {_age(task["startedAt"])}</div>'
            f'<div class="task-actions">{actions}</div>'
            f"</article>"
        )
    return "".join(blocks)


def _new_task_form(data):
    if not data.get("serverMode"):
        return (
            '<div class="tile"><strong>Crear tareas requiere el servidor</strong>'
            '<p class="sub" style="margin-top:6px">Este HTML es estático. Arranca el panel con '
            '<span class="mono">npm run waos:serve</span> y ábrelo en '
            '<span class="mono">http://localhost:4300</span> para cargar las tareas del día.</p></div>'
        )

    unit_options = "".join(
        f'<option value="{escape(u["id"])}">{escape(u["displayName"])}</option>'
        for u in data["organization"]["units"]
    )

    # Capacidades por unidad: el <select> se filtra en el cliente para no ofrecer
    # algo que la política de esa unidad tiene denegado.
    return f"""
    <form class="newtask" method="post" action="/api/tasks">
      <h3>Nueva tarea</h3>
      <p class="sub">WAOS elige el agente según sus capacidades y los límites de la unidad.</p>
      <label for="title">¿Qué hay que hacer?</label>
      <input id="title" name="title" required placeholder="Revisar el flujo de login" />
      <label for="unit">Unidad</label>
      <select id="unit" name="unit">{unit_options}</select>
      <label for="capability">Capacidad necesaria</label>
      <select id="capability" name="capability"></select>
      <button type="submit">Asignar agente</button>
    </form>"""


def _flash_html():
    """El servidor redirige con ?creada= / ?cerrada= / ?error=; se pinta en el cliente."""
    return '<div id="flash"></div>'


def _connector_chip(connector):
    if not connector:
        return '<span class="chip off">sin conector de app</span>'
    status = connector.get("status")
    cls = "live" if status == "connected" else "warn" if status == "not-configured" else "off"
    return f'<span class="chip {cls}">app: {escape(str(status))}</span>'


def _render_snapshot(data, output_path):
    org = data["organization"]
    integrity = data["dataIntegrity"]
    agents_by_id = {a["id"]: a for a in data["agents"]}

    legend = "".join(
        f'<span class="legend-item">'
        f'<span class="glyph" style="color:{STATE_STYLE[s]["color"]}" aria-hidden="true">{STATE_STYLE[s]["glyph"]}</span>'
        f'<strong style="color:var(--text-primary)">{s}</strong> — {escape(STATE_STYLE[s]["label"])}</span>'
        for s in STATE_ORDER
    )

    tiles = [
        ("Agentes definidos", integrity["totalAgentsDefined"], "en el repositorio"),
        ("Actividad REAL", integrity["agentsWithRealActivity"], "respaldada por eventos"),
        ("Actividad DEMO", integrity["agentsWithDemoActivity"], "datos de ejemplo"),
        ("Sin telemetría", integrity["agentsWithoutTelemetry"], "nunca han ejecutado nada"),
        ("Eventos registrados", integrity["telemetryEvents"], f'{integrity["telemetryReal"]} REAL / {integrity["telemetryDemo"]} DEMO'),
    ]
    tiles_html = "".join(
        f'<div class="tile"><div class="value">{v}</div>'
        f'<div class="label"><strong>{escape(label)}</strong><br>{escape(hint)}</div></div>'
        for label, v, hint in tiles
    )

    warning = integrity.get("warning")
    banner = (
        f'<div class="banner warn"><span class="glyph" style="color:var(--status-warning)" aria-hidden="true">◐</span>'
        f'<div><strong>Datos REAL / DEMO</strong><br><span class="sub">{escape(warning)}</span></div></div>'
        if warning
        else f'<div class="banner ok"><span class="glyph" style="color:var(--status-good)" aria-hidden="true">●</span>'
        f'<div><strong>Datos REAL / DEMO</strong><br><span class="sub">'
        f'{integrity["telemetryReal"]} eventos reales y {integrity["telemetryDemo"]} de demostración. '
        f'Los indicadores no mezclan ambos.</span></div></div>'
    )

    corporate = org["corporate"]
    nodes = [
        f'<div class="node root"><div class="node-head"><div>'
        f'<h3>{escape(org["company"])} → WAOS</h3>'
        f'<p class="sub">CEO {escape(str(org["ceo"]))} · nivel corporativo · {corporate["agentCount"]} agentes</p>'
        f'</div><span class="chip">estándares y revisión</span></div>'
        f'{_state_counts_html(corporate["states"])}'
        f'{_department_html(corporate["departments"], agents_by_id)}</div>'
    ]

    for unit in org["units"]:
        nodes.append(
            f'<div class="node"><div class="node-head"><div>'
            f'<h3>{escape(unit["displayName"])}</h3>'
            f'<p class="sub">unidad de negocio · {unit["agentCount"]} agentes</p>'
            f'</div>{_connector_chip(unit.get("connector"))}</div>'
            f'{_state_counts_html(unit["states"])}'
            f'{_department_html(unit["departments"], agents_by_id)}</div>'
        )

    table_rows = "".join(
        f'<tr><td>{escape(a["role"])}</td><td>{escape(a["unit"])}</td>'
        f'<td>{escape(a["department"])}</td>'
        f'<td>{escape(a["state"])} — {escape(STATE_STYLE[a["state"]]["label"])}</td>'
        f'<td class="num">{a["eventCount"]}</td>'
        f'<td>{escape(a["capabilities"] and ", ".join(a["capabilities"]) or "—")}</td></tr>'
        for a in sorted(data["agents"], key=lambda x: (x["unit"], x["department"], x["role"]))
    )

    social_rows = "".join(
        f'<tr><td>{escape(p["displayName"])}</td>'
        f'<td>{escape(p["status"])}</td>'
        f'<td>{"sí" if p["canPublish"] else "NO"}</td>'
        f'<td class="sub">{escape("; ".join(p["blockers"]) or "—")}</td></tr>'
        for p in data.get("social", [])
    )

    connector_rows = "".join(
        f'<tr><td>{escape(c["displayName"])}</td><td>{escape(c["status"])}</td>'
        f'<td class="sub">{escape(c["message"])}</td></tr>'
        for c in data.get("connectors", [])
    )

    issues_html = (
        "".join(f'<div class="issue"><span class="mono">{escape(i["file"])}</span> — {escape(i["issue"])}</div>'
                for i in data.get("issues", []))
        or '<p class="sub">Sin incidencias de registro.</p>'
    )

    payload = json.dumps(
        {
            "agents": agents_by_id,
            "stateStyle": STATE_STYLE,
            "serverMode": bool(data.get("serverMode")),
            "capabilitiesByUnit": {
                u["id"]: u.get("requestableCapabilities", []) for u in org["units"]
            },
        },
        ensure_ascii=False,
    )

    html = f"""<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>WAOS · {escape(org["company"])}</title>
<style>{CSS}</style>
</head>
<body>
<main>
  <div class="topbar">
    <div>
      <h1>{escape(org["company"])} · WAOS</h1>
      <p class="sub">{escape(org.get("vision") or "")}</p>
      <p class="sub mono">snapshot {escape(data["generatedAt"])}</p>
    </div>
    <div>
      <button id="theme">Modo claro / oscuro</button>
      <button id="toggle-table">Ver como tabla</button>
    </div>
  </div>

  {banner}
  {_flash_html()}
  <div class="tiles">{tiles_html}</div>
  <div class="legend">{legend}</div>

  <h2>Tareas</h2>
  <div class="task-grid">
    <section id="task-list">{_tasks_html(data, agents_by_id)}</section>
    <aside>{_new_task_form(data)}</aside>
  </div>

  <dialog id="briefing-dialog">
    <header>
      <strong>Briefing para Claude Code</strong>
      <span>
        <button id="briefing-copy">Copiar</button>
        <button id="briefing-close">Cerrar</button>
      </span>
    </header>
    <pre id="briefing-text"></pre>
  </dialog>

  <h2>Organización</h2>
  <div class="layout">
    <section>{"".join(nodes)}</section>
    <aside id="detail">
      <h3>Detalle del agente</h3>
      <p class="sub" id="detail-empty">Selecciona un agente en el organigrama para ver su ficha.</p>
      <div id="detail-body" class="hidden"></div>
    </aside>
  </div>

  <section id="table-view" class="hidden">
    <h2>Todos los agentes (vista de tabla)</h2>
    <table>
      <thead><tr><th>Cargo</th><th>Unidad</th><th>Departamento</th><th>Estado</th><th>Eventos</th><th>Capacidades</th></tr></thead>
      <tbody>{table_rows}</tbody>
    </table>
  </section>

  <h2>Conexión con las aplicaciones</h2>
  <table><thead><tr><th>Aplicación</th><th>Estado</th><th>Detalle</th></tr></thead>
  <tbody>{connector_rows}</tbody></table>

  <h2>Redes sociales</h2>
  <table><thead><tr><th>Plataforma</th><th>Estado</th><th>¿Puede publicar?</th><th>Bloqueos</th></tr></thead>
  <tbody>{social_rows}</tbody></table>

  <h2>Incidencias de registro</h2>
  {issues_html}

  <footer>
    Generado por <span class="mono">scripts/generate_dashboard.py</span> a partir de
    <span class="mono">Warsus sas/WAOS/runtime/snapshot.json</span>.
    Los estados provienen exclusivamente de la telemetría: un agente sin eventos aparece como
    OFFLINE porque no ha ejecutado nada, no porque falle el sistema.
  </footer>
</main>

<script>
const DATA = {payload};

const root = document.documentElement;
document.getElementById('theme').addEventListener('click', () => {{
  const dark = root.getAttribute('data-theme') === 'dark';
  root.setAttribute('data-theme', dark ? 'light' : 'dark');
}});

document.getElementById('toggle-table').addEventListener('click', (e) => {{
  const view = document.getElementById('table-view');
  view.classList.toggle('hidden');
  e.target.textContent = view.classList.contains('hidden') ? 'Ver como tabla' : 'Ocultar tabla';
}});

function esc(value) {{
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    {{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}}[ch]
  ));
}}

function pills(items, cls) {{
  if (!items || !items.length) return '<span class="sub">—</span>';
  return items.map((i) => `<span class="pill ${{cls}}">${{esc(i)}}</span>`).join('');
}}

function renderAgent(id) {{
  const a = DATA.agents[id];
  if (!a) return;
  const style = DATA.stateStyle[a.state];

  document.getElementById('detail-empty').classList.add('hidden');
  const body = document.getElementById('detail-body');
  body.classList.remove('hidden');

  const errors = (a.recentErrors || []).length
    ? a.recentErrors.map((e) => `<div class="sub">${{esc(e.at)}} — ${{esc(e.type)}}</div>`).join('')
    : '<span class="sub">Ninguno</span>';

  const collaborators = (a.collaborators || []).length
    ? a.collaborators.map((c) => `<span class="pill">${{esc(DATA.agents[c] ? DATA.agents[c].role : c)}}</span>`).join('')
    : '<span class="sub">Sin colaboradores en su departamento y unidad</span>';

  body.innerHTML = `
    <h3>${{esc(a.role)}}</h3>
    <p class="sub mono">${{esc(a.id)}}</p>
    <dl class="kv">
      <dt>Departamento</dt><dd>${{esc(a.department)}}</dd>
      <dt>Unidad</dt><dd>${{esc(a.unit)}}</dd>
      <dt>Autoridad</dt><dd>${{esc(a.authority)}}</dd>
      <dt>Estado</dt><dd>
        <span class="glyph" style="color:${{style.color}}" aria-hidden="true">${{style.glyph}}</span>
        <strong>${{esc(a.state)}}</strong> — ${{esc(style.label)}}
      </dd>
      <dt>Por qué</dt><dd class="sub">${{esc(a.reason)}}</dd>
      <dt>Tarea actual</dt><dd>${{a.currentTask ? esc(a.currentTask.title || a.currentTask.id) : '<span class="sub">Ninguna</span>'}}</dd>
      <dt>Última actividad</dt><dd>${{a.lastActivity ? esc(a.lastActivity) : '<span class="sub">Nunca</span>'}}</dd>
      <dt>Eventos</dt><dd>${{a.eventCount}} (${{esc(a.dataMode)}})</dd>
      <dt>Último resultado</dt><dd>${{a.lastResult ? esc(a.lastResult.type) + ' · ' + esc(a.lastResult.at) : '<span class="sub">Ninguno</span>'}}</dd>
      <dt>Errores recientes</dt><dd>${{errors}}</dd>
      <dt>Puede</dt><dd>${{pills(a.capabilities, 'grant')}}</dd>
      <dt>Con aprobación</dt><dd>${{pills(a.capabilitiesRequiringApproval, 'approve')}}</dd>
      <dt>Denegado</dt><dd>${{pills(a.capabilitiesDenied, 'deny')}}</dd>
      <dt>Colabora con</dt><dd>${{collaborators}}</dd>
      <dt>Definido en</dt><dd class="mono sub">${{esc(a.sourceFile)}}</dd>
    </dl>`;

  document.querySelectorAll('.agent-row').forEach((el) => {{
    el.setAttribute('aria-current', String(el.dataset.agent === id));
  }});
}}

document.querySelectorAll('.agent-row').forEach((el) => {{
  el.addEventListener('click', () => renderAgent(el.dataset.agent));
}});

// ---------------------------------------------------------------- tareas

// Antigüedad calculada en el cliente: si se incrustara en el HTML quedaría
// congelada en el momento de generarlo.
function humanAge(iso) {{
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (minutes < 60) return `${{minutes}} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${{hours}} h`;
  return `${{Math.round(hours / 24)}} d`;
}}
document.querySelectorAll('.age').forEach((el) => {{
  el.textContent = humanAge(el.dataset.since);
}});

// Mensaje tras el redirect del servidor (POST → redirect → GET).
const params = new URLSearchParams(location.search);
const flash = document.getElementById('flash');
if (params.get('creada')) {{
  flash.innerHTML = `<div class="flash ok">Tarea <strong>${{esc(params.get('creada'))}}</strong> creada y asignada. Abre su briefing y pégalo en Claude Code.</div>`;
}} else if (params.get('cerrada')) {{
  flash.innerHTML = `<div class="flash ok">Tarea <strong>${{esc(params.get('cerrada'))}}</strong> cerrada.</div>`;
}} else if (params.get('error')) {{
  flash.innerHTML = `<div class="flash bad">No se pudo asignar: ${{esc(params.get('error'))}}</div>`;
}}

// El selector de capacidad solo ofrece lo que la política de la unidad permite.
const unitSelect = document.getElementById('unit');
const capabilitySelect = document.getElementById('capability');
function refreshCapabilities() {{
  const options = DATA.capabilitiesByUnit[unitSelect.value] || [];
  capabilitySelect.innerHTML = options
    .map((c) => `<option value="${{esc(c.capability)}}">${{esc(c.capability)}}${{c.granted ? '' : ' (requiere aprobación)'}}</option>`)
    .join('') || '<option value="">Esta unidad no admite ninguna capacidad</option>';
}}
if (unitSelect && capabilitySelect) {{
  unitSelect.addEventListener('change', refreshCapabilities);
  refreshCapabilities();
}}

const dialog = document.getElementById('briefing-dialog');
const briefingText = document.getElementById('briefing-text');

document.querySelectorAll('[data-briefing]').forEach((el) => {{
  el.addEventListener('click', async () => {{
    briefingText.textContent = 'Cargando…';
    dialog.showModal();
    try {{
      const res = await fetch(`/api/tasks/${{encodeURIComponent(el.dataset.briefing)}}/briefing`);
      briefingText.textContent = await res.text();
    }} catch (err) {{
      briefingText.textContent = `No se pudo obtener el briefing: ${{err.message}}`;
    }}
  }});
}});

document.getElementById('briefing-close')?.addEventListener('click', () => dialog.close());
document.getElementById('briefing-copy')?.addEventListener('click', async (e) => {{
  await navigator.clipboard.writeText(briefingText.textContent);
  e.target.textContent = 'Copiado';
  setTimeout(() => {{ e.target.textContent = 'Copiar'; }}, 1500);
}});

// Auto-refresco solo en modo servidor. Se salta el ciclo si hay un campo con
// foco o el diálogo abierto: recargar borraría lo que se está escribiendo.
if (DATA.serverMode) {{
  setInterval(() => {{
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (dialog.open) return;
    location.replace(location.pathname);
  }}, 15000);
}}
</script>
</body>
</html>
"""
    output_path.write_text(html, encoding="utf-8")
    return output_path


def _render_legacy_manifest(manifest, output_path):
    """Formato antiguo {project, agents:[{name, role, status, description, focus}]}."""
    cards = []
    for agent in manifest.get("agents", []):
        focus_items = "".join(f"<li>{escape(item)}</li>" for item in agent.get("focus", []))
        cards.append(
            f"""
            <article class="tile">
              <h3>{escape(agent.get('name', 'Sin nombre'))}</h3>
              <p><strong>Rol:</strong> {escape(agent.get('role', 'Sin rol'))}</p>
              <p><strong>Estado:</strong> {escape(agent.get('status', 'sin definir'))}</p>
              <p>{escape(agent.get('description', 'Sin descripción'))}</p>
              <ul>{focus_items}</ul>
            </article>
            """
        )

    html = f"""<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{escape(manifest.get('dashboardTitle', 'Dashboard de agentes'))}</title>
  <style>{CSS}</style>
</head>
<body>
  <main>
    <h1>{escape(manifest.get('project', 'Warsus SAS'))}</h1>
    <p class="sub">Vista heredada generada desde un manifest. Para el dashboard
    organizacional completo ejecuta <span class="mono">npm run waos:dashboard</span>.</p>
    <section class="tiles">{''.join(cards)}</section>
  </main>
</body>
</html>
"""
    output_path.write_text(html, encoding="utf-8")
    return output_path


def generate_dashboard(source_path: Path | str, output_path: Path | str) -> Path:
    """Genera el dashboard. Detecta el formato de entrada automáticamente."""
    source_path = Path(source_path)
    output_path = Path(output_path)
    data = json.loads(source_path.read_text(encoding="utf-8"))

    if "organization" in data:
        return _render_snapshot(data, output_path)
    return _render_legacy_manifest(data, output_path)


if __name__ == "__main__":
    repo_root = Path(__file__).resolve().parents[1]
    snapshot = repo_root / "Warsus sas" / "WAOS" / "runtime" / "snapshot.json"
    manifest = repo_root / "Warsus sas" / "agents" / "manifest.json"
    output = repo_root / "Warsus sas" / "agents" / "dashboard.html"

    if snapshot.exists():
        source = snapshot
    else:
        source = manifest
        print("Aviso: no existe el snapshot de WAOS; se usa el manifest heredado.")
        print('Genera el snapshot con: node "Warsus sas/WAOS/cli.js" snapshot')

    generate_dashboard(source, output)
    print(f"Dashboard generado en {output} (fuente: {source.name})")
