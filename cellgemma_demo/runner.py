"""Local inference for a fixed, public example. Nothing is uploaded."""

from __future__ import annotations

import gc
import importlib.metadata
import json
import os
from importlib.util import find_spec
from pathlib import Path
import platform
import shutil
import sys
from time import perf_counter
from datetime import datetime, timezone
from tempfile import mkdtemp

from .decoder import as_csv, reconstruct
from .files import DATA, MODEL, ROOT, STUDY, require, sha256, verify_model
from .inputs import prompt_for, read_profile
from . import resampling


def available_device(requested, torch):
    available = {
        "cpu": True,
        "cuda": torch.cuda.is_available(),
        "mps": torch.backends.mps.is_available(),
    }
    if requested == "auto":
        return next(k for k in ("cuda", "mps", "cpu") if available[k])
    require(available.get(requested), f"Device {requested} is unavailable. Use --device cpu.")
    return requested


def synchronize(torch, device):
    if device == "mps":
        torch.mps.synchronize()
    elif device == "cuda":
        torch.cuda.synchronize()


class Progress:
    """Report progress without streaming partial predictions into the results."""

    def __init__(self, torch, device):
        self.torch, self.device = torch, device
        self.memory = {}
        self.sample_memory()
        self.count = -1  # generate sends the prompt once, before generated tokens
        self.started = self.last = perf_counter()

    def sample_memory(self):
        if self.device == "mps":
            mps = self.torch.mps
            for name, measure in (
                ("mps_driver_sampled_max_bytes", mps.driver_allocated_memory),
                ("mps_tensors_sampled_max_bytes", mps.current_allocated_memory),
            ):
                self.memory[name] = max(self.memory.get(name, 0), int(measure()))
        elif self.device == "cuda":
            self.memory["cuda_tensor_peak_bytes"] = int(self.torch.cuda.max_memory_allocated())

    def put(self, item):
        self.count += 1
        now = perf_counter()
        if self.count == 0:
            if self.device == "cpu":
                print(
                    "  Reading the prompt on CPU. The first token can take many minutes.",
                    file=sys.stderr,
                    flush=True,
                )
        elif now - self.last >= 20 or self.count == 1:
            self.sample_memory()
            unit = "token" if self.count == 1 else "tokens"
            seconds = now - self.started
            print(
                f"  {self.count:,} new {unit} after {seconds:,.1f} s",
                file=sys.stderr,
                flush=True,
            )
            self.last = now

    def end(self):
        self.sample_memory()


def peak_rss():
    """Maximum process RSS. Device allocations need separate measurement."""
    if sys.platform == "win32":
        import psutil

        return getattr(psutil.Process().memory_info(), "peak_wset", None)
    import resource

    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return int(rss if sys.platform == "darwin" else rss * 1024)


def generate(prompt, model_dir, device, precision, seed, threads, max_tokens):
    # Work entirely from verified local files. No Hub tracking or downloaded code.
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    os.environ["TOKENIZERS_PARALLELISM"] = "false"
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    torch.set_num_threads(threads)
    device = available_device(device, torch)
    dtype = {"bf16": torch.bfloat16, "fp32": torch.float32}[precision]
    if device == "cuda" and dtype == torch.bfloat16:
        require(torch.cuda.is_bf16_supported(), "This CUDA device needs --precision fp32 or CPU.")
    print(f"Loading CellGemma E4B on {device}, {precision}.", file=sys.stderr, flush=True)
    begin = perf_counter()
    tokenizer = AutoTokenizer.from_pretrained(
        model_dir, local_files_only=True, trust_remote_code=False
    )
    model, report = AutoModelForCausalLM.from_pretrained(
        model_dir,
        dtype=dtype,
        device_map={"": device},
        local_files_only=True,
        trust_remote_code=False,
        use_safetensors=True,
        output_loading_info=True,
    )
    model.eval()
    issues = {k: len(v) for k, v in report.items() if v}
    require(not issues, f"Model did not load cleanly: {issues}")
    require(all(p.device.type == device for p in model.parameters()), "Unexpected model device.")
    require(model.dtype == dtype, "Unexpected model precision.")
    require(
        model.generation_config.top_k == 64 and model.generation_config.top_p == 0.95,
        "Unexpected sampling defaults.",
    )
    parameters = sum(p.numel() for p in model.parameters())
    inputs = tokenizer(prompt, return_tensors="pt", add_special_tokens=False).to(device)
    prompt_length = inputs["input_ids"].shape[1]
    stops = [tokenizer.eos_token_id, tokenizer.convert_tokens_to_ids("<turn|>")]
    require(
        stops == [1, 106] and tokenizer.convert_ids_to_tokens(stops[1]) == "<turn|>",
        "Unexpected stop tokens.",
    )
    synchronize(torch, device)
    loaded = perf_counter()
    torch.manual_seed(seed)
    print(f"Generating from {prompt_length:,} input tokens.", file=sys.stderr, flush=True)
    progress = Progress(torch, device)
    with torch.inference_mode():
        output = model.generate(
            **inputs,
            max_new_tokens=max_tokens,
            do_sample=True,
            temperature=0.7,
            pad_token_id=tokenizer.pad_token_id,
            eos_token_id=stops,
            streamer=progress,
        )
    synchronize(torch, device)
    end = perf_counter()
    progress.sample_memory()
    ids = output[0, prompt_length:].tolist()
    require(ids, "The model generated no tokens.")
    text = tokenizer.decode(ids, skip_special_tokens=True).strip()
    reason = {stops[0]: "eos", stops[1]: "end_of_turn"}.get(ids[-1], "length")
    require(reason != "length" or len(ids) == max_tokens, "Unrecognized stop reason.")
    details = {
        "device": device,
        "precision": precision,
        "threads": threads,
        "seed": seed,
        "sampling": True,
        "temperature": 0.7,
        "top_k": model.generation_config.top_k,
        "top_p": model.generation_config.top_p,
        "max_new_tokens": max_tokens,
        "stop_ids": stops,
        "stop_reason": reason,
        "input_tokens": prompt_length,
        "generated_tokens": len(ids),
        "model_parameters": parameters,
        "architecture": type(model).__name__,
        "process_peak_rss_bytes": peak_rss(),
        **progress.memory,
        "seconds_to_load": round(loaded - begin, 3),
        "seconds_to_generate": round(end - loaded, 3),
    }
    print(f"{len(ids):,} generated tokens. Stop reason: {reason}.", file=sys.stderr, flush=True)
    del output, inputs, model
    gc.collect()
    if device == "mps":
        torch.mps.empty_cache()
    elif device == "cuda":
        torch.cuda.empty_cache()
    return text, ids, details


def runtime():
    return {
        "system": platform.system(),
        "architecture": platform.machine(),
        "python": platform.python_version(),
        **{
            package: importlib.metadata.version(package)
            for package in ("torch", "transformers", "safetensors", "accelerate", "numpy")
        },
    }


def write_run(folder, profile, prompt, response, ids, settings, started):
    header = {
        "schema": 1,
        "started_utc": started,
        "model": "google/cellgemma-e4b",
        "revision": MODEL["revision"],
        "decoder": "tahoe",
        "profile": profile.name,
        "profile_id": profile.identifier,
        "n_genes": len(profile.genes),
        "condition": {
            key: STUDY["condition"][key]
            for key in ("cell_id", "cell_line", "drug", "concentration", "unit")
        },
        "generation": settings,
        "runtime": runtime(),
        "source_sha256": {
            name: sha256(DATA / name)
            for name in (
                "controls.csv",
                "model.json",
                "tahoe/config.json",
                "tahoe/model.safetensors",
                "tahoe/mean_delta_global.json",
            )
        },
        "sha256": {},
    }
    if profile.name == "S":
        header["synthetic_input"] = resampling.SPEC
        header["source_sha256"][resampling.FILE] = sha256(DATA / resampling.FILE)
    files = {
        "prompt.txt": prompt.encode("utf-8"),
        "response.txt": (response + "\n").encode("utf-8"),
        "tokens.json": (json.dumps(ids, separators=(",", ":")) + "\n").encode("ascii"),
    }
    for name, payload in files.items():
        (folder / name).write_bytes(payload)
        header["sha256"][name] = sha256(folder / name)
    # Keep the expensive raw generation available even if numerical decoding fails.
    partial = folder / "generation.json"
    partial.write_bytes((json.dumps(header, indent=2, allow_nan=False) + "\n").encode("utf-8"))
    write_decoded(folder, profile, response, header)
    partial.unlink()


def write_decoded(folder, profile, response, header):
    rows, stats = reconstruct(profile, response)
    if stats.get("roundoff_to_zero"):
        print(
            "Single-step cancellation at zero. Raw values recorded in run.json:",
            stats["roundoff_to_zero"],
            file=sys.stderr,
        )
    header["tags"] = stats
    table = folder / "predictions.csv"
    table.write_bytes(as_csv(rows))
    header["sha256"][table.name] = sha256(table)
    (folder / "run.json").write_bytes(
        (json.dumps(header, indent=2, allow_nan=False) + "\n").encode("utf-8")
    )


def recover(args):
    """Retry only numerical decoding after a completed generation failed to save."""
    from .audit import PAYLOADS, verify_run

    folder = args.output
    require(not folder.exists(), f"{folder} already exists. Choose a new --output folder.")
    original = args.folder / "generation.json"
    saved = original.read_bytes()
    header = json.loads(saved)
    raw = PAYLOADS - {"predictions.csv"}
    require(set(header["sha256"]) == raw, "Unexpected raw generation file list.")
    for name in raw:
        require(sha256(args.folder / name) == header["sha256"][name], f"Changed file: {name}")
    profile = read_profile(header["profile"])
    require(
        header["revision"] == MODEL["revision"] and header["profile_id"] == profile.identifier,
        "This generation does not match the model and profile.",
    )
    verify_model(args.model_dir, tokenizer_only=True)
    folder.parent.mkdir(parents=True, exist_ok=True)
    staged = Path(mkdtemp(prefix=folder.name + ".partial-", dir=folder.parent))
    try:
        for name in raw:
            shutil.copyfile(args.folder / name, staged / name)
        (staged / "generation.json").write_bytes(saved)
        header["sha256"]["generation.json"] = sha256(staged / "generation.json")
        header["reconstruction"] = {
            "started_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "runtime": runtime(),
        }
        response = (staged / "response.txt").read_text(encoding="utf-8").strip()
        write_decoded(staged, profile, response, header)
        verify_run(staged, tokenizer_dir=args.model_dir, decode=True)
        require(not folder.exists(), "Result directory already exists.")
        staged.rename(folder)
    except BaseException:
        print(f"Unverified files kept for inspection in {staged}", file=sys.stderr)
        raise
    print("Reconstructed the saved response. No new model generation was performed.")
    finish(folder, header["generation"])


def run(args):
    from .audit import verify_run

    now = datetime.now(timezone.utc)
    folder = args.output or ROOT / "runs" / now.strftime("%Y%m%dT%H%M%SZ")
    require(not folder.exists(), f"{folder} already exists. Choose a new --output folder.")
    require(1 <= args.threads <= 256 and 0 <= args.seed < 2**32, "Invalid thread count or seed.")
    if args.fetch:
        missing = [
            name
            for name in ("torch", "numpy", "transformers", "safetensors", "accelerate", "psutil")
            if not find_spec(name)
        ]
        require(
            not missing,
            "Install the model packages before downloading. Missing: " + ", ".join(missing),
        )
        import torch

        device = available_device(args.device, torch)
        if device == "cuda" and args.precision == "bf16":
            require(
                torch.cuda.is_bf16_supported(), "This CUDA device needs --precision fp32 or CPU."
            )
    print("Verifying the model files.", file=sys.stderr, flush=True)
    verify_model(args.model_dir, download=args.fetch)
    folder.parent.mkdir(parents=True, exist_ok=True)
    profile = read_profile(args.profile)
    if profile.name == "S":
        print("Using simulated input S resampled from profile A. No measured target is available.")
    prompt = prompt_for(profile)
    response, ids, details = generate(
        prompt,
        args.model_dir,
        args.device,
        args.precision,
        args.seed,
        args.threads,
        args.max_new_tokens,
    )
    staged = Path(mkdtemp(prefix=folder.name + ".partial-", dir=folder.parent))
    try:
        write_run(
            staged, profile, prompt, response, ids, details, now.isoformat(timespec="seconds")
        )
        verify_run(staged, tokenizer_dir=args.model_dir)
        require(not folder.exists(), "Result directory already exists.")
        staged.rename(folder)
    except BaseException:
        print(f"Unverified files kept for inspection in {staged}", file=sys.stderr)
        raise
    finish(folder, details)


def finish(folder, details):
    print(f"Verified run saved in {folder}", flush=True)
    if details["input_tokens"] + details["generated_tokens"] > 16_384:
        print(
            "Warning: this diagnostic exceeded CellGemma's 16,384-token training window.",
            file=sys.stderr,
        )
    if details["stop_reason"] == "length":
        print(
            "Warning: generation hit the token limit. The tag list may be incomplete.",
            file=sys.stderr,
        )
    # Keep the raw result even if a future change to the guide breaks the HTML build.
    from tools.build import build

    (folder / "index.html").write_bytes(build(folder))
    print("Open", folder / "index.html")
