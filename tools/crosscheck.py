"""Check our implementation against a separately published, fixed model response."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cellgemma_demo.decoder import reconstruct
from cellgemma_demo.files import DATA, ROOT, require, retrieve
from cellgemma_demo.inputs import read_profile

REFERENCE = json.loads((DATA / "benchmark.json").read_text(encoding="utf-8"))


def compare(paths):
    import numpy as np

    runs = json.loads(paths["raw_runs.json"].read_text(encoding="utf-8"))
    (run,) = [
        r
        for r in runs
        if r["phase"] == "timed"
        and all(r[key] == value for key, value in REFERENCE["selection"].items())
    ]
    require(run["generate"]["hit_max_new_tokens"], "Reference truncation flag changed.")
    profile = read_profile("A")
    with np.load(paths["tahoe_panobinostat_run1_vectors.npz"], allow_pickle=False) as recorded:
        prediction = recorded["expr"].astype(np.float64)
        net = recorded["lfc"].astype(np.float64)
    require(prediction.shape == net.shape == (len(profile.genes),), "Wrong reference shape.")
    before_error = np.max(np.abs(prediction - net - profile.values))
    require(before_error < 1e-6, "The reference run does not reconstruct control A.")
    rows, tags = reconstruct(profile, run["text"])
    require(
        tags["distinct_genes"] == 3772 and tags["positive"] + tags["negative"] == 4096,
        "Unexpected tag parsing.",
    )
    y_error = np.max(np.abs(np.array([row["prediction"] for row in rows]) - prediction))
    d_error = np.max(np.abs(np.array([row["net_change"] for row in rows]) - net))
    require(y_error < 1e-5 and d_error < 1e-5, "Decoder output differs from the reference.")
    print(f"Checked {len(rows):,} genes in Pratik Gandhi's reference recording (CC BY 4.0).")
    print(
        f"Maximum absolute errors: control {before_error:.3g}, prediction {y_error:.3g}, change {d_error:.3g}."
    )
    print("Checks reconstruction only. The reference generation reached its token limit.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local", type=Path, default=ROOT / ".cache" / "crosscheck")
    parser.add_argument(
        "--download", action="store_true", help="Read two pinned data files (~0.5 MB)"
    )
    args = parser.parse_args()
    compare(
        {
            Path(key).name: retrieve(REFERENCE, key, args.local, download=args.download)
            for key in REFERENCE["files"]
        }
    )


if __name__ == "__main__":
    main()
