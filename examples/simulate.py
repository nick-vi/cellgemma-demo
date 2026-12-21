"""Generate made-up arithmetic examples, with no biological assumptions or model calls."""

import argparse
import csv
import random
import sys

COLUMNS = [
    "kind",
    "label",
    "start",
    "usual_shift",
    "correction",
    "reference",
    "result",
    "net_change",
]
PRESETS = [
    ("Positive but lower", 8, -3, 2),
    ("Negative but higher", 6, 4, -1),
    ("No correction", 7, -2, 0),
    ("Floor at zero", 2, -4, 1),
]


def simulate(label, start, shift, correction):
    reference = max(0, start + shift)
    if reference + correction < 0:
        raise ValueError("The toy result must stay nonnegative.")
    result = reference + correction
    return ["synthetic", label, start, shift, correction, reference, result, result - start]


def generate(count, seed):
    """Seed fixes the initial choices. These integers have arbitrary units."""
    rng = random.Random(seed)
    for i in range(count):
        start = rng.randint(0, 12)
        shift = rng.randint(-5, 5)
        reference = max(0, start + shift)
        correction = rng.randint(max(-5, -reference), 5)
        yield simulate(f"Demo {i + 1}", start, shift, correction)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--rows", type=int, help="Generate random rows instead of the four examples")
    p.add_argument("--seed", type=int, default=7)
    args = p.parse_args()
    if args.rows is not None and not 1 <= args.rows <= 100000:
        p.error("Choose 1 to 100000 rows")
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(COLUMNS)
    if args.rows is None:
        writer.writerows(simulate(*p) for p in PRESETS)
    else:
        writer.writerows(generate(args.rows, args.seed))


if __name__ == "__main__":
    main()
