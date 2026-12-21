"""Optional. Rebuild two teaching CSVs from four exact public files. No inference."""
import argparse
import csv
import hashlib
import io
import json
from math import isfinite
from pathlib import Path
import struct
from urllib.request import urlopen
from zipfile import ZipFile

DATA = Path(__file__).resolve().parents[1] / "data"
N = 19_720


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fetch_files(manifest, folder):
    """Only parse exact verified files. No upstream code is executed."""
    files = {}
    for source in ("google", "recording"):
        item = manifest[source]
        for relative, sha in item["files"].items():
            name = Path(relative).name
            if folder is None:
                url = f"{item['repository']}/resolve/{item['revision']}/{relative}"
                print("Reading", relative)
                with urlopen(url, timeout=90) as response:
                    content = response.read(70_000_001)
                require(len(content) <= 70_000_000, "Unexpectedly large download")
            else:
                content = (folder / name).read_bytes()
            require(hashlib.sha256(content).hexdigest() == sha, f"Unexpected bytes for {relative}")
            files[name] = content
    return files


def vector(archive, name):
    """Read just the two pinned little-endian float32 arrays. Never unpickle data."""
    raw = archive.read(name + ".npy")
    require(raw[:6] == b"\x93NUMPY" and raw[6:8] == b"\x01\x00", "Unexpected NPY version")
    start = 10 + struct.unpack_from("<H", raw, 8)[0]
    header = raw[10:start].decode("ascii").strip()
    require(header == "{'descr': '<f4', 'fortran_order': False, 'shape': (19720,), }",
            "Unexpected type or dimensions")
    return struct.unpack(f"<{N}f", raw[start:])


def f32(value):
    return struct.unpack("<f", struct.pack("<f", value))[0]


def as_csv(header, rows):
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(header)
    writer.writerows(rows)
    return output.getvalue().encode("utf-8")


def extract(files, selection):
    controls = json.loads(files["controls_sample.json"])
    block = controls[selection["dataset"]]
    genes, cells = block["genes"], block["cells"][:3]
    require([c["cell_id"] for c in cells] == selection["controls"], "Control identity mismatch")
    values = [c["expression"] for c in cells]
    require(len(genes) == len(set(genes)) == N and all(len(v) == N for v in values),
            "Wrong control gene axis")
    require(all(isfinite(x) and x >= 0 for col in values for x in col), "Invalid control value")
    mean = json.loads(files["mean_delta_global.json"])
    require(set(genes) == set(mean), "Mean and control vocabulary mismatch")
    runs = json.loads(files["raw_runs.json"])
    run, = (r for r in runs if r["phase"] == "timed" and all(
        r[k] == selection[k] for k in ("dataset", "task", "label", "run_index")))
    require(run["generate"]["hit_max_new_tokens"] and run["generate"]["output_tokens"] == 8192,
            "Recording length differs from the example")
    tags = run["text"].split()
    require(len(tags) == 4096 and all(t[0] in "+-" and t[1:] in mean for t in tags),
            "Unexpected recorded tag format")
    with ZipFile(io.BytesIO(files["tahoe_panobinostat_run1_vectors.npz"])) as archive:
        predicted, change = vector(archive, "expr"), vector(archive, "lfc")
    original = values[selection["paired_control_index"]]
    # The publisher defines lfc as decoded expression minus the control.
    # Use the whole vector, including zeros, to check that the selected input fits.
    error = max(abs((y - delta) - x) for x, y, delta in zip(original, predicted, change))
    require(all(isfinite(x) and isfinite(y) and x >= 0 for x, y in zip(predicted, change))
            and error < 1e-6, "The vectors do not reconstruct this control")
    print(f"Matched {N:,} values, maximum absolute discrepancy {error:.3g}")
    rows = []
    for gene in selection["genes"]:
        j = genes.index(gene)
        hits = [(i + 1, tag[0]) for i, tag in enumerate(tags) if tag[1:] == gene]
        require(len(hits) <= 1, "A repeated tag needs separate interpretation")
        position, sign = hits[0] if hits else ("", "")
        x, offset = f32(original[j]), f32(mean[gene])
        reference = max(0.0, f32(x + offset))
        effect = predicted[j] - reference
        require((sign == "+" and effect > 0) or (sign == "-" and effect < 0)
                or (not sign and abs(effect) < 1e-6), "Check tag and decoded value")
        rows.append([gene, sign, position, *[f"{v:.9f}" for v in (
            x, offset, reference, predicted[j], effect, change[j])]])
    return {
        "controls.csv": as_csv(["gene", "control_A", "control_B", "control_C"],
                               zip(genes, *values)),
        "recording.csv": as_csv(["gene", "sign", "tag_position", "control_A", "mean_shift",
                                 "reference", "prediction", "correction", "net_change"], rows)
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    inputs = p.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--download", action="store_true", help="Read ~67 MB from Hugging Face once")
    inputs.add_argument("--local", type=Path, help="Directory holding the four original basenames")
    p.add_argument("--write", action="store_true", help="Replace the two CSVs after all checks")
    args = p.parse_args()
    manifest = json.loads((DATA / "sources.json").read_text(encoding="utf-8"))
    files = fetch_files(manifest, args.local)
    outputs = extract(files, manifest["selection"])
    for name, payload in outputs.items():
        path = DATA / name
        if args.write:
            path.write_bytes(payload)
        else:
            require(path.read_bytes() == payload, f"Changed derived data in {name}")
        print(name, hashlib.sha256(payload).hexdigest())


if __name__ == "__main__":
    main()
