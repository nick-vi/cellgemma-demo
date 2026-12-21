"""Recompute the run table in docs/verification.md from the saved files."""

from __future__ import annotations

import csv
from pathlib import Path
import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cellgemma_demo.audit import verified_examples
from cellgemma_demo.files import ROOT


def run_table():
    headings = [
        "Run record",
        "Backend",
        "Time to generate",
        "New tokens",
        "Stop",
        "Distinct genes tagged",
        "Levels changed from reference",
    ]
    lines = ["| " + " | ".join(headings) + " |", "| --- | --- | ---: | ---: | --- | ---: | ---: |"]
    for path, info in verified_examples():
        with (path / "predictions.csv").open(encoding="utf-8", newline="") as f:
            changed = sum(
                float(r["prediction"]) != float(r["reference"]) for r in csv.DictReader(f)
            )
        cfg = info["generation"]
        minutes, seconds = divmod(round(cfg["seconds_to_generate"]), 60)
        href = "../" + path.relative_to(ROOT).as_posix() + "/run.json"
        label = {"cpu-A": "A on CPU", "cpu-A-extended": "A extended", "S": "S simulated"}.get(
            path.name, f"{path.name} measured"
        )
        values = [
            f"[{label}]({href})",
            cfg["device"].upper(),
            f"{minutes} min {seconds:02d} s",
            f"{cfg['generated_tokens']:,}",
            cfg["stop_reason"],
            f"{info['tags']['distinct_genes']:,}",
            f"{changed:,}",
        ]
        lines.append("| " + " | ".join(values) + " |")
    return "\n".join(lines)


if __name__ == "__main__":
    print(run_table())
