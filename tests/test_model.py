"""Additional offline checks when the small set of model libraries is installed."""

from __future__ import annotations

from importlib.util import find_spec
import json
import unittest

from cellgemma_demo.audit import verify_prompt, verified_examples
from cellgemma_demo.decoder import add_corrections, reconstruct
from cellgemma_demo.inputs import read_profile, prompt_for

READY = all(find_spec(name) for name in ("numpy", "torch", "safetensors"))


@unittest.skipUnless(READY, "Install the model extra for the optional numeric decoder tests")
class ModelTests(unittest.TestCase):
    def test_official_input_structure(self):
        for name in "ABCS":
            profile = read_profile(name)
            prompt = prompt_for(profile)
            verify_prompt(prompt, profile)
            self.assertTrue(prompt.startswith("<bos><|turn>user\n"))
            self.assertTrue(prompt.endswith("\nTarget: <turn|>\n<|turn>model\n"))
            with self.assertRaises(ValueError):
                verify_prompt(prompt.replace("Drug name:", "Other example:"), profile)

    def test_full_saved_vector_regenerates(self):
        self.assertEqual(len(list(verified_examples(decode=True))), 6)

    def test_no_usable_tags_does_not_create_a_prediction(self):
        with self.assertRaisesRegex(ValueError, "No in-vocabulary"):
            reconstruct(read_profile(), "unrecognized data +TOY_01")

    def test_only_one_float32_step_at_the_nonnegative_boundary(self):
        import numpy as np

        base = np.array([7.05873447e-7], dtype=np.float32)
        one_step = np.nextafter(-base, np.float32(-np.inf))
        estimate, adjustments = add_corrections(["ACAN"], base, one_step)
        self.assertEqual(estimate[0], 0)
        self.assertEqual(adjustments, {"ACAN": -(2.0**-44)})
        exact, unchanged = add_corrections(["ACAN"], base, -base)
        self.assertEqual(exact[0], 0)
        self.assertFalse(unchanged)
        with self.assertRaisesRegex(ValueError, "Negative"):
            add_corrections(["ACAN"], base, np.nextafter(one_step, np.float32(-np.inf)))
        with self.assertRaisesRegex(ValueError, "Negative"):
            add_corrections(["ACAN"], np.zeros_like(base), one_step)
        with self.assertRaisesRegex(ValueError, "Non-finite"):
            add_corrections(["ACAN"], base, np.full_like(base, np.nan))

    def test_ranks_duplicates_and_metadata_serialization(self):
        rows, summary = reconstruct(read_profile(), "-GAPDH +MDM2 +GAPDH +MDM2 ?")
        json.dumps(summary, allow_nan=False)
        self.assertEqual(
            (summary["repeated_genes"], summary["both_signs"], summary["ignored_words"]), (2, 1, 1)
        )
        gene = {r["gene"]: r for r in rows}
        self.assertEqual((gene["GAPDH"]["tag"], gene["GAPDH"]["position"]), ("-", 1))
        self.assertEqual((gene["MDM2"]["tag"], gene["MDM2"]["rank"]), ("+", 2))
        self.assertEqual(gene["ZMIZ2"]["prediction"], gene["ZMIZ2"]["reference"])
