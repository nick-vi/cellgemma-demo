"""Fetch just the pinned public files. Verification works without an ML runtime."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import hashlib
from http.client import HTTPException
import json
import re
import shutil
import sys
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
MODEL_DIR = ROOT / ".cache" / "model"
MODEL = json.loads((DATA / "model.json").read_text(encoding="utf-8"))
STUDY = json.loads((DATA / "study.json").read_text(encoding="utf-8"))


def require(test, message):
    if not test:
        raise ValueError(message)


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(4 * 1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def check(path, spec):
    require(path.is_file(), f"Missing {path.name}. Fetch the required files first.")
    require(path.stat().st_size == spec["bytes"], f"Incorrect length for {path.name}.")
    require(sha256(path) == spec["sha256"], f"SHA-256 mismatch for {path.name}.")


def verify_inputs():
    expected = MODEL["example"]["control_sha256"]
    require(sha256(DATA / "controls.csv") == expected, "Control data do not match the sample.")
    for rel, spec in MODEL["inputs"].items():
        if rel.startswith("decoders/"):
            check(DATA / "tahoe" / Path(rel).name, spec)


def _transfer(url, partial, size):
    start = partial.stat().st_size if partial.is_file() else 0
    if start == size:
        return
    require(start < size, f"{partial.name} is larger than expected.")
    headers = {"Range": f"bytes={start}-"} if start else {}
    with urlopen(Request(url, headers=headers), timeout=90) as response:
        if response.status == 206:
            pattern = rf"bytes {start}-[0-9]+/{size}"
            require(
                re.fullmatch(pattern, response.headers.get("Content-Range", "")),
                "Unexpected byte range. Refusing to append.",
            )
        elif response.status == 200:
            start = 0  # The host returned the full file instead of a range.
        else:
            raise OSError(f"Unexpected download status {response.status}")
        written, last = start, time.monotonic()
        with partial.open("ab" if start else "wb") as out:
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                written += len(chunk)
                require(written <= size, "Host returned more than the pinned file length.")
                out.write(chunk)
                if time.monotonic() - last >= 15:
                    print(
                        f"  {partial.stem} {written / 1e6:.1f} / {size / 1e6:.1f} MB",
                        file=sys.stderr,
                        flush=True,
                    )
                    last = time.monotonic()
    if written != size:
        raise OSError("Stream ended early")


def retrieve(manifest, name, directory, *, download, group="files"):
    """Use original basenames. Keep interrupted bytes separate until the hash passes."""
    directory = Path(directory)
    spec = manifest[group][name]
    dst = directory / Path(name).name
    if dst.exists() or not download:
        check(dst, spec)
        return dst
    directory.mkdir(parents=True, exist_ok=True)
    partial = dst.with_name(dst.name + ".part")
    remaining = spec["bytes"] - (partial.stat().st_size if partial.exists() else 0)
    require(shutil.disk_usage(directory).free > remaining, f"Not enough space for {dst.name}.")
    url = f"{manifest['repository']}/resolve/{manifest['revision']}/{name}"
    print("Downloading", dst.name, file=sys.stderr, flush=True)
    for attempt in range(4):
        try:
            _transfer(url, partial, spec["bytes"])
            break
        except (OSError, URLError, HTTPException) as error:
            if attempt == 3:
                raise OSError(f"Could not finish {dst.name}. Run fetch again to resume.") from error
            time.sleep(2**attempt)
    try:
        check(partial, spec)
    except ValueError as error:
        raise ValueError(f"{error} Remove the damaged partial file and retry.") from error
    partial.replace(dst)
    return dst


TOKENIZER_FILES = ("config.json", "tokenizer_config.json", "tokenizer.json")


def verify_model(directory=MODEL_DIR, *, download=False, tokenizer_only=False):
    """Restrict the model directory to the pinned model, excluding local overrides."""
    verify_inputs()
    directory = Path(directory)
    names = TOKENIZER_FILES if tokenizer_only else tuple(MODEL["files"])
    if download:
        directory.mkdir(parents=True, exist_ok=True)
        needed = 0
        for name in names:
            spec = MODEL["files"][name]
            if (directory / name).exists():
                continue
            item = directory / (name + ".part")
            remaining = spec["bytes"] - (item.stat().st_size if item.is_file() else 0)
            needed += max(remaining, 0)
        require(
            shutil.disk_usage(directory).free >= needed,
            f"Need {needed / 1e9:.2f} GB of free space to finish the download.",
        )
        with ThreadPoolExecutor(max_workers=3) as pool:
            jobs = [pool.submit(retrieve, MODEL, name, directory, download=True) for name in names]
            for job in jobs:
                job.result()
    else:
        for name in names:
            retrieve(MODEL, name, directory, download=False)
    extras = [
        p.name
        for p in directory.iterdir()
        if p.is_file()
        and p.name not in MODEL["files"]
        and (p.suffix in (".safetensors", ".py", ".bin", ".model", ".json", ".jinja"))
    ]
    require(not extras, "Use a separate model folder. Unexpected file(s): " + ", ".join(extras))
