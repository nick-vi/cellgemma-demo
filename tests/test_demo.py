"""Offline release checks. No download, model or third-party packages required."""

from __future__ import annotations

from collections import Counter
import json
import math
import re
import subprocess
import sys
import unittest
from xml.etree import ElementTree

from cellgemma_demo.audit import CHECKS, PACKAGED, PAYLOADS, verified_examples, verify_study
from cellgemma_demo.decoder import read_tags
from cellgemma_demo.files import DATA, MODEL, ROOT, STUDY
from cellgemma_demo.inputs import read_profile
from cellgemma_demo.resampling import FILE as RESAMPLED, SPEC, counts, render
from examples.read_data import display, lookup, read_rows, top_genes
from examples.simulate import generate, simulate
from examples.synthetic_counts import toy_counts
from tools.build import build, content
from tools.observations import run_table


def example(name, *flags):
    return subprocess.run(
        [sys.executable, str(ROOT / "examples" / name), *flags],
        capture_output=True,
        text=True,
        encoding="utf-8",
        cwd=ROOT,
    )


class ProfileTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.table = read_rows("controls.csv")

    def test_profile_identity_and_depth(self):
        self.assertEqual(len(self.table), 19720)
        for letter in "ABC":
            profile = read_profile(letter)
            self.assertEqual(profile.identifier, MODEL["example"]["profiles"][letter])
            self.assertEqual(len(set(profile.genes)), 19720)
            self.assertTrue(all(math.isfinite(v) and v >= 0 for v in profile.values))
            self.assertAlmostEqual(sum(map(math.expm1, profile.values)), 1543, delta=0.01)
        with self.assertRaises(ValueError):
            read_profile("D")

    def test_top_values_and_equal_readings(self):
        for letter, top in zip("ABC", ("SERPINE1", "PDE4D", "AKAP12")):
            self.assertEqual(top_genes(self.table, letter)[0][0], top)
        tied = [
            {"gene": gene, "control_A": value}
            for gene, value in [("B", "2"), ("A", "2"), ("C", "0")]
        ]
        self.assertEqual(top_genes(tied, "A"), [("A", 2.0), ("B", 2.0)])

    def test_zero_and_absent_gene_are_distinct(self):
        (row,) = (r for r in self.table if r["gene"] == "TNMD")
        self.assertEqual([float(row["control_" + k]) for k in "ABC"], [0, 0, 0])
        missing = example("read_data.py", "--gene", "TOY_01")
        self.assertNotEqual(missing.returncode, 0)
        self.assertIn("missing", missing.stderr)

    def test_portable_csv_identifiers(self):
        for row in self.table:
            self.assertRegex(row["gene"], r"^[A-Z0-9][A-Z0-9._-]*$")

    def test_small_values_stay_distinct_from_zero(self):
        for value in (0, 0.00000001, -0.00000001, 0.01, 1.25):
            self.assertEqual(float(display(value)), value)


class StudyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = read_rows("study.csv")
        cls.by_gene = {r["gene"]: r for r in cls.rows}

    def test_study_coverage(self):
        verify_study(read_profile().genes)
        self.assertEqual(len(self.by_gene), 19720)
        self.assertEqual(
            Counter(r["status"] for r in self.rows), {"estimated": 16716, "unestimated": 3004}
        )

    def test_one_to_one_case_matches(self):
        symbols = [r["study_gene"] for r in self.rows]
        self.assertEqual(len(set(map(str.upper, symbols))), len(symbols))
        self.assertEqual(sum(r["gene"] != r["study_gene"] for r in self.rows), 229)
        self.assertEqual(self.by_gene["C5ORF22"]["study_gene"], "C5orf22")

    def test_group_not_single_sample(self):
        condition = STUDY["condition"]
        self.assertEqual(
            (condition["cell_id"], condition["plate"], condition["sample"]),
            ("CVCL_0023", "11", "smp_2546"),
        )
        self.assertEqual((condition["n_treated"], condition["n_control"]), (2481, 4846))
        self.assertAlmostEqual(float(self.by_gene["MDM2"]["log2_fold_change"]), -2.92747, places=5)
        self.assertEqual(self.by_gene["TMEM176A"]["log2_fold_change"], "")
        self.assertEqual(self.by_gene["TNMD"]["adjusted_p"], "")
        self.assertEqual(float(self.by_gene["GAPDH"]["adjusted_p"]), 0.0)


class SimulationTests(unittest.TestCase):
    def test_resampling_preserves_scale_labels_and_zeros(self):
        a, s = read_profile("A"), read_profile("S")
        self.assertEqual(a.genes, s.genes)
        self.assertNotEqual(a.values, s.values)
        self.assertEqual(a.shifts, s.shifts)
        self.assertTrue(s.identifier.startswith("SYNTHETIC-"))
        self.assertAlmostEqual(sum(map(math.expm1, s.values)), 1543, delta=0.01)
        self.assertTrue(all(y == 0 for x, y in zip(a.values, s.values) if x == 0))
        self.assertEqual(sum(x > 0 for x in a.values), 7723)
        self.assertEqual(sum(x > 0 for x in s.values), 6220)
        self.assertEqual(sum(counts(a)), 30000)
        self.assertEqual(counts(a)[a.genes.index("MDM2")], 72)
        self.assertEqual(counts(a)[a.genes.index("LAS1L")], 0)
        self.assertGreater(a.values[a.genes.index("LAS1L")], 0)
        self.assertEqual(render(a), (DATA / RESAMPLED).read_bytes())
        self.assertNotEqual(counts(a), counts(a, seed=8))
        for bad in ({"draws": 0}, {"seed": 0}, {"seed": 2147483647}, {"draws": 1000001}):
            with self.assertRaises(ValueError):
                counts(a, **bad)
        self.assertEqual(example("resample.py").returncode, 0)
        self.assertNotEqual(example("resample.py", "--output", str(DATA / RESAMPLED)).returncode, 0)

    def test_signed_examples_and_floor(self):
        self.assertEqual(simulate("one", 8, -3, 2)[-3:], [5, 7, -1])
        self.assertEqual(simulate("two", 2, -5, 1)[-3:], [0, 1, -1])
        with self.assertRaises(ValueError):
            simulate("invalid", 0, 0, -1)

    def test_every_slider_setting(self):
        count = 0
        for x in range(13):
            for d in range(-5, 6):
                for c in range(-5, 6):
                    ref = max(0, x + d)
                    row = simulate("test", x, d, max(-ref, c))
                    self.assertEqual(row[-3:], [ref, max(0, ref + c), max(0, ref + c) - x])
                    count += 1
        self.assertEqual(count, 1573)

    def test_arithmetic_generator(self):
        rows = list(generate(50, 21))
        self.assertEqual(rows, list(generate(50, 21)))
        self.assertNotEqual(rows, list(generate(50, 22)))
        for kind, _, x, shift, extra, base, pred, net in rows:
            self.assertEqual(kind, "synthetic")
            self.assertEqual((base, pred, net), (max(0, x + shift), base + extra, pred - x))
            self.assertGreaterEqual(pred, 0)

    def test_sample_repeatability_and_conservation(self):
        header, *body = toy_counts(9, 47, 21)
        self.assertEqual(len(header), 10)
        self.assertTrue(all(row[0].startswith("TOY_") for row in body))
        self.assertEqual([sum(col) for col in list(zip(*body))[1:]], [47] * 9)
        self.assertEqual([header, *body], list(toy_counts(9, 47, 21)))
        self.assertNotEqual([header, *body], list(toy_counts(9, 47, 22)))
        for params in ((0, 30, 7), (20, 0, 2), (10, 20, 0), (3, 7, 2147483647)):
            with self.assertRaises(ValueError):
                list(toy_counts(*params))

    def test_both_example_tables_match_their_generators(self):
        for script, name in (
            ("simulate.py", "synthetic.csv"),
            ("synthetic_counts.py", "synthetic-counts.csv"),
        ):
            result = example(script)
            self.assertEqual(result.returncode, 0)
            self.assertEqual(result.stdout.encode("utf-8"), (DATA / name).read_bytes())


class RunTests(unittest.TestCase):
    def test_reported_measurements_match_verified_files(self):
        doc = (ROOT / "docs" / "verification.md").read_text(encoding="utf-8")
        self.assertIn(run_table(), doc)

    def test_identical_cpu_prefix_and_changed_decoding(self):
        standard = CHECKS / "cpu-A"
        extended = CHECKS / "cpu-A-extended"
        short = json.loads((standard / "tokens.json").read_bytes())
        long = json.loads((extended / "tokens.json").read_bytes())
        self.assertEqual((len(short), len(long)), (8192, 16384))
        self.assertEqual(short, long[: len(short)])
        self.assertEqual(
            (standard / "prompt.txt").read_bytes(), (extended / "prompt.txt").read_bytes()
        )
        self.assertEqual(
            (standard / "prompt.txt").read_bytes(), (PACKAGED / "A" / "prompt.txt").read_bytes()
        )
        a = read_rows("checks/cpu-A/predictions.csv")
        b = read_rows("checks/cpu-A-extended/predictions.csv")
        self.assertEqual(sum(x["prediction"] != y["prediction"] for x, y in zip(a, b)), 4582)
        gene = a.index(next(row for row in a if row["gene"] == "MDM2"))
        self.assertEqual((a[gene]["position"], b[gene]["position"]), ("4", "4548"))
        self.assertAlmostEqual(float(a[gene]["prediction"]), 0.898264, places=6)
        self.assertAlmostEqual(float(b[gene]["prediction"]), 1.451238, places=6)

    def test_tag_filter_and_repeat_order(self):
        tags, summary = read_tags("-A +b +A +C -A -X unknown +B", ["A", "B", "C"])
        self.assertEqual(
            [(t.symbol, t.rank, t.position) for t in tags],
            [("B", 0, 2), ("A", 1, 3), ("C", 2, 4), ("B", 3, 8), ("A", 0, 1), ("A", 1, 5)],
        )
        self.assertEqual((summary["positive"], summary["negative"]), (4, 2))
        self.assertEqual(summary["repeated_genes"], 2)
        self.assertEqual(summary["both_signs"], 1)
        self.assertEqual(summary["ignored_words"], 2)

    def test_entire_result(self):
        entries = list(verified_examples())
        self.assertEqual(
            [p.name for p, _ in entries], ["A", "B", "C", "S", "cpu-A", "cpu-A-extended"]
        )
        records = [info for _, info in entries[:4]]
        self.assertEqual([r["profile"] for r in records], list("ABCS"))
        self.assertEqual(records[3]["synthetic_input"], SPEC)
        self.assertTrue(all("synthetic_input" not in r for r in records[:3]))
        for record in records:
            self.assertEqual(record["generation"]["input_tokens"], 4128)
            self.assertEqual(record["generation"]["max_new_tokens"], 8192)
            self.assertEqual(record["generation"]["device"], "mps")
            self.assertEqual(record["generation"]["precision"], "bf16")
            self.assertEqual(record["generation"]["seed"], 42)
            self.assertNotIn("reconstruction", record)
            self.assertEqual(record["n_genes"], 19720)
            self.assertGreater(record["tags"]["distinct_genes"], 0)
        self.assertEqual(len({r["sha256"]["prompt.txt"] for r in records}), 4)
        self.assertEqual(len({r["sha256"]["response.txt"] for r in records}), 4)
        for _, record in entries:
            cfg = record["generation"]
            if cfg["stop_reason"] == "length":
                self.assertEqual(cfg["generated_tokens"], cfg["max_new_tokens"])
            else:
                self.assertIn(cfg["stop_reason"], ("eos", "end_of_turn"))

    def test_no_tag_keeps_the_numeric_reference(self):
        for name in "ABC":
            untagged = [r for r in read_rows(f"runs/{name}/predictions.csv") if not r["tag"]]
            self.assertTrue(untagged)
            self.assertTrue(
                all(r["prediction"] == r["reference"] and r["position"] == "" for r in untagged)
            )
            self.assertTrue(any(abs(float(r["net_change"])) > 0.005 for r in untagged))

    def test_cli_shows_the_corresponding_result(self):
        for name in "ABC":
            command = example("read_data.py", "--gene", "mdm2", "--profile", name)
            row = lookup(f"runs/{name}/predictions.csv", "MDM2")
            self.assertEqual(command.returncode, 0)
            self.assertIn("CellGemma / profile " + name, command.stdout)
            self.assertIn(f"{float(row['prediction']): .6f}", command.stdout)

    def test_cli_trace_and_missing_estimate(self):
        command = example("read_data.py", "--gene", "mdm2")
        self.assertEqual(command.returncode, 0)
        self.assertIn("net_change", command.stdout)
        self.assertIn("-2.927", command.stdout)
        self.assertIn("unavailable", example("read_data.py", "--gene", "TMEM176A").stdout)


class GuideTests(unittest.TestCase):
    def test_release_build_and_credits(self):
        html = build()
        self.assertEqual(html, (ROOT / "index.html").read_bytes())
        self.assertNotIn(b"@@", html)
        self.assertNotRegex(html, rb"<(?:script|link|img|iframe)\b[^>]+(?:src|href)=")
        self.assertIn(b"default-src 'none'", html)
        self.assertIn(b"Google DeepMind", html)
        self.assertIn(b"Apache License", html)
        self.assertIn(b"Tahoe-100M", html)

    def test_downloads_match_files(self):
        bundle = content()
        files = bundle["downloads"]
        self.assertEqual(
            set(files), {"controls.csv", "synthetic-counts.csv", "study.csv", "synthetic.csv"}
        )
        for name, body in files.items():
            self.assertEqual(body.encode("utf-8"), (DATA / name).read_bytes())
        self.assertEqual(list(bundle["runs"]), list("ABC"))
        self.assertFalse(bundle["ownSimulation"])
        self.assertTrue(bundle["publicEdition"])
        self.assertEqual(bundle["simulation"]["info"]["synthetic_input"], SPEC)
        for name, body in bundle["simulation"]["downloads"].items():
            path = DATA / name if name == RESAMPLED else PACKAGED / "S" / name
            self.assertEqual(body.encode("utf-8"), path.read_bytes())
        for letter, run in bundle["runs"].items():
            self.assertEqual(set(run["downloads"]), PAYLOADS | {"run.json"})
            self.assertEqual(json.loads(run["downloads"]["run.json"]), run["info"])
            self.assertEqual(run["info"]["profile"], letter)
            for name, body in run["downloads"].items():
                self.assertEqual(body.encode("utf-8"), (PACKAGED / letter / name).read_bytes())
        for profile in bundle["profiles"]:
            self.assertEqual(
                top_genes(read_rows("controls.csv"), profile["letter"]), profile["top"]
            )

    def test_standalone_guide_contains_only_its_own_prediction(self):
        single = content(PACKAGED / "C")
        self.assertEqual(list(single["runs"]), ["C"])
        self.assertFalse(single["publicEdition"])
        self.assertIsNone(single["simulation"])
        self.assertEqual(
            single["runs"]["C"]["info"]["profile_id"], MODEL["example"]["profiles"]["C"]
        )

    def test_simulated_result_stays_separate_from_observed_examples(self):
        simulated = content(PACKAGED / "S")
        self.assertTrue(simulated["ownSimulation"])
        self.assertFalse(simulated["publicEdition"])
        self.assertEqual(list(simulated["runs"]), list("ABC"))
        self.assertEqual(simulated["simulation"]["info"]["profile"], "S")

    def test_svg_and_local_document_links(self):
        for svg in (ROOT / "assets").glob("*.svg"):
            root = ElementTree.parse(svg).getroot()
            self.assertTrue(root.tag.endswith("svg"))
            self.assertIsNotNone(root.find("{http://www.w3.org/2000/svg}desc"))
        for md in [ROOT / "README.md", *(ROOT / "docs").glob("*.md")]:
            for href in re.findall(r'\]\(([^)]+)\)|src="([^"]+)"', md.read_text(encoding="utf-8")):
                target = (href[0] or href[1]).split("#")[0]
                if not target.startswith("https://"):
                    self.assertTrue((md.parent / target).exists(), target)


if __name__ == "__main__":
    unittest.main()
