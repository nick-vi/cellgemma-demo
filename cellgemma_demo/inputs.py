"""Prepare the public A549 example. No user-provided perturbations or samples."""

from __future__ import annotations

import csv
from dataclasses import dataclass
import json
from math import isfinite

from .files import DATA, MODEL, require, verify_inputs

# Prompt schema and fixed demonstration text from Google DeepMind's CellGemma E4B
# model card, Apache-2.0. See docs/sources.md for the exact version.
TASK = (
    "Examine how the single-cell sample, captured in 'Source:', responds "
    "transcriptionally to the perturbation under the stated experimental "
    "conditions. You are given the dataset-wide average prediction in 'Mean "
    "Global prediction:' and you need to predict the residual from that mean "
    "to the true final expression."
)
EXAMPLE = (
    "Drug name: Panobinostat\n"
    "Drug SMILES: Cc1[nH]c2ccccc2c1CCNCc1ccc(/C=C/C(=O)NO)cc1\n"
    "Concentration: 0.5 uM"
)


@dataclass(frozen=True)
class Profile:
    name: str
    identifier: str
    genes: list[str]
    values: list[float]
    shifts: list[float]


def read_controls():
    with (DATA / "controls.csv").open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def read_profile(letter="A"):
    if letter == "S":
        from .resampling import IDENTIFIER, verified_values

        parent = read_profile("A")
        return Profile("S", IDENTIFIER, parent.genes, verified_values(parent), parent.shifts)
    verify_inputs()
    subset = MODEL["example"]
    require(letter in subset["profiles"], "Choose measured profile A, B or C, or simulated S.")
    table = read_controls()
    means = json.loads((DATA / "tahoe/mean_delta_global.json").read_text(encoding="utf-8"))
    genes = [row["gene"] for row in table]
    require(
        len(genes) == len(set(genes)) == subset["gene_count"] and set(genes) == set(means),
        "Profile and reference gene axes differ.",
    )
    values = [float(row["control_" + letter]) for row in table]
    shifts = [means[gene] for gene in genes]
    require(
        all(isfinite(v) and v >= 0 for v in values) and all(map(isfinite, shifts)),
        "Invalid control or reference.",
    )
    return Profile(letter, subset["profiles"][letter], genes, values, shifts)


def arrays(profile):
    import numpy as np

    control = np.asarray(profile.values, dtype=np.float32)
    shifts = np.asarray(profile.shifts, dtype=np.float32)
    return control, shifts, np.maximum(0.0, control + shifts)


def prompt_for(profile):
    """Use the release's NumPy sorting convention, including its tie behaviour."""
    import numpy as np

    def rank(values):
        indices = np.argsort(values)[::-1]
        return " ".join(profile.genes[i] for i in indices[values[indices] > 0][:1000])

    control, _, reference = arrays(profile)
    return (
        f"<bos><|turn>user\n{TASK}\n\n{EXAMPLE}\n\nSource: {rank(control)}\n\n"
        f"Mean Global prediction: {rank(reference)}\nTarget: <turn|>\n<|turn>model\n"
    )
