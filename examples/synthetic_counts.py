"""A tiny genes-by-cells table for testing an import or a chart. No real gene symbols."""
import argparse
import csv
import random
import sys

# These arbitrary weights make some toy labels more frequent than others.
WEIGHTS = (12, 8, 5, 3, 2, 1, 1, 1)


def toy_counts(cells=3, draws=30, seed=7):
    """Sample labels like colored beads from a bag, with replacement."""
    if not (1 <= cells <= 1000 and 1 <= draws <= 10000):
        raise ValueError("Use 1 to 1000 cells and 1 to 10000 draws per cell.")
    rng = random.Random(seed)
    genes = [f"TOY_{i + 1:02d}" for i in range(len(WEIGHTS))]
    columns = []
    for _ in range(cells):
        labels = rng.choices(genes, weights=WEIGHTS, k=draws)
        columns.append([labels.count(gene) for gene in genes])
    yield ["fictional_gene"] + [f"synthetic_{i + 1}" for i in range(cells)]
    for i, gene in enumerate(genes):
        yield [gene] + [column[i] for column in columns]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cells", type=int, default=3)
    parser.add_argument("--draws", type=int, default=30)
    parser.add_argument("--seed", type=int, default=7)
    options = parser.parse_args()
    try:
        csv.writer(sys.stdout, lineterminator="\n").writerows(
            toy_counts(options.cells, options.draws, options.seed))
    except ValueError as error:
        parser.error(str(error))
