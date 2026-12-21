"""Generate a deterministic genes-by-cells practice matrix with invented labels."""

import argparse
from bisect import bisect_right
import csv
from itertools import accumulate
import sys

# Unequally common labels give examples of sampling noise and zeros.
WEIGHTS = (12, 8, 5, 3, 2, 1, 1, 1)
LIMITS = tuple(accumulate(WEIGHTS))


def toy_counts(cells=3, draws=30, seed=7):
    """Weighted draws with replacement. The browser uses this same small PRNG."""
    if not (1 <= cells <= 1000 and 1 <= draws <= 10000 and 1 <= seed <= 2147483646):
        raise ValueError("Choose 1–1000 cells, 1–10000 draws and a seed between 1 and 2147483646.")
    state = seed
    columns = []
    for _ in range(cells):
        counts = [0] * len(WEIGHTS)
        for _ in range(draws):
            state = (state * 48271) % 2147483647
            counts[bisect_right(LIMITS, (state * LIMITS[-1]) // 2147483647)] += 1
        columns.append(counts)
    yield ["fictional_gene"] + [f"synthetic_{i + 1}" for i in range(cells)]
    for i in range(len(WEIGHTS)):
        yield [f"TOY_{i + 1:02d}"] + [column[i] for column in columns]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cells", type=int, default=3)
    parser.add_argument("--draws", type=int, default=30)
    parser.add_argument("--seed", type=int, default=7)
    options = parser.parse_args()
    try:
        csv.writer(sys.stdout, lineterminator="\n").writerows(
            toy_counts(options.cells, options.draws, options.seed)
        )
    except ValueError as error:
        parser.error(str(error))
