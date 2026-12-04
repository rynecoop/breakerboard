"""Create an installable integration ZIP and a source archive, without user data."""

from pathlib import Path
import json
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DOMAIN = "breakerboard"
integration = ROOT / "custom_components" / DOMAIN
manifest = json.loads((integration / "manifest.json").read_text())
out = ROOT / "dist"
out.mkdir(exist_ok=True)
with zipfile.ZipFile(out / f"breakerboard-{manifest['version']}.zip", "w", zipfile.ZIP_DEFLATED) as archive:
    for path in sorted(integration.rglob("*")):
        if path.is_file() and "__pycache__" not in path.parts:
            archive.write(path, path.relative_to(ROOT))
print(f"Built dist/breakerboard-{manifest['version']}.zip")
