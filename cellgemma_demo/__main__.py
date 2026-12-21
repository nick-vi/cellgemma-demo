"""Run or verify the public CellGemma E4B example on this computer."""

from __future__ import annotations

import argparse
from importlib.util import find_spec
import os
from pathlib import Path
import shutil
import sys

from .audit import verified_examples
from .files import MODEL, MODEL_DIR, verify_model


def cgroup_memory(root=Path("/sys/fs/cgroup"), membership=Path("/proc/self/cgroup")):
    """Return the tightest visible cgroup v2 limit, plus usage at that level."""
    try:
        rows = membership.read_text(encoding="utf-8").splitlines()
        relative = next(row[3:].lstrip("/") for row in rows if row.startswith("0::"))
    except (OSError, StopIteration, UnicodeError):
        return None
    levels = [root]
    for part in Path(relative).parts:
        if part == "..":
            break
        levels.append(levels[-1] / part)
    limits = []
    for folder in levels:
        try:
            limit = int((folder / "memory.max").read_text(encoding="ascii"))
            usage = int((folder / "memory.current").read_text(encoding="ascii"))
        except (OSError, ValueError):  # "max" is unlimited at this level.
            continue
        if limit >= 0 and usage >= 0:
            limits.append((limit, usage))
    return min(limits) if limits else None


def runtime_error(error):
    """Preserve the loader error. A missing runtime is one possible cause on Windows."""
    message = str(error)
    if sys.platform == "win32" and (
        getattr(error, "winerror", None) == 126
        or (isinstance(error, ImportError) and "dll load failed" in message.lower())
    ):
        message += (
            "\nA missing Windows runtime is one possible cause. On an x64 PC, "
            "check the Microsoft Visual C++ v14 x64 Redistributable.\n"
            "https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist\n"
            "Retry after setup. The offline index.html works without this package."
        )
    return message


def doctor(directory):
    size = sum(f["bytes"] for f in MODEL["files"].values())
    present = sum(
        (directory / k).is_file() and (directory / k).stat().st_size == v["bytes"]
        for k, v in MODEL["files"].items()
    )
    disk = next(p for p in (directory, *directory.resolve().parents) if p.is_dir())
    print(f"Model directory: {directory}")
    print(f"{present} of {len(MODEL['files'])} files have the expected size (no hash check).")
    print(
        f"Full model download {size / 1e9:.2f} GB. Free disk {shutil.disk_usage(disk).free / 1e9:.1f} GB."
    )
    missing = [
        p
        for p in ("torch", "transformers", "numpy", "safetensors", "accelerate", "psutil")
        if not find_spec(p)
    ]
    if missing:
        print("Missing model packages:", ", ".join(missing))
        print("Use uv sync --locked --extra model to set up the project environment.")
        return
    import torch
    from .runner import available_device
    import psutil

    memory = psutil.virtual_memory()
    print(
        f"Installed RAM {memory.total / 2**30:.1f} GiB. Available now {memory.available / 2**30:.1f} GiB."
    )
    available = memory.available
    cgroup = cgroup_memory() if sys.platform == "linux" else None
    if cgroup:
        limit, usage = cgroup
        print(
            f"Linux cgroup limit {limit / 2**30:.1f} GiB. Current usage {usage / 2**30:.1f} GiB, including cache."
        )
        available = min(available, max(0, limit - usage))
    print("Automatic device:", available_device("auto", torch))
    if torch.cuda.is_available():
        free, total = torch.cuda.mem_get_info()
        print(f"CUDA memory {total / 2**30:.1f} GiB. Available now {free / 2**30:.1f} GiB.")
        print("bfloat16 supported:", torch.cuda.is_bf16_supported())
    if available < 16 * 2**30 and not torch.cuda.is_available():
        print(
            "Memory may be too limited for 14.4 GiB of weights plus generation. Check free RAM and any container limit."
        )
    print("PyTorch", torch.__version__, "CPU available. Memory capacity has not been tested.")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    actions = cli.add_subparsers(dest="action", required=True)
    check = actions.add_parser(
        "verify", help="Check data, provenance, tokens, ranks and all numerical results"
    )
    check.add_argument(
        "folder", nargs="?", type=Path, help="One run folder. Omit for all packaged runs."
    )
    check.add_argument(
        "--decode",
        action="store_true",
        help="Run the small decoder again (requires model packages)",
    )
    check.add_argument(
        "--tokenizer-dir", type=Path, help="Also decode saved IDs with a local tokenizer"
    )
    inspect = actions.add_parser(
        "doctor", help="Report dependencies, disk space and device availability"
    )
    fetch = actions.add_parser(
        "fetch", help="Fetch and verify the model files or resume a partial download"
    )
    fetch.add_argument(
        "--tokenizer-only",
        action="store_true",
        help="Fetch only the three files needed to check saved tokens (~41 MB)",
    )
    predict = actions.add_parser("run", help="Generate a new full prediction and an offline guide")
    restore = actions.add_parser(
        "recover", help="Retry decoding a saved generation.json in a new folder"
    )
    restore.add_argument("folder", type=Path, help="Folder with a complete raw generation")
    restore.add_argument("--output", type=Path, required=True, help="New result folder")
    for parser in (inspect, fetch, predict, restore):
        parser.add_argument("--model-dir", type=Path, default=MODEL_DIR)
    predict.add_argument(
        "--fetch", action="store_true", help="Allow downloading missing model files (~15.5 GB)"
    )
    predict.add_argument("--device", choices=("auto", "cpu", "mps", "cuda"), default="auto")
    predict.add_argument(
        "--profile",
        choices=list("ABCS"),
        default="A",
        help="A, B and C use observed profiles. S is a synthetic resampling of A.",
    )
    predict.add_argument("--precision", choices=("bf16", "fp32"), default="bf16")
    predict.add_argument("--seed", type=int, default=42)
    predict.add_argument(
        "--max-new-tokens",
        type=int,
        choices=(8192, 16384),
        default=8192,
        help="8192 follows Google’s release. 16384 is an extended diagnostic.",
    )
    predict.add_argument("--threads", type=int, default=min(os.cpu_count() or 1, 8))
    predict.add_argument(
        "--output", type=Path, help="New directory. Defaults to runs/<UTC timestamp>."
    )
    args = cli.parse_args()
    try:
        if args.action == "doctor":
            doctor(args.model_dir)
        elif args.action == "verify":
            for path, info in verified_examples(
                args.folder, decode=args.decode, tokenizer_dir=args.tokenizer_dir
            ):
                print(
                    f"Verified {path.name} / profile {info['profile']} / {info['n_genes']:,} predictions. "
                    f"Stop reason: {info['generation']['stop_reason']}."
                )
                if "synthetic_input" in info:
                    print("This is a synthetic resampling of A. There is no measured response.")
                if info["tags"].get("roundoff_to_zero"):
                    print("Roundoff at zero. Original values:", info["tags"]["roundoff_to_zero"])
                cfg = info["generation"]
                if cfg["stop_reason"] == "length":
                    print("The model reached the output limit. Some signed names may be missing.")
                if cfg["input_tokens"] + cfg["generated_tokens"] > 16_384:
                    print("This diagnostic exceeded the 16,384-token training window.")
        elif args.action == "fetch":
            verify_model(args.model_dir, download=True, tokenizer_only=args.tokenizer_only)
            print(
                "Tokenizer files verified." if args.tokenizer_only else "All model files verified."
            )
        elif args.action == "recover":
            from .runner import recover

            recover(args)
        else:
            from .runner import run

            run(args)
    except ModuleNotFoundError as exc:
        cli.exit(2, f"{exc}. Use uv sync --locked --extra model.\n")
    except (ImportError, OSError, ValueError, KeyError, TypeError) as exc:
        cli.exit(2, runtime_error(exc) + "\n")


if __name__ == "__main__":
    main()
