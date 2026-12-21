"""Make a synthetic count column from the fixed public control A. No model required."""

from __future__ import annotations

import argparse
import csv
import io
from pathlib import Path
import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cellgemma_demo.files import DATA
from cellgemma_demo.inputs import read_profile
from cellgemma_demo.resampling import FILE, SPEC, render


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--draws", type=int, default=SPEC["draws"], help="1 to 1,000,000")
    cli.add_argument("--seed", type=int, default=SPEC["seed"])
    cli.add_argument("--output", type=Path, help="New CSV path. Defaults to an in-memory check.")
    args = cli.parse_args()
    original = read_profile(SPEC["parent"])
    try:
        body = render(original, draws=args.draws, seed=args.seed)
        if args.output:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            with args.output.open("xb") as handle:
                handle.write(body)
            print("Wrote synthetic data to", args.output)
        elif args.draws == SPEC["draws"] and args.seed == SPEC["seed"]:
            if body != (DATA / FILE).read_bytes():
                cli.error("Resampled data differ from the packaged CSV.")
            print("The generated CSV matches the packaged synthetic input byte for byte.")
    except (OSError, ValueError) as error:
        cli.error(str(error))
    rows = list(csv.DictReader(io.StringIO(body.decode("ascii"))))
    assert sum(int(row["synthetic_count"]) for row in rows) == args.draws
    active = sum(int(row["synthetic_count"]) > 0 for row in rows)
    initial = sum(x > 0 for x in original.values)
    print(f"Seed {args.seed}. {args.draws:,} draws over {len(rows):,} genes.")
    print(f"Positive levels in the measured profile: {initial:,}. In the simulation: {active:,}.")
    print(f"Of the original positive levels, {initial - active:,} received zero draws.")
    print("Synthetic input tests a software pipeline. It provides no measured response.")


if __name__ == "__main__":
    main()
