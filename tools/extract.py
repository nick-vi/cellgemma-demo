"""Check the bundled control profiles against Google's original data. No inference."""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
from math import expm1, isfinite
from pathlib import Path
import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cellgemma_demo.files import DATA, MODEL, ROOT, require, retrieve, verify_inputs


def extract(path):
    sample = json.loads(path.read_bytes())
    spec = MODEL["example"]
    subset = sample[spec["dataset"]]
    require(
        {name: len(part["cells"]) for name, part in sample.items()} == {"k562": 100, "tahoe": 100},
        "Unexpected release sample.",
    )
    require(all(spec[k] == subset[k] for k in ("cell_line", "cell_line_id")), "Cell line mismatch.")
    genes, profiles = subset["genes"], subset["cells"][:3]
    require(len(genes) == len(set(genes)) == spec["gene_count"], "Invalid gene vocabulary.")
    require(
        [row["cell_id"] for row in profiles] == list(spec["profiles"].values()),
        "Unexpected profile identifiers.",
    )
    for row in profiles:
        values = row["expression"]
        require(
            len(values) == len(genes) and all(isfinite(x) and x >= 0 for x in values),
            "Invalid expression profile.",
        )
        # Consistency check against target depth (Table M.4), allowing rounded input.
        require(abs(sum(map(expm1, values)) - 1543) < 0.01, "Unexpected profile scale.")
    out = io.StringIO(newline="")
    csv_file = csv.writer(out, lineterminator="\n")
    csv_file.writerow(["gene", "control_A", "control_B", "control_C"])
    csv_file.writerows(zip(genes, *(p["expression"] for p in profiles)))
    return out.getvalue().encode("utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local", type=Path, default=ROOT / ".cache" / "inputs")
    parser.add_argument(
        "--download", action="store_true", help="Download the 65 MB original if absent"
    )
    parser.add_argument(
        "--write", action="store_true", help="Rebuild data/controls.csv after verification"
    )
    options = parser.parse_args()
    source = retrieve(
        MODEL, "controls_sample.json", options.local, download=options.download, group="inputs"
    )
    controls = extract(source)
    require(
        hashlib.sha256(controls).hexdigest() == MODEL["example"]["control_sha256"],
        "The selected profiles differ from the pinned derivative.",
    )
    path = DATA / "controls.csv"
    if options.write:
        path.write_bytes(controls)
    require(path.read_bytes() == controls, "Control table differs from its public source.")
    verify_inputs()
    print("Verified three A549 control profiles and the released Tahoe decoder files.")


if __name__ == "__main__":
    main()
