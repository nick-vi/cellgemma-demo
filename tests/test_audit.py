"""A structurally valid file can still make a false claim about an example."""

from __future__ import annotations

import csv
from contextlib import redirect_stderr
import io
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from cellgemma_demo.audit import BUNDLE, verify_run
from cellgemma_demo.files import DATA, sha256
from cellgemma_demo.inputs import read_profile
from cellgemma_demo.runner import Progress, available_device, recover, run


class AuditTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name) / "copy"
        shutil.copytree(BUNDLE, self.folder)
        self.path = self.folder / "run.json"
        self.info = json.loads(self.path.read_bytes())

    def check_rejected(self, why):
        self.path.write_text(json.dumps(self.info), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, why):
            verify_run(self.folder)

    def test_reassigned_result(self):
        self.info["profile"] = "B"
        self.check_rejected("not bound")

    def test_mislabeled_control(self):
        self.info["synthetic_input"] = {"kind": "synthetic"}
        self.check_rejected("relabeled")

    def test_noncanonical_timestamp(self):
        self.info["started_utc"] = "2026-01-01T12:00:00"
        self.check_rejected("UTC start")

    def test_different_condition(self):
        self.info["condition"]["concentration"] *= 2
        self.check_rejected("condition")

    def test_changed_file(self):
        with (self.folder / "prompt.txt").open("ab") as f:
            f.write(b"\n")
        self.check_rejected("Changed file")

    def test_reported_termination_must_follow_token_ids(self):
        cfg = self.info["generation"]
        cfg["stop_reason"] = "eos" if cfg["stop_reason"] != "eos" else "length"
        self.check_rejected("stop reason")

    def test_invalid_sampling_metadata(self):
        self.info["generation"]["top_k"] = 1
        self.check_rejected("sampling")

    def test_invalid_device_telemetry(self):
        self.info["generation"]["process_peak_rss_bytes"] = -1
        self.check_rejected("peak memory")

    def test_wrong_architecture(self):
        self.info["generation"]["model_parameters"] -= 1
        self.check_rejected("architecture")

    def test_unexpected_columns(self):
        table = self.folder / "predictions.csv"
        original = table.read_bytes()
        table.write_bytes(original.replace(b"gene,control,", b"gene,control,extra,", 1))
        self.info["sha256"][table.name] = sha256(table)
        self.check_rejected("prediction columns")

    def test_hidden_stop_token(self):
        tokens = self.folder / "tokens.json"
        ids = json.loads(tokens.read_bytes())
        ids[1] = 106
        tokens.write_text(json.dumps(ids), encoding="ascii")
        self.info["sha256"][tokens.name] = sha256(tokens)
        self.check_rejected("stop-token")

    def test_changed_direction_count(self):
        self.info["tags"]["direction_disagreements"] += 1
        self.check_rejected("disagreement count")

    def rewrite_table(self, change):
        table = self.folder / "predictions.csv"
        with table.open(encoding="utf-8", newline="") as f:
            rows = list(csv.DictReader(f))
        change(rows)
        with table.open("w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=rows[0], lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)
        self.info["sha256"][table.name] = sha256(table)

    def test_coherent_hash_with_missing_row(self):
        self.rewrite_table(lambda rows: rows.pop())
        self.check_rejected("gene axis")

    def test_wrong_arithmetic_even_with_recomputed_hash(self):
        self.rewrite_table(lambda rows: rows[0].update(net_change="100"))
        self.check_rejected("arithmetic")

    def test_zero_cannot_replace_a_small_nonzero_level(self):
        def erase_small_value(rows):
            row = next(r for r in rows if 0 < float(r["prediction"]) < 1e-7)
            row["prediction"] = "0"

        self.rewrite_table(erase_small_value)
        self.check_rejected("arithmetic")

    def test_small_nonzero_control_shift_is_preserved(self):
        def erase_small_shift(rows):
            row = next(r for r in rows if 0 < abs(float(r["mean_shift"])) < 1e-7)
            row["mean_shift"] = "0"

        self.rewrite_table(erase_small_shift)
        self.check_rejected("control or reference")

    def test_wrong_retained_rank_even_with_recomputed_hash(self):
        def wrong_rank(rows):
            next(row for row in rows if row["tag"])["rank"] = "999999"

        self.rewrite_table(wrong_rank)
        self.check_rejected("sign, rank or position")


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name) / "copy"
        shutil.copytree(DATA / "checks" / "cpu-A-extended", self.folder)
        self.path = self.folder / "run.json"
        self.info = json.loads(self.path.read_bytes())

    def test_unchanged_raw_generation_and_traceable_boundary(self):
        info = verify_run(self.folder)
        self.assertEqual(info["tags"]["roundoff_to_zero"], {"ACAN": -(2.0**-44)})
        self.assertEqual(info["generation"]["generated_tokens"], 16384)
        self.assertEqual(info["generation"]["stop_reason"], "length")
        self.assertEqual(info["generation"]["device"], "cpu")

    def test_rounding_does_not_allow_an_arbitrary_negative(self):
        self.info["tags"]["roundoff_to_zero"]["ACAN"] *= 2
        self.path.write_text(json.dumps(self.info), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "rounding record"):
            verify_run(self.folder)

    def test_recovery_does_not_rewrite_original_timing(self):
        self.info["generation"]["seconds_to_generate"] = 10
        self.path.write_text(json.dumps(self.info), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "original generation"):
            verify_run(self.folder)

    def test_recovery_rejects_wrong_raw_files_before_decoding(self):
        args = SimpleNamespace(folder=self.folder, output=self.folder.parent / "new")
        (self.folder / "response.txt").write_text("altered", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Changed file"):
            recover(args)
        self.assertFalse(args.output.exists())

    def test_recovery_will_not_replace_a_directory(self):
        with self.assertRaisesRegex(ValueError, "already exists"):
            recover(SimpleNamespace(folder=self.folder, output=self.folder))


class RunnerTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name) / "result"
        self.args = SimpleNamespace(
            output=self.folder,
            model_dir=self.folder.parent / "unused",
            profile="A",
            fetch=False,
            device="cpu",
            precision="bf16",
            seed=42,
            threads=8,
            max_new_tokens=8192,
        )

    @patch("cellgemma_demo.runner.verify_model")
    def test_no_overwrite_before_any_model_access(self, check):
        self.folder.mkdir()
        with self.assertRaisesRegex(ValueError, "already exists"):
            run(self.args)
        check.assert_not_called()

    def test_invalid_seed(self):
        self.args.seed = -1
        with self.assertRaisesRegex(ValueError, "seed"):
            run(self.args)

    @patch("cellgemma_demo.runner.verify_model")
    @patch("cellgemma_demo.runner.read_profile")
    @patch("cellgemma_demo.runner.prompt_for", return_value="input for unit test")
    @patch("cellgemma_demo.runner.generate", return_value=("unusable", [1], {"seed": 42}))
    @patch("cellgemma_demo.runner.importlib.metadata.version", return_value="unit-test")
    @patch("cellgemma_demo.runner.reconstruct", side_effect=ValueError("No usable tags"))
    def test_raw_files_survive_failed_reconstruction(
        self, reconstruct, version, generate, prompt, profile, verify
    ):
        profile.return_value = read_profile()
        warnings = io.StringIO()
        with redirect_stderr(warnings), self.assertRaisesRegex(ValueError, "No usable tags"):
            run(self.args)
        self.assertFalse(self.folder.exists())
        (partial,) = self.folder.parent.glob("result.partial-*")
        self.assertIn(str(partial), warnings.getvalue())
        self.assertFalse((partial / "run.json").exists())
        self.assertEqual((partial / "response.txt").read_text().strip(), "unusable")
        manifest = json.loads((partial / "generation.json").read_bytes())
        self.assertEqual(manifest["sha256"]["tokens.json"], sha256(partial / "tokens.json"))

    def test_device_selection_and_memory(self):
        def backend(ok):
            return SimpleNamespace(is_available=lambda: ok)

        torch = SimpleNamespace(cuda=backend(False), backends=SimpleNamespace(mps=backend(False)))
        self.assertEqual(available_device("auto", torch), "cpu")
        with self.assertRaisesRegex(ValueError, "unavailable"):
            available_device("mps", torch)
        torch.backends.mps = backend(True)
        torch.mps = SimpleNamespace(
            driver_allocated_memory=lambda: 10, current_allocated_memory=lambda: 4
        )
        self.assertEqual(available_device("auto", torch), "mps")
        progress = Progress(torch, "mps")
        torch.mps.driver_allocated_memory = lambda: 2
        progress.end()
        self.assertEqual(progress.memory["mps_driver_sampled_max_bytes"], 10)
        torch.cuda = backend(True)
        self.assertEqual(available_device("auto", torch), "cuda")
        self.assertEqual(available_device("cpu", torch), "cpu")

    @patch("cellgemma_demo.runner.perf_counter", side_effect=[0, 1, 620.5, 621, 642])
    def test_progress_excludes_input_tokens(self, now):
        progress = Progress(SimpleNamespace(), "cpu")
        captured = io.StringIO()
        with redirect_stderr(captured):
            progress.put("input")
            for token in (3, 4, 5):
                progress.put(token)
        output = captured.getvalue()
        self.assertIn("Reading the prompt", output)
        self.assertIn("1 new token after 620.5 s", output)
        self.assertNotIn("2 new tokens", output)
        self.assertIn("3 new tokens after 642.0 s", output)
