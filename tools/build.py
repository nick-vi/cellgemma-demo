"""Build a portable offline HTML file using the local CSVs. Requires only Python 3."""
import argparse
import csv
from html import escape
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def text(relative):
    return (ROOT / relative).read_text(encoding="utf-8")


def rows(relative):
    with (ROOT / relative).open(encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


def content():
    controls = rows("data/controls.csv")
    provenance = json.loads(text("data/sources.json"))
    cells = []
    for letter, sample_id in zip("ABC", provenance["selection"]["controls"]):
        pairs = [(r["gene"], float(r["control_" + letter])) for r in controls]
        positive = [v for v in pairs if v[1] > 0]
        order = sorted(positive, key=lambda v: (-v[1], v[0]))
        cells.append({"letter": letter, "id": sample_id, "positive": len(positive), "top": order[:8]})
    downloads = {name: text("data/" + name) for name in
                 ("controls.csv", "synthetic-counts.csv", "recording.csv")}
    return {
        "cells": cells, "total": len(controls), "downloads": downloads,
        "recording": rows("data/recording.csv"),
        "synthetic": rows("data/synthetic.csv"),
    }


def build():
    data = json.dumps(content(), ensure_ascii=True, separators=(",", ":")).replace("<", "\\u003c")
    html = text("src/guide.html")
    parts = {
        "STYLES": text("src/guide.css"), "SCRIPT": text("src/guide.js"),
        "CELL": text("assets/cell.svg"), "MODEL": text("assets/model.svg"),
        "APACHE": escape(text("licenses/Apache-2.0.txt")), "DATA": data,
    }
    for key, value in parts.items():
        mark = "@@" + key + "@@"
        if html.count(mark) != 1:
            raise ValueError("Expected one placeholder for " + key)
        html = html.replace(mark, value.rstrip())
    return html.encode("utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    path = ROOT / "index.html"
    payload = build()
    if parser.parse_args().check:
        if path.read_bytes() != payload:
            raise SystemExit("index.html is stale. Run python tools/build.py")
        print("Offline page is up to date.")
    else:
        path.write_bytes(payload)
        print(f"Wrote {path.name} ({len(payload):,} bytes).")
