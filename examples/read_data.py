"""Read a control, a saved model estimate and the published study. Works offline."""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data"


def read_rows(name):
    with (DATA / name).open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def top_genes(rows, profile, limit=8):
    """Highest positive values with alphabetical ties, as in the illustrated guide."""
    key = "control_" + profile
    pairs = [(r["gene"], float(r[key])) for r in rows if float(r[key]) > 0]
    return sorted(pairs, key=lambda item: (-item[1], item[0]))[:limit]


def lookup(name, symbol):
    return next((row for row in read_rows(name) if row["gene"] == symbol), None)


def display(value):
    number = float(value)
    if 0 < abs(number) < 0.0000005:
        return f"{number: .6e}"
    return f"{number: .6f}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", "--cell", choices=list("ABC"), default="A")
    parser.add_argument("--gene", help="Gene symbol to trace across the tables")
    args = parser.parse_args()
    if not args.gene:
        print(f"Tahoe control profile {args.profile} / highest eight processed RNA values")
        for gene, value in top_genes(read_rows("controls.csv"), args.profile):
            print(f"{gene:14} {value:.6f}")
        return
    gene = args.gene.strip().upper()
    row = lookup("controls.csv", gene)
    if row is None:
        parser.error(
            f"{gene!r} is missing from the controls. A missing entry is different from zero."
        )
    print(f"Measured control {args.profile} / {gene}   {float(row['control_' + args.profile]):.6f}")
    folder = Path("runs") / args.profile
    meta = json.loads((DATA / folder / "run.json").read_text(encoding="utf-8"))
    if args.profile != meta["profile"]:
        parser.error("Mismatched starting profile. Run python -m cellgemma_demo verify.")
    example = lookup(folder / "predictions.csv", gene)
    if example is None:
        parser.error("The prediction table is incomplete. Run python -m cellgemma_demo verify.")
    print(f"\nCellGemma / profile {args.profile} / processed RNA units")
    if meta["generation"]["stop_reason"] == "length":
        print("Generation reached its output limit. The signed list may be incomplete.")
    print("Tag", example["tag"] + gene if example["tag"] else "absent in the saved list")
    for key in ("reference", "prediction", "correction", "net_change"):
        print(f"{key:14} {display(example[key])}")
    result = lookup("study.csv", gene)
    if result is None:
        parser.error("The study table is incomplete. Run python -m cellgemma_demo verify.")
    print("\nTahoe-100M / plate 11 / A549 / group comparison")
    print("Study symbol  ", result["study_gene"])
    print("Log2 fold change", result["log2_fold_change"] or "unavailable")
    print("Standard error  ", result["standard_error"] or "unavailable")
    print("Different units and groups. These values cannot be subtracted to score accuracy.")


if __name__ == "__main__":
    main()
