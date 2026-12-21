"""Reconstruct one gene vector with the official, unmodified Tahoe decoder weights.

MLP and feature layout adapted from Google DeepMind's CellGemma E4B example
(Apache-2.0). See docs/sources.md. All numerical decoding runs on the CPU.
"""

from __future__ import annotations

from collections import Counter, defaultdict
import csv
from dataclasses import dataclass
import io
import json

from .files import DATA, require, verify_inputs
from .inputs import arrays


@dataclass(frozen=True)
class Tag:
    symbol: str
    sign: str
    position: int  # one-based in the original, whitespace-separated text
    rank: int  # zero-based within its own sign, after vocabulary filtering


def read_tags(text, genes):
    vocabulary = set(genes)
    separate = {"+": [], "-": []}
    skipped = []
    for position, word in enumerate(text.split(), 1):
        key = word[1:].upper()
        if word[:1] not in separate or key not in vocabulary:
            skipped.append(word)
            continue
        group = separate[word[0]]
        group.append(Tag(key, word[0], position, len(group)))
    # The published implementation writes the plus list first, then the minus list.
    tags = separate["+"] + separate["-"]
    signs = defaultdict(set)
    counts = Counter()
    for tag in tags:
        counts[tag.symbol] += 1
        signs[tag.symbol].add(tag.sign)
    return tags, {
        "positive": len(separate["+"]),
        "negative": len(separate["-"]),
        "distinct_genes": len(counts),
        "repeated_genes": sum(n > 1 for n in counts.values()),
        "both_signs": sum(len(values) > 1 for values in signs.values()),
        "ignored_words": len(skipped),
        "ignored_examples": skipped[:10],
    }


def load_decoder():
    import torch
    from torch import nn
    from safetensors.torch import load_file

    class TahoeDecoder(nn.Module):
        def __init__(self, input_dim, hidden_dims):
            super().__init__()
            self.bn0 = nn.BatchNorm1d(input_dim + 1)
            layers = [self.bn0]
            width = input_dim + 1
            for hidden in hidden_dims:
                layers.extend((nn.Linear(width, hidden), nn.ReLU()))
                width = hidden
            self.mlp = nn.Sequential(*layers, nn.Linear(width, 1))

        def forward(self, features, reference):
            eps = 1e-6
            base = reference.view(-1, 1)
            raw = self.mlp(torch.cat([features, base], dim=1))
            safe = base - torch.where(raw >= 0, eps, -eps)
            negative = safe * (torch.exp((raw / safe).clamp(max=88.0)) - 1.0)
            return torch.where(raw > 0, raw, negative) + eps

    verify_inputs()
    folder = DATA / "tahoe"
    config = json.loads((folder / "config.json").read_text(encoding="utf-8"))
    model = TahoeDecoder(**config)
    model.load_state_dict(load_file(str(folder / "model.safetensors"), device="cpu"), strict=True)
    return model.eval()


def add_corrections(genes, reference, residual):
    """Preserve the nonnegative boundary and record single-step float32 cancellation."""
    import numpy as np

    require(reference.dtype == residual.dtype == np.float32, "The decoder uses float32.")
    prediction = reference + residual
    require(np.isfinite(prediction).all(), "Non-finite decoded expression.")
    roundoff = {}
    for i in np.flatnonzero(prediction < 0):
        # The analytical result is nonnegative. Only accept exactly the next
        # float32 correction after -reference, in the direction of negative infinity.
        require(
            reference[i] > 0 and residual[i] == np.nextafter(-reference[i], np.float32(-np.inf)),
            f"Negative decoded expression outside the rounding boundary for {genes[i]}.",
        )
        roundoff[genes[i]] = float(prediction[i])
        prediction[i] = 0
    return prediction, roundoff


def reconstruct(profile, response):
    import numpy as np
    import torch

    control, shifts, reference = arrays(profile)
    tags, stats = read_tags(response, profile.genes)
    require(tags, "No in-vocabulary signed genes. No prediction was produced.")
    index = {g: i for i, g in enumerate(profile.genes)}
    task = [0.0] * 7 + [1.0]
    features = [
        [
            float(t.sign == "+"),
            float(t.rank),
            float(stats["positive"]),
            float(stats["negative"]),
            *task,
        ]
        for t in tags
    ]
    bases = [reference[index[t.symbol]] for t in tags]
    decoder = load_decoder()
    with torch.inference_mode():
        delta = (
            decoder(
                torch.tensor(features, dtype=torch.float32),
                torch.tensor(bases, dtype=torch.float32),
            )
            .flatten()
            .numpy()
        )
    residual = np.zeros_like(reference)
    chosen = {}
    for tag, value in zip(tags, delta):
        # Make repeated-index assignment explicit (last in decoder order wins).
        chosen[tag.symbol] = tag
        residual[index[tag.symbol]] = value
    prediction, roundoff = add_corrections(profile.genes, reference, residual)
    if roundoff:
        stats["roundoff_to_zero"] = roundoff
    change = prediction - control
    counts = Counter(tag.symbol for tag in tags)
    stats["direction_disagreements"] = int(
        sum(
            (prediction[index[g]] - reference[index[g]]) * (1 if t.sign == "+" else -1) < 0
            for g, t in chosen.items()
        )
    )
    rows = []
    for i, g in enumerate(profile.genes):
        tag = chosen.get(g)
        rows.append(
            {
                "gene": g,
                "control": float(control[i]),
                "mean_shift": float(shifts[i]),
                "reference": float(reference[i]),
                "tag": tag.sign if tag else "",
                "position": tag.position if tag else "",
                "rank": tag.rank if tag else "",
                "occurrences": counts[g],
                "prediction": float(prediction[i]),
                "correction": float(prediction[i]) - float(reference[i]),
                "net_change": float(change[i]),
            }
        )
    return rows, stats


def as_csv(rows):
    handle = io.StringIO(newline="")
    writer = csv.DictWriter(handle, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    for row in rows:
        writer.writerow(
            {k: format(v, ".9g") if isinstance(v, float) else v for k, v in row.items()}
        )
    return handle.getvalue().encode("utf-8")
