"""Check the complete prediction and study table, including missingness and units."""

from __future__ import annotations

import csv
import json
import struct
from collections import Counter
from datetime import datetime, timezone
from math import isfinite
from pathlib import Path

from .decoder import read_tags
from .files import DATA, MODEL, STUDY, require, sha256
from .inputs import EXAMPLE, TASK, read_profile
from . import resampling

PACKAGED = DATA / "runs"
BUNDLE = PACKAGED / "A"
CHECKS = DATA / "checks"
PAYLOADS = {"prompt.txt", "response.txt", "tokens.json", "predictions.csv"}
SOURCES = {
    "controls.csv",
    "model.json",
    "tahoe/config.json",
    "tahoe/model.safetensors",
    "tahoe/mean_delta_global.json",
}


def float32(value):
    """Match the release's arithmetic without requiring NumPy for the offline check."""
    try:
        return struct.unpack("!f", struct.pack("!f", float(value)))[0]
    except OverflowError as exc:
        raise ValueError("Outside the float32 range.") from exc


def one_step_below_zero(reference):
    """Spacing above a positive float32 reference, with a negative sign."""
    bits = struct.unpack("!I", struct.pack("!f", reference))[0]
    base, higher = (struct.unpack("!f", struct.pack("!I", i))[0] for i in (bits, bits + 1))
    return base - higher


def verify_study(genes):
    path = DATA / "study.csv"
    require(
        sha256(path) == STUDY["derivative_sha256"], "Study CSV does not match its source record."
    )
    with path.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    require([r["gene"] for r in rows] == genes, "Unexpected study gene order.")
    counts = Counter()
    for row in rows:
        name, reported = row["gene"], row["study_gene"]
        require(name == reported.upper(), "Unmatched study name.")
        counts["case_adjustments"] += name != reported
        measured = row["log2_fold_change"] != ""
        require(
            row["status"] == ("estimated" if measured else "unestimated"),
            f"Invalid missing-value flag for {name}.",
        )
        counts[row["status"]] += 1
        if measured:
            require(isfinite(float(row["log2_fold_change"])), "Non-finite study estimate.")
        if row["standard_error"]:
            se = float(row["standard_error"])
            require(isfinite(se) and se >= 0, "Invalid standard error.")
        if row["adjusted_p"]:
            require(0 <= float(row["adjusted_p"]) <= 1, "Invalid adjusted p-value.")
    counts["model_symbols"] = len(rows)
    keys = ("estimated", "unestimated", "case_adjustments", "model_symbols")
    require(all(counts[k] == STUDY["coverage"][k] for k in keys), "Unexpected coverage.")


def verify_prompt(prompt, profile):
    first = f"<bos><|turn>user\n{TASK}\n\n{EXAMPLE}\n\nSource: "
    last = "\nTarget: <turn|>\n<|turn>model\n"
    require(prompt.startswith(first) and prompt.endswith(last), "Unexpected public example prompt.")
    fields = prompt[len(first) : -len(last)].split("\n\nMean Global prediction: ")
    require(len(fields) == 2, "Missing ranked prompt list.")
    control = list(map(float32, profile.values))
    baseline = [max(0.0, float32(x + float32(d))) for x, d in zip(control, profile.shifts)]
    for field, values in zip(fields, (control, baseline)):
        lookup = dict(zip(profile.genes, values))
        names = field.split()
        require(
            len(names) == len(set(names)) == 1000 and set(names) <= set(lookup),
            "Expected 1,000 distinct in-vocabulary names per prompt list.",
        )
        expected = sorted(values, reverse=True)[:1000]
        require(
            [lookup[name] for name in names] == expected,
            "A ranked list differs from the profile.",
        )


def verify_run(folder=BUNDLE, *, decode=False, tokenizer_dir=None):
    folder = Path(folder)
    info = json.loads((folder / "run.json").read_text(encoding="utf-8"))
    require(
        info["schema"] == 1
        and info["revision"] == MODEL["revision"]
        and info["model"] == "google/cellgemma-e4b"
        and info["decoder"] == "tahoe",
        "Unexpected run format, revision or decoder.",
    )
    started = datetime.fromisoformat(info["started_utc"])
    require(
        started.tzinfo == timezone.utc
        and started.isoformat(timespec="seconds") == info["started_utc"],
        "Expected a UTC start time.",
    )
    profile = read_profile(info["profile"])
    require(
        info["profile_id"] == profile.identifier and info["n_genes"] == len(profile.genes),
        "Prediction is not bound to the selected control profile.",
    )
    fields = ("cell_id", "cell_line", "drug", "concentration", "unit")
    require(
        info["condition"] == {key: STUDY["condition"][key] for key in fields},
        "Unexpected example condition.",
    )
    recovered = "reconstruction" in info
    expected_files = PAYLOADS | ({"generation.json"} if recovered else set())
    if profile.name == "S":
        require(info.get("synthetic_input") == resampling.SPEC, "Missing synthetic input recipe.")
        expected_sources = SOURCES | {resampling.FILE}
    else:
        require(
            "synthetic_input" not in info, "Measured controls cannot be relabeled as synthetic."
        )
        expected_sources = SOURCES
    require(
        set(info["sha256"]) == expected_files and set(info["source_sha256"]) == expected_sources,
        "Unexpected or missing source files.",
    )
    for location, digests in ((folder, info["sha256"]), (DATA, info["source_sha256"])):
        for filename, expected in digests.items():
            require(sha256(location / filename) == expected, f"Changed file: {filename}")
    if recovered:
        original = json.loads((folder / "generation.json").read_bytes())
        expected = {k: v for k, v in info.items() if k not in ("tags", "reconstruction")}
        expected["sha256"] = {k: info["sha256"][k] for k in PAYLOADS - {"predictions.csv"}}
        require(original == expected, "Recovery changed the original generation record.")
    verify_study(profile.genes)
    prompt = (folder / "prompt.txt").read_text(encoding="utf-8")
    verify_prompt(prompt, profile)
    response = (folder / "response.txt").read_text(encoding="utf-8").strip()
    ids = json.loads((folder / "tokens.json").read_text(encoding="ascii"))
    cfg = info["generation"]
    require(
        type(cfg["seed"]) is int
        and 0 <= cfg["seed"] < 2**32
        and type(cfg["threads"]) is int
        and 1 <= cfg["threads"] <= 256,
        "Invalid seed or thread count.",
    )
    require(
        cfg["device"] in ("cpu", "cuda", "mps") and cfg["precision"] in ("bf16", "fp32"),
        "Unexpected device or precision.",
    )
    # PyTorch counts shared weights once, and excludes the 42 layer scalar buffers.
    require(
        cfg["architecture"] == "Gemma4ForCausalLM" and cfg["model_parameters"] == 7_730_531_328,
        "Unexpected architecture or parameter count for the pinned model.",
    )
    peak = cfg["process_peak_rss_bytes"]
    require(
        (type(peak) is int and peak > 0)
        or (peak is None and info["runtime"]["system"] == "Windows"),
        "Invalid process peak memory.",
    )
    counters = {
        "mps": ("mps_driver_sampled_max_bytes", "mps_tensors_sampled_max_bytes"),
        "cuda": ("cuda_tensor_peak_bytes",),
        "cpu": (),
    }
    for kind, names in counters.items():
        for name in names:
            if cfg["device"] == kind:
                require(type(cfg.get(name)) is int and cfg[name] >= 0, "Invalid device memory.")
            else:
                require(name not in cfg, "Unexpected memory counter for this device.")
    require(
        type(cfg["input_tokens"]) is int
        and cfg["input_tokens"] > 0
        and all(
            isfinite(cfg[key]) and cfg[key] >= 0
            for key in ("seconds_to_load", "seconds_to_generate")
        ),
        "Invalid input length or timing.",
    )
    require(
        cfg["top_k"] == 64 and cfg["top_p"] == 0.95,
        "Unexpected sampling parameters for the pinned model.",
    )
    require(
        isinstance(ids, list)
        and len(ids) == cfg["generated_tokens"]
        and 0 < len(ids) <= cfg["max_new_tokens"]
        and all(type(i) is int and 0 <= i < 282240 for i in ids),
        "Invalid generated token ids.",
    )
    require(
        cfg["max_new_tokens"] in (8192, 16384)
        and cfg["temperature"] == 0.7
        and cfg["sampling"] is True,
        "Unexpected generation settings.",
    )
    stops = cfg["stop_ids"]
    require(
        stops == [1, 106] and not set(stops).intersection(ids[:-1]), "Invalid stop-token record."
    )
    reason = dict(zip(stops, ["eos", "end_of_turn"])).get(ids[-1], "length")
    require(
        reason == cfg["stop_reason"] and (reason != "length" or len(ids) == cfg["max_new_tokens"]),
        "Missing or incorrect stop reason.",
    )
    if tokenizer_dir is not None:
        from .files import verify_model
        from transformers import AutoTokenizer

        verify_model(tokenizer_dir, tokenizer_only=True)
        tokenizer = AutoTokenizer.from_pretrained(
            tokenizer_dir, local_files_only=True, trust_remote_code=False
        )
        require(
            tokenizer.decode(ids, skip_special_tokens=True).strip() == response,
            "Decoded token IDs differ from the saved text.",
        )
        require(
            len(tokenizer(prompt, add_special_tokens=False)["input_ids"]) == cfg["input_tokens"],
            "Prompt token count changed.",
        )
        require(
            stops == [tokenizer.eos_token_id, tokenizer.convert_tokens_to_ids("<turn|>")],
            "Incorrect stop tokens.",
        )
    tags, tag_counts = read_tags(response, profile.genes)
    require(
        tags and all(info["tags"][k] == v for k, v in tag_counts.items()),
        "Tag summary does not match the full response.",
    )
    selected = {t.symbol: t for t in tags}
    occurrences = Counter(t.symbol for t in tags)
    roundoff = info["tags"].get("roundoff_to_zero", {})
    require(
        isinstance(roundoff, dict) and set(roundoff) <= selected.keys(), "Invalid rounding record."
    )
    with (folder / "predictions.csv").open(encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        require(
            reader.fieldnames
            == [
                "gene",
                "control",
                "mean_shift",
                "reference",
                "tag",
                "position",
                "rank",
                "occurrences",
                "prediction",
                "correction",
                "net_change",
            ],
            "Unexpected prediction columns.",
        )
        rows = list(reader)
    require([r["gene"] for r in rows] == profile.genes, "Wrong gene axis or row count.")
    disagreements = 0
    for row, control, shift in zip(rows, profile.values, profile.shifts):
        gene = row["gene"]
        require(None not in row and None not in row.values(), f"Unexpected field count for {gene}.")
        control, shift = float32(control), float32(shift)
        ref = max(0.0, float32(control + shift))
        pred = float32(row["prediction"])
        # Nine significant digits are enough to round-trip any finite float32.
        # Verify the actual stored bytes, even for tiny nonzero levels.
        require(
            row["control"] == format(control, ".9g")
            and row["mean_shift"] == format(shift, ".9g")
            and row["reference"] == format(ref, ".9g"),
            f"Wrong control or reference for {gene}.",
        )
        require(
            isfinite(pred)
            and pred >= 0
            and row["prediction"] == format(pred, ".9g")
            and row["net_change"] == format(float32(pred - control), ".9g")
            and row["correction"] == format(pred - ref, ".9g"),
            f"Wrong result arithmetic for {gene}.",
        )
        tag = selected.get(gene)
        require(
            int(row["occurrences"]) == occurrences[gene]
            and row["tag"] == (tag.sign if tag else "")
            and row["rank"] == (str(tag.rank) if tag else "")
            and row["position"] == (str(tag.position) if tag else ""),
            f"Wrong sign, rank or position for {gene}.",
        )
        if not tag:
            require(
                ref == pred and float(row["correction"]) == 0, f"Unknown correction for {gene}."
            )
        else:
            disagreements += (pred - ref) * (1 if tag.sign == "+" else -1) < 0
        if gene in roundoff:
            require(
                ref > 0 and pred == 0 and roundoff[gene] == one_step_below_zero(ref),
                f"Wrong rounding record for {gene}.",
            )
    require(
        info["tags"]["direction_disagreements"] == disagreements, "Wrong tag disagreement count."
    )
    if decode:
        from .decoder import reconstruct

        rebuilt, _ = reconstruct(profile, response)
        error = max(
            abs(float(row["prediction"]) - other["prediction"]) for row, other in zip(rows, rebuilt)
        )
        require(error < 1e-5, f"Reconstructed predictions differ by up to {error:g}.")
        print(f"Tahoe decoder checked across {len(rows):,} genes. Maximum difference {error:.3g}.")
    return info


def verified_runs(folder=None, *, decode=False, tokenizer_dir=None):
    """Verify the three packaged examples, or one new folder chosen by its owner."""
    paths = (
        {label: PACKAGED / label for label in MODEL["example"]["profiles"]}
        if folder is None
        else {None: Path(folder)}
    )
    for label, path in paths.items():
        info = verify_run(path, decode=decode, tokenizer_dir=tokenizer_dir)
        require(label is None or info["profile"] == label, f"Expected the result for {label}.")
        yield path, info


def verified_examples(folder=None, *, decode=False, tokenizer_dir=None):
    """Check one user result, or the entire release including CPU checks."""
    primary = None
    for path, info in verified_runs(folder, decode=decode, tokenizer_dir=tokenizer_dir):
        if info["profile"] == "A":
            primary = info
        yield path, info
    if folder is not None:
        return
    simulated = PACKAGED / "S"
    sample = verify_run(simulated, decode=decode, tokenizer_dir=tokenizer_dir)
    require(sample["profile"] == "S", "Expected the separately labeled simulation.")
    yield simulated, sample
    for name, budget in (("cpu-A", 8192), ("cpu-A-extended", 16384)):
        path = CHECKS / name
        info = verify_run(path, decode=decode, tokenizer_dir=tokenizer_dir)
        cfg = info["generation"]
        require(
            info["profile"] == "A"
            and info["sha256"]["prompt.txt"] == primary["sha256"]["prompt.txt"]
            and cfg["device"] == "cpu"
            and cfg["max_new_tokens"] == budget
            and cfg["seed"] == primary["generation"]["seed"]
            and cfg["precision"] == primary["generation"]["precision"],
            f"Incorrect input or settings for {name}.",
        )
        yield path, info
