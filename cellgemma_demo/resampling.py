"""Resample the released profile A as a fixed, explicitly synthetic software check."""

from __future__ import annotations

from bisect import bisect_right
import csv
import io
from itertools import accumulate
from math import expm1, log1p

from .files import DATA, require

FILE = "resampled-A.csv"
IDENTIFIER = "SYNTHETIC-A-DRAWS-30000-SEED-7"
SPEC = {
    "kind": "synthetic",
    "parent": "A",
    "method": "multinomial resampling with replacement",
    "generator": "Park-Miller 48271",
    "seed": 7,
    "draws": 30000,
    "normalized_depth": 1543,
}


def counts(parent, *, draws=SPEC["draws"], seed=SPEC["seed"]):
    """Draw artificial counts, using relative RNA levels as sampling weights."""
    require(parent.name == "A", "This demonstration uses only public control A.")
    require(type(draws) is int and 1 <= draws <= 1_000_000, "Choose 1 to 1,000,000 draws.")
    modulus = 2_147_483_647
    require(type(seed) is int and 0 < seed < modulus, "Choose a seed from 1 to 2,147,483,646.")
    # Invert log1p for *relative* weights. The original raw counts are unknown.
    cumulative = list(accumulate(map(expm1, parent.values)))
    result = [0] * len(cumulative)
    state = seed
    for _ in range(draws):
        state = (48_271 * state) % modulus
        pick = (state / modulus) * cumulative[-1]
        result[bisect_right(cumulative, pick)] += 1
    return result


def render(parent, *, draws=SPEC["draws"], seed=SPEC["seed"]):
    simulated = counts(parent, draws=draws, seed=seed)
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["gene", "synthetic_count", "synthetic_level"])
    for symbol, n in zip(parent.genes, simulated):
        level = log1p(SPEC["normalized_depth"] * n / draws)
        writer.writerow([symbol, n, format(level, ".9g")])
    return output.getvalue().encode("ascii")


def verified_values(parent):
    """Check both the sampling recipe and the file before using the simulated input."""
    body = (DATA / FILE).read_bytes()
    require(body == render(parent), "Synthetic input does not match the fixed recipe.")
    rows = csv.DictReader(io.StringIO(body.decode("ascii")))
    return [float(row["synthetic_level"]) for row in rows]
