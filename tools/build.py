"""Build one self-contained offline guide from verified CellGemma runs."""

from __future__ import annotations

import argparse
import csv
from html import escape
import json
from pathlib import Path
import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cellgemma_demo.audit import verified_runs
from cellgemma_demo.files import DATA, MODEL, ROOT, STUDY, require
from cellgemma_demo.inputs import read_controls
from cellgemma_demo.resampling import FILE as RESAMPLED
from examples.synthetic_counts import WEIGHTS


def text(relative):
    return (ROOT / relative).read_text(encoding="utf-8")


def saved_run(path, info):
    files = {
        name: (path / name).read_text(encoding="utf-8")
        for name in sorted(set(info["sha256"]) | {"run.json"})
    }
    require('"' not in files["predictions.csv"], "Unexpected quoting in predictions.csv.")
    return {"info": info, "downloads": files}


def content(run_dir=None):
    controls = read_controls()
    profiles = []
    for letter, identifier in MODEL["example"]["profiles"].items():
        pairs = [(r["gene"], float(r["control_" + letter])) for r in controls]
        positive = [v for v in pairs if v[1] > 0]
        order = sorted(positive, key=lambda v: (-v[1], v[0]))
        profiles.append(
            {"letter": letter, "id": identifier, "positive": len(positive), "top": order[:8]}
        )
    downloads = {
        name: (DATA / name).read_text(encoding="utf-8")
        for name in ("controls.csv", "synthetic-counts.csv", "study.csv", "synthetic.csv")
    }
    # The portable viewer reads plain numbers and identifiers with no quote marks.
    for filename in ("controls.csv", "study.csv"):
        require('"' not in downloads[filename], f"Unexpected quoting in {filename}.")
    records = list(verified_runs(run_dir))
    # Keep synthetic data in the simulation lesson, out of the observed-profile
    # selector and the comparison with published measurements.
    own_simulation = run_dir is not None and records[0][1]["profile"] == "S"
    simulation = None
    if run_dir is None or own_simulation:
        if own_simulation:
            path, info = records[0]
            records = list(verified_runs())
        else:
            path, info = next(verified_runs(DATA / "runs" / "S"))
        require(info["profile"] == "S", "Expected the synthetic input experiment.")
        simulation = saved_run(path, info)
        simulation["downloads"][RESAMPLED] = (DATA / RESAMPLED).read_text(encoding="utf-8")
    runs = {info["profile"]: saved_run(path, info) for path, info in records}
    return {
        "profiles": profiles,
        "total": len(controls),
        "downloads": downloads,
        "weights": WEIGHTS,
        "study": STUDY,
        "synthetic": list(csv.DictReader(downloads["synthetic.csv"].splitlines())),
        "simulation": simulation,
        "ownSimulation": own_simulation,
        "publicEdition": run_dir is None,
        "runs": runs,
    }


def render(lesson):
    data = json.dumps(lesson, ensure_ascii=True, separators=(",", ":")).replace("<", "\\u003c")
    html = text("src/guide.html")
    scripts = ("guide.js", "motion.js", "charts.js", "steps.js", "cell.js", "glossary.js", "header.js", "tour.js", "explore.js", "sharing.js", "feedback.js", "zoom.js")
    styles = ("theme.css", "guide.css", "header.css", "charts.css", "steps.css", "reading.css", "movement.css", "zoom.css", "print.css")
    parts = {
        "STYLES": "\n".join(text("src/" + name) for name in styles),
        "SCRIPT": "\n".join(text("src/" + name) for name in scripts),
        "CELL": text("assets/cell.svg"),
        "MODEL": text("assets/model.svg"),
        "STUDY": text("assets/study.svg"),
        "APACHE": escape(text("licenses/Apache-2.0.txt")),
        "DATA": data,
    }
    for key, value in parts.items():
        mark = "@@" + key + "@@"
        require(html.count(mark) == 1, "Expected one placeholder for " + key)
        html = html.replace(mark, value.rstrip())
    return html.encode("utf-8")


def build(run_dir=None):
    return render(content(run_dir))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument(
        "--run", type=Path, help="Read this run directory and build its own index.html"
    )
    args = parser.parse_args()
    path = (args.run or ROOT) / "index.html"
    payload = build(args.run)
    if args.check:
        if path.read_bytes() != payload:
            raise SystemExit("The offline guide is stale. Rebuild without --check.")
        print("Offline page is up to date.")
    else:
        path.write_bytes(payload)
        print(f"Wrote {path} ({len(payload):,} bytes).")


if __name__ == "__main__":
    main()
