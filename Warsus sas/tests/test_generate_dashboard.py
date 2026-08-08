import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import generate_dashboard  # noqa: E402
import render_board  # noqa: E402


class LegacyManifestTests(unittest.TestCase):
    """El formato antiguo debe seguir funcionando igual que antes."""

    def test_dashboard_is_generated_from_manifest(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_path = Path(tmpdir)
            manifest_path = tmp_path / "agents.json"
            output_path = tmp_path / "dashboard.html"

            manifest = {
                "project": "Warsus SAS",
                "agents": [
                    {
                        "name": "Warsus Ops",
                        "role": "Operaciones",
                        "status": "activo",
                        "description": "Coordina automatización y documentación.",
                        "focus": ["Automatización", "Documentación"],
                    }
                ],
            }
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")

            generate_dashboard.generate_dashboard(manifest_path, output_path)

            self.assertTrue(output_path.exists())
            html = output_path.read_text(encoding="utf-8")
            self.assertIn("Warsus SAS", html)
            self.assertIn("Warsus Ops", html)
            self.assertIn("Operaciones", html)


def build_snapshot():
    """Genera un snapshot real invocando la CLI de WAOS."""
    with tempfile.TemporaryDirectory() as tmpdir:
        out = Path(tmpdir) / "snapshot.json"
        subprocess.run(
            ["node", str(REPO_ROOT / "Warsus sas" / "WAOS" / "cli.js"), "snapshot", "--output", str(out)],
            cwd=REPO_ROOT,
            check=True,
            capture_output=True,
        )
        return json.loads(out.read_text(encoding="utf-8"))


class SnapshotDashboardTests(unittest.TestCase):
    """El dashboard organizacional se construye desde el snapshot de WAOS."""

    @classmethod
    def setUpClass(cls):
        cls.snapshot = build_snapshot()

    def render(self):
        tmpdir = tempfile.mkdtemp()
        source = Path(tmpdir) / "snapshot.json"
        output = Path(tmpdir) / "dashboard.html"
        source.write_text(json.dumps(self.snapshot), encoding="utf-8")
        generate_dashboard.generate_dashboard(source, output)
        return output.read_text(encoding="utf-8")

    def test_renders_full_organisation_not_just_the_manifest(self):
        html = self.render()
        self.assertIn("Warsus SAS", html)
        self.assertIn("Mudarme D&#x27;1A", html)
        self.assertIn("Cotizaciones SaaS", html)
        self.assertIn("Redes Sociales", html)
        # Los 74 agentes deben estar seleccionables, no solo los 3 del manifest.
        self.assertEqual(html.count('class="agent-row"'), len(self.snapshot["agents"]))

    def test_every_state_carries_glyph_and_label_not_colour_alone(self):
        """La paleta de estado falla las comprobaciones de daltonismo como paleta
        categórica, así que el estado nunca puede comunicarse solo con color."""
        html = self.render()
        for state, label in [
            ("ACTIVE", "Trabajando"),
            ("AVAILABLE", "Disponible"),
            ("WAITING", "En espera"),
            ("BLOCKED", "Bloqueado"),
            ("ERROR", "Error"),
            ("OFFLINE", "Sin actividad"),
        ]:
            self.assertIn(state, html, f"falta el estado {state} en la leyenda")
            self.assertIn(label, html, f"falta la etiqueta textual de {state}")

    def test_distinguishes_real_from_demo(self):
        html = self.render()
        self.assertIn("Actividad REAL", html)
        self.assertIn("Actividad DEMO", html)

    def test_does_not_claim_activity_without_telemetry(self):
        """Sin eventos, ningún agente puede aparecer como trabajando."""
        if self.snapshot["dataIntegrity"]["telemetryEvents"] == 0:
            states = {a["state"] for a in self.snapshot["agents"]}
            self.assertEqual(states, {"OFFLINE"})

    def test_exposes_a_table_view_for_accessibility(self):
        html = self.render()
        self.assertIn('id="table-view"', html)
        self.assertIn("<table>", html)

    def test_social_platforms_are_reported_as_not_activated(self):
        html = self.render()
        for platform in ["Instagram", "Facebook", "TikTok", "YouTube"]:
            self.assertIn(platform, html)
        self.assertIn("not-activated", html)


class TaskPanelTests(unittest.TestCase):
    """Panel de tareas: lo que faltaba en la Fase 1."""

    @classmethod
    def setUpClass(cls):
        cls.base = build_snapshot()

    def render(self, snapshot):
        tmpdir = tempfile.mkdtemp()
        source = Path(tmpdir) / "snapshot.json"
        output = Path(tmpdir) / "dashboard.html"
        source.write_text(json.dumps(snapshot), encoding="utf-8")
        generate_dashboard.generate_dashboard(source, output)
        return output.read_text(encoding="utf-8")

    def with_tasks(self, server_mode):
        snapshot = json.loads(json.dumps(self.base))
        snapshot["serverMode"] = server_mode
        agent_id = next(a["id"] for a in snapshot["agents"] if a["unit"] == "mudarme-d1a")
        snapshot["tasks"] = [
            {
                "id": "T-1",
                "title": "Revisar el flujo de login",
                "status": "en curso",
                "completed": False,
                "failed": False,
                "assignedTo": agent_id,
                "unit": "mudarme-d1a",
                "capability": "review_code",
                "agents": [agent_id],
                "events": 2,
                "startedAt": "2026-08-08T20:00:00.000Z",
                "lastEventAt": "2026-08-08T20:05:00.000Z",
                "mode": "REAL",
            }
        ]
        return snapshot

    def test_tasks_are_listed_with_agent_and_state(self):
        html = self.render(self.with_tasks(server_mode=True))
        self.assertIn("Revisar el flujo de login", html)
        self.assertIn("T-1", html)
        self.assertIn("review_code", html)
        self.assertIn("en curso", html)

    def test_age_is_computed_in_the_browser_not_frozen_in_html(self):
        html = self.render(self.with_tasks(server_mode=True))
        self.assertIn('data-since="2026-08-08T20:00:00.000Z"', html)

    def test_form_only_appears_when_served_by_the_server(self):
        served = self.render(self.with_tasks(server_mode=True))
        self.assertIn('action="/api/tasks"', served)
        self.assertIn("Asignar agente", served)

        static = self.render(self.with_tasks(server_mode=False))
        self.assertNotIn('action="/api/tasks"', static)
        self.assertIn("waos:serve", static)

    def test_capability_options_exclude_what_the_unit_denies(self):
        """El formulario no puede ofrecer algo que la política deniega."""
        html = self.render(self.with_tasks(server_mode=True))
        payload_start = html.index("const DATA = ")
        payload = json.loads(html[payload_start + len("const DATA = ") : html.index(";\n", payload_start)])
        redes = [c["capability"] for c in payload["capabilitiesByUnit"]["redes-sociales"]]
        for forbidden in ["read_code", "write_code", "run_tests", "firebase"]:
            self.assertNotIn(forbidden, redes)
        self.assertIn("marketing", redes)

    def test_empty_inbox_says_so_instead_of_inventing_tasks(self):
        snapshot = json.loads(json.dumps(self.base))
        snapshot["tasks"] = []
        html = self.render(snapshot)
        self.assertIn("Todavía no hay tareas", html)


class RenderBoardTests(unittest.TestCase):
    """El board heredado debe declararse como DEMO de forma visible."""

    def test_board_is_labelled_as_demo(self):
        data_path = REPO_ROOT / "Warsus sas" / "agents" / "board-data.json"
        with tempfile.TemporaryDirectory() as tmpdir:
            output = Path(tmpdir) / "board.html"
            render_board.render_board(data_path, output)
            html = output.read_text(encoding="utf-8")
            self.assertIn("DATOS DE DEMOSTRACIÓN", html)
            self.assertIn("[DEMO]", html)

    def test_real_mode_removes_the_banner(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            data = json.loads((REPO_ROOT / "Warsus sas" / "agents" / "board-data.json").read_text(encoding="utf-8"))
            data["dataMode"] = "REAL"
            source = Path(tmpdir) / "board-data.json"
            source.write_text(json.dumps(data), encoding="utf-8")
            output = Path(tmpdir) / "board.html"
            render_board.render_board(source, output)
            self.assertNotIn("DATOS DE DEMOSTRACIÓN", output.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
