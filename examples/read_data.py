"""Explore measured controls and a fixed model recording. No network or ML packages."""
import argparse
import csv
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data"


def read_rows(name):
    with (DATA / name).open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def top_genes(rows, cell, limit=8):
    """Show the highest positive values. Break ties alphabetically for this lesson."""
    key = "control_" + cell
    pairs = [(r["gene"], float(r[key])) for r in rows if float(r[key]) > 0]
    return sorted(pairs, key=lambda item: (-item[1], item[0]))[:limit]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cell", choices="ABC", default="A")
    parser.add_argument("--gene", help="Look up a gene in the control and the six-row excerpt")
    args = parser.parse_args()
    rows = read_rows("controls.csv")
    if not args.gene:
        print(f"Tahoe control {args.cell} / highest eight processed RNA values")
        for gene, value in top_genes(rows, args.cell):
            print(f"{gene:14} {value:.6f}")
        return
    gene = args.gene.strip().upper()
    row = next((r for r in rows if r["gene"] == gene), None)
    if row is None:
        parser.error(f"{gene!r} is missing from the controls. A missing entry is not zero.")
    print(f"Control {args.cell} / {gene}   {float(row['control_' + args.cell]):.6f}")
    example = next((r for r in read_rows("recording.csv") if r["gene"] == gene), None)
    if args.cell != "A" or example is None:
        print("No saved prediction for this selection in the teaching excerpt.")
        return
    print("Saved model output / Pratik Gandhi / Tahoe / run 1 / CC BY 4.0")
    print("Tag", example["sign"] + gene if example["sign"] else "absent in the full output")
    for key in ("reference", "prediction", "correction", "net_change"):
        print(f"{key:14} {float(example[key]): .6f}")
    print("The treated value is a prediction. No treated measurement was supplied.")


if __name__ == "__main__":
    main()
