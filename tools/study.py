"""Derive the A549 study table from the exact published Tahoe-100M files."""

from __future__ import annotations

import argparse
import ast
from collections import Counter
import csv
import hashlib
import io
import math
from pathlib import Path
import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cellgemma_demo.files import DATA, ROOT, STUDY, require, retrieve, verify_inputs
from cellgemma_demo.inputs import read_controls


def column(value):
    if value is None or math.isnan(value):
        return ""
    require(math.isfinite(value), "Non-finite study estimate.")
    return format(value, ".9g")


def extract(paths):
    import pyarrow.parquet as pq

    verify_inputs()
    target = STUDY["condition"]
    samples = pq.read_table(paths["sample_metadata.parquet"]).to_pylist()
    (sample,) = [r for r in samples if r["sample"] == target["sample"]]
    condition = ast.literal_eval(sample["drugname_drugconc"])
    require(
        condition == [(target["drug"], target["concentration"], target["unit"])]
        and sample["plate"] == "plate" + target["plate"],
        "Study condition changed.",
    )
    lines = pq.read_table(paths["cell_line_metadata.parquet"]).to_pylist()
    names = {
        (r["cell_name"], r["Organ"]) for r in lines if r["Cell_ID_Cellosaur"] == target["cell_id"]
    }
    require(names == {(target["cell_line"], "Lung")}, "A549 identifier changed.")
    selection = [
        ("Cell_ID_Cellosaur", "=", target["cell_id"]),
        ("drug", "=", target["drug"]),
        ("plate", "=", target["plate"]),
        ("concentration", "=", target["concentration"]),
        ("concentration_unit", "=", target["unit"]),
    ]
    columns = [
        "gene_name",
        "log2FoldChange",
        "lfcSE",
        "padj",
        "Cell_Name_Vevo",
        "n_cells_ctrl",
        "n_cells_trt",
    ]
    rows = pq.read_table(
        paths["train-00015-of-01026.parquet"], columns=columns, filters=selection
    ).to_pylist()
    symbols = {row["gene"] for row in read_controls()}
    observed = {}
    originals = set()
    for row in rows:
        require(
            row["Cell_Name_Vevo"] == target["cell_line"]
            and row["n_cells_ctrl"] == target["n_control"]
            and row["n_cells_trt"] == target["n_treated"],
            "Group size or line mismatch.",
        )
        original = row["gene_name"]
        require(original not in originals, f"Duplicate study record {original}")
        originals.add(original)
        # Google uppercases gene symbols. Only accept unique case-insensitive matches.
        name = original.upper()
        if name in symbols:
            require(name not in observed, f"Ambiguous case conversion for {name}")
            observed[name] = (
                original,
                [column(row[key]) for key in ("log2FoldChange", "lfcSE", "padj")],
            )
    require(len(originals) == 62710, "Unexpected size for the published contrast.")
    require(set(observed) == symbols, "The two vocabularies did not align.")
    require(
        sum(key != entry[0] for key, entry in observed.items()) == 229,
        "Changed number of case-only matches.",
    )
    buf = io.StringIO(newline="")
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow(
        ["gene", "study_gene", "status", "log2_fold_change", "standard_error", "adjusted_p"]
    )
    counts = Counter()
    for item in read_controls():
        name = item["gene"]
        original, values = observed[name]
        state = "estimated" if values[0] else "unestimated"
        counts[state] += 1
        writer.writerow([name, original, state, *values])
    require(
        counts == {"estimated": 16716, "unestimated": 3004},
        "Unexpected coverage of the control gene set.",
    )
    print(
        f"{len(originals):,} study symbols. {len(observed):,} unique matches after uppercasing. {dict(counts)}"
    )
    return buf.getvalue().encode("utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local", type=Path, default=ROOT / ".cache" / "tahoe")
    parser.add_argument("--download", action="store_true", help="Fetch ~89 MB to --local")
    parser.add_argument(
        "--write", action="store_true", help="Replace data/study.csv after verification"
    )
    args = parser.parse_args()
    paths = {
        Path(key).name: retrieve(STUDY, key, args.local, download=args.download)
        for key in STUDY["files"]
    }
    result = extract(paths)
    require(
        hashlib.sha256(result).hexdigest() == STUDY["derivative_sha256"],
        "Extracted table differs from the published derivative in study.json.",
    )
    path = DATA / "study.csv"
    if args.write:
        path.write_bytes(result)
    else:
        require(path.read_bytes() == result, "The checked-in study table differs.")
    print("Study table verified.")


if __name__ == "__main__":
    main()
