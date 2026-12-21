"""Offline checks for the teaching data, transformations and portable HTML."""
import csv
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from xml.etree import ElementTree

from examples.read_data import read_rows, top_genes
from examples.simulate import generate, simulate
from examples.synthetic_counts import toy_counts
from tools.build import build, content
from tools.extract import fetch_files

ROOT = Path(__file__).resolve().parents[1]


def run_example(name, *flags):
    return subprocess.run([sys.executable, str(ROOT / "examples" / name), *flags],
                          capture_output=True, text=True, encoding="utf-8", cwd=ROOT)


class DemoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.controls = read_rows("controls.csv")
        cls.recording = read_rows("recording.csv")
        cls.manifest = json.loads((ROOT / "data/sources.json").read_text(encoding="utf-8"))

    def test_source_derived_bytes(self):
        hashes = {
            "controls.csv": "f0f279a447131b40a04e6fc42600987ecd200b5f334c3610f02e5220f62bf149",
            "recording.csv": "3e25d0181446b1c272fa6d09ada369d7bcef9006f23b01c5993d9621a7817a05"
        }
        for name, digest in hashes.items():
            self.assertEqual(sha256((ROOT / "data" / name).read_bytes()).hexdigest(), digest)

    def test_changed_remote_file_refused_before_parsing(self):
        with TemporaryDirectory() as folder:
            destination = Path(folder)
            (destination / "controls_sample.json").write_bytes(b"{}")
            with self.assertRaisesRegex(ValueError, "Unexpected bytes"):
                fetch_files(self.manifest, destination)

    def test_real_rows_and_rank(self):
        self.assertEqual(len(self.controls), 19720)
        self.assertEqual(len({row["gene"] for row in self.controls}), 19720)
        guide = content()
        for i, first in enumerate(("SERPINE1", "PDE4D", "AKAP12")):
            letter = "ABC"[i]
            values = [float(r["control_" + letter]) for r in self.controls]
            self.assertTrue(all(isfinite(n) and n >= 0 for n in values))
            self.assertEqual(guide["cells"][i]["positive"], sum(n > 0 for n in values))
            self.assertEqual(top_genes(self.controls, letter), guide["cells"][i]["top"])
            self.assertEqual(guide["cells"][i]["top"][0][0], first)

    def test_recording_matches_control_and_arithmetic(self):
        controls = {row["gene"]: float(row["control_A"]) for row in self.controls}
        self.assertEqual([r["gene"] for r in self.recording], self.manifest["selection"]["genes"])
        for r in self.recording:
            x, base, pred = map(float, (r["control_A"], r["reference"], r["prediction"]))
            self.assertAlmostEqual(x, controls[r["gene"]], delta=1e-6)
            self.assertAlmostEqual(base, max(0, x + float(r["mean_shift"])), delta=1e-6)
            self.assertAlmostEqual(pred - base, float(r["correction"]), delta=1e-6)
            self.assertAlmostEqual(pred - x, float(r["net_change"]), delta=1e-6)
            self.assertEqual(r["sign"], "+" if pred > base else "-" if pred < base else "")
            self.assertEqual(bool(r["tag_position"]), bool(r["sign"]))

    def test_teaching_cases(self):
        lookup = {r["gene"]: r for r in self.recording}
        for gene in ("ZMIZ2", "PCBP2"):
            row = lookup[gene]
            self.assertLess(float(row["net_change"]) * float(row["correction"]), 0)
        self.assertEqual(lookup["GAPDH"]["sign"], "")
        self.assertNotEqual(float(lookup["GAPDH"]["net_change"]), 0)
        self.assertEqual(float(lookup["DHRS2"]["control_A"]), 0)

    def test_no_cross_cell_predictions_or_fabricated_zeros(self):
        result = run_example("read_data.py", "--gene", "zmiz2", "--cell", "B")
        self.assertEqual(result.returncode, 0)
        self.assertIn("No saved prediction", result.stdout)
        self.assertNotIn("net_change", result.stdout)
        self.assertNotEqual(run_example("read_data.py", "--gene", "TOY_01").returncode, 0)

    def test_synthetic_arithmetic_and_zero_floor(self):
        self.assertEqual(simulate("one", 8, -3, 2)[-3:], [5, 7, -1])
        self.assertEqual(simulate("two", 2, -5, 1)[-3:], [0, 1, -1])
        with self.assertRaises(ValueError):
            simulate("three", 0, 0, -1)
        rows = list(generate(50, 21))
        self.assertEqual(rows, list(generate(50, 21)))
        self.assertNotEqual(rows, list(generate(50, 22)))
        for kind, _, x, shift, extra, base, pred, net in rows:
            self.assertEqual(kind, "synthetic")
            self.assertEqual((base, pred, net), (max(0, x+shift), base+extra, pred-x))
            self.assertGreaterEqual(pred, 0)

    def test_synthetic_counts_labelled_and_conserved(self):
        header, *body = toy_counts(4, 47, 6)
        self.assertEqual(len(header), 5)
        self.assertTrue(all(row[0].startswith("TOY_") for row in body))
        self.assertEqual([sum(col) for col in list(zip(*body))[1:]], [47] * 4)
        with self.assertRaises(ValueError):
            list(toy_counts(0))

    def test_example_csvs_match_their_generators(self):
        for script, name in [("simulate.py", "synthetic.csv"), ("synthetic_counts.py", "synthetic-counts.csv")]:
            result = run_example(script)
            self.assertEqual(result.returncode, 0)
            with (ROOT / "data" / name).open(encoding="utf-8", newline="") as f:
                self.assertEqual(list(csv.reader(result.stdout.splitlines())), list(csv.reader(f)))

    def test_offline_bundle(self):
        page = build()
        self.assertEqual(page, (ROOT / "index.html").read_bytes())
        self.assertNotIn(b"@@", page)
        self.assertNotRegex(page, rb'<(?:script|link|img|iframe)\b[^>]+(?:src|href)=')
        self.assertIn(b"default-src 'none'", page)
        self.assertIn(b"Pratik Gandhi", page)
        self.assertTrue(all(key in page for key in (b"CC BY 4.0", b"Apache License", b"8,192")))
        for svg in (ROOT / "assets").glob("*.svg"):
            self.assertTrue(ElementTree.parse(svg).getroot().tag.endswith("svg"))

    def test_portable_downloads_and_lookup_format(self):
        files = content()["downloads"]
        self.assertEqual(set(files), {"controls.csv", "recording.csv", "synthetic-counts.csv"})
        for name, body in files.items():
            self.assertEqual(body.encode("utf-8"), (ROOT / "data" / name).read_bytes())
        for row in self.controls:
            self.assertRegex(row["gene"], r"^[A-Z0-9][A-Z0-9._-]*$")

    def test_local_document_links(self):
        for md in [ROOT / "README.md", *(ROOT / "docs").glob("*.md")]:
            text = md.read_text(encoding="utf-8")
            for href in re.findall(r'\]\(([^)]+)\)|src="([^"]+)"', text):
                target = (href[0] or href[1]).split("#")[0]
                if not target.startswith("https://"):
                    self.assertTrue((md.parent / target).exists(), target)


if __name__ == "__main__":
    unittest.main()
