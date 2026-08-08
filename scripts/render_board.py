import json
from pathlib import Path
from html import escape


def render_board(data_path: Path | str, output_path: Path | str) -> Path:
    data_path = Path(data_path)
    output_path = Path(output_path)
    data = json.loads(data_path.read_text(encoding='utf-8'))

    tasks_html = "".join(
        f"<li class='task'><strong>{escape(task['id'])}</strong> {escape(task['title'])} <span>Prioridad: {escape(task['priority'])}</span><span>Estado: {escape(task['status'])}</span></li>"
        for task in data.get("tasks", [])
    )

    flows_html = "".join(
        f"<li class='flow'><strong>{escape(flow['name'])}</strong> ({escape(flow['business'])})<br/>{' → '.join(escape(step) for step in flow.get('steps', []))}</li>"
        for flow in data.get("flows", [])
    )

    agents_html = "".join(
        f"<li class='agent'><strong>{escape(agent['name'])}</strong> — {escape(agent['role'])} — {escape(agent['status'])}</li>"
        for agent in data.get("agents", [])
    )

    html = f"""<!doctype html>
<html lang='es'>
<head>
  <meta charset='utf-8' />
  <meta name='viewport' content='width=device-width, initial-scale=1' />
  <title>{escape(data['title'])}</title>
  <style>
    body {{ font-family: Arial, sans-serif; margin: 0; background: linear-gradient(135deg, #071126, #123a64); color: #f5f7ff; }}
    main {{ max-width: 1200px; margin: 0 auto; padding: 2rem; }}
    .hero {{ background: rgba(255,255,255,0.1); padding: 1.2rem 1.5rem; border-radius: 16px; margin-bottom: 1rem; }}
    .cards {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1rem; margin-bottom: 1rem; }}
    .card {{ background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.2); border-radius: 14px; padding: 1rem; }}
    .pill {{ display:inline-block; padding: 0.25rem 0.6rem; border-radius: 999px; background: #39d98a; color: #05220f; font-weight: bold; margin-top: 0.4rem; }}
    ul {{ padding-left: 1rem; }}
    li {{ margin-bottom: 0.4rem; }}
    .task span {{ display:block; font-size: 0.9rem; color: #cfe3ff; }}
  </style>
</head>
<body>
  <main>
    <section class='hero'>
      <h1>{escape(data['title'])}</h1>
      <p>CEO: <strong>{escape(data['summary']['ceo'])}</strong> · Unidades: <strong>{data['summary']['businessUnits']}</strong> · Agentes activos: <strong>{data['summary']['activeAgents']}</strong></p>
      <div class='pill'>Prioridad {escape(data['summary']['priority'])}</div>
    </section>

    <section class='cards'>
      <div class='card'>
        <h2>Tareas del CEO</h2>
        <ul>{tasks_html}</ul>
      </div>
      <div class='card'>
        <h2>Flujos principales</h2>
        <ul>{flows_html}</ul>
      </div>
      <div class='card'>
        <h2>Agentes operativos</h2>
        <ul>{agents_html}</ul>
      </div>
    </section>
  </main>
</body>
</html>
"""

    output_path.write_text(html, encoding='utf-8')
    return output_path


if __name__ == '__main__':
    repo_root = Path(__file__).resolve().parents[1]
    render_board(repo_root / 'Warsus sas' / 'agents' / 'board-data.json', repo_root / 'Warsus sas' / 'agents' / 'executive-board.html')
    print('Board renderizado correctamente')
