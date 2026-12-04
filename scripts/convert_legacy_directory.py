"""Convert a prior source_circuits.json directory without shipping household data.

Usage: python3 scripts/convert_legacy_directory.py /path/source_circuits.json /path/backup.json
Import the resulting file in BreakerBoard. Original descriptions become circuit
names. No fixture-level mapping is guessed; each circuit starts unverified.
"""

import argparse
import json
from pathlib import Path
import sys
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "custom_components" / "breakerboard"))
from model import validate_document  # noqa: E402

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("input", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
source = json.loads(args.input.read_text())
circuits = []
for row in source:
    name = str(row["breaker"])
    tandem = name[-1] if name[-1] in "AB" else ""
    numbers = [int(n) for n in (name[:-1] if tandem else name).split("/")]
    if numbers != list(range(numbers[0], numbers[0] + len(numbers) * 2, 2)):
        raise ValueError(f"Not a same-side contiguous breaker: {name}")
    circuits.append({"id": str(uuid.uuid4()), "slot": numbers[0], "poles": len(numbers),
                     "tandem": tandem, "amps": row["amps_as_recorded"],
                     "name": row["description"], "notes": "Imported label; mapping not verified.",
                     "verified": "", "fixtures": []})
spaces = max(c["slot"] + (c["poles"] - 1) * 2 for c in circuits)
spaces += spaces % 2
document = validate_document({"schema_version": 1, "revision": 0, "panels": [{
    "id": str(uuid.uuid4()), "name": "Main panel", "location": "", "spaces": spaces,
    "main_amps": 0, "circuits": circuits,
}]})
if args.output.exists():
    raise FileExistsError("Choose a new output path; existing backups are not overwritten.")
args.output.write_text(json.dumps(document, indent=2) + "\n")
print(f"Converted {len(circuits)} circuit labels to {args.output}")
