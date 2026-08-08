import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import generate_dashboard


class GenerateDashboardTests(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()
