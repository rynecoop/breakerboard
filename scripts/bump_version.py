"""Bump BreakerBoard's version everywhere it appears and add a changelog entry.

Usage: python scripts/bump_version.py patch|minor|major|X.Y.Z [--notes FILE]

Prints the new version. With --notes, the file's contents become the new
CHANGELOG.md section; otherwise a placeholder line is used.
"""

from pathlib import Path
import argparse
import json
import re

ROOT = Path(__file__).resolve().parents[1]
INTEGRATION = ROOT / "custom_components" / "breakerboard"
MANIFEST = INTEGRATION / "manifest.json"


def current_version() -> str:
    return json.loads(MANIFEST.read_text())["version"]


def next_version(current: str, bump: str) -> str:
    if re.fullmatch(r"\d+\.\d+\.\d+", bump):
        return bump
    major, minor, patch = (int(x) for x in current.split("."))
    if bump == "major":
        return f"{major + 1}.0.0"
    if bump == "minor":
        return f"{major}.{minor + 1}.0"
    if bump == "patch":
        return f"{major}.{minor}.{patch + 1}"
    raise SystemExit(f"Unknown bump {bump!r}: use patch, minor, major or X.Y.Z")


def replace(path: Path, pattern: str, repl: str, expected_min: int = 1) -> None:
    text = path.read_text()
    new, count = re.subn(pattern, repl, text)
    if count < expected_min:
        raise SystemExit(f"{path.relative_to(ROOT)}: expected a version to replace, found none")
    path.write_text(new)


def bump(new: str, notes: str) -> None:
    old = re.escape(current_version())
    replace(MANIFEST, rf'("version":\s*"){old}(")', rf"\g<1>{new}\g<2>")
    replace(ROOT / "package.json", rf'("version":\s*"){old}(")', rf"\g<1>{new}\g<2>")
    replace(INTEGRATION / "const.py", rf'(VERSION = "){old}(")', rf"\g<1>{new}\g<2>")
    # Frontend cache keys, so browsers fetch the new files after an update.
    replace(INTEGRATION / "frontend" / "breakerboard.js", rf"\?v={old}", f"?v={new}", 3)
    readme = ROOT / "README.md"
    replace(readme, rf"\?v={old}", f"?v={new}")
    replace(readme, rf"(\*\*Status: ){old}", rf"\g<1>{new}", 0)
    changelog = ROOT / "CHANGELOG.md"
    text = changelog.read_text()
    body = notes.strip() or "- Maintenance release."
    changelog.write_text(text.replace("# Changelog\n", f"# Changelog\n\n## {new}\n\n{body}\n", 1))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("bump")
    parser.add_argument("--notes", type=Path)
    args = parser.parse_args()
    new = next_version(current_version(), args.bump)
    bump(new, args.notes.read_text() if args.notes else "")
    print(new)


if __name__ == "__main__":
    main()
