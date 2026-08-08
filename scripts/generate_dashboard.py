import json
from pathlib import Path
from html import escape


def generate_dashboard(manifest_path: Path | str, output_path: Path | str) -> Path:
    manifest_path = Path(manifest_path)
    output_path = Path(output_path)

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    agents = manifest.get("agents", [])

    cards = []
    for agent in agents:
        focus_items = "".join(
            f"<li>{escape(item)}</li>" for item in agent.get("focus", [])
        )
        cards.append(
            f"""
            <article class=\"card\">
              <h3>{escape(agent.get('name', 'Sin nombre'))}</h3>
              <p><strong>Rol:</strong> {escape(agent.get('role', 'Sin rol'))}</p>
              <p><strong>Estado:</strong> {escape(agent.get('status', 'sin definir'))}</p>
              <p>{escape(agent.get('description', 'Sin descripción'))}</p>
              <ul>{focus_items}</ul>
            </article>
            """
        )

    html = f"""<!doctype html>
<html lang=\"es\">
<head>
  <meta charset=\"utf-8\" />
  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />
  <title>{escape(manifest.get('dashboardTitle', 'Dashboard de agentes'))}</title>
  <style>
    body {{ font-family: Arial, sans-serif; margin: 0; background: #f5f7fb; color: #172033; }}
    main {{ max-width: 1100px; margin: 0 auto; padding: 2rem; }}
    h1 {{ margin-bottom: 0.5rem; }}
    .cards {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1rem; }}
    .card {{ background: white; border-radius: 12px; padding: 1rem; box-shadow: 0 4px 12px rgba(0,0,0,0.08); }}
    .card h3 {{ margin-top: 0; color: #174ea6; }}
    ul {{ padding-left: 1.2rem; }}
  </style>
</head>
<body>
  <main>
    <h1>{escape(manifest.get('project', 'Warsus SAS'))}</h1>
    <p>Vista general de agentes operativos y pendientes.</p>
    <section class=\"cards\">{''.join(cards)}</section>
  </main>
</body>
</html>
"""

    output_path.write_text(html, encoding="utf-8")
    return output_path


if __name__ == "__main__":
    repo_root = Path(__file__).resolve().parents[1]
    manifest_path = repo_root / "Warsus sas" / "agents" / "manifest.json"
    output_path = repo_root / "Warsus sas" / "agents" / "dashboard.html"
    generate_dashboard(manifest_path, output_path)
    print(f"Dashboard generado en {output_path}")
