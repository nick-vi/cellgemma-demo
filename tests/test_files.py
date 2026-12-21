"""Test offline and interrupted downloads using in-memory stand-ins for HTTP."""

from __future__ import annotations

from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from cellgemma_demo.__main__ import cgroup_memory, runtime_error
from cellgemma_demo.files import retrieve, verify_model

CONTENT = b"a small public file\n"
NAME = "sample.bin"
MANIFEST = {
    "repository": "https://example.invalid/never-fetched",
    "revision": "test",
    "files": {NAME: {"bytes": len(CONTENT), "sha256": sha256(CONTENT).hexdigest()}},
}


class Response(BytesIO):
    def __init__(self, data, status=200, start=None):
        super().__init__(data)
        self.status = status
        self.headers = {}
        if start is not None:
            self.headers["Content-Range"] = f"bytes {start}-{len(CONTENT) - 1}/{len(CONTENT)}"


class FileTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.target = self.folder / NAME
        self.partial = self.folder / (NAME + ".part")

    @patch("cellgemma_demo.files.urlopen")
    def test_missing_model_and_missing_file_never_contact_the_network(self, get):
        with self.assertRaisesRegex(ValueError, "Missing"):
            verify_model(self.folder)
        with self.assertRaisesRegex(ValueError, "Missing"):
            retrieve(MANIFEST, NAME, self.folder, download=False)
        get.assert_not_called()

    @patch("cellgemma_demo.files.urlopen")
    def test_verified_local_file_needs_no_request(self, get):
        self.target.write_bytes(CONTENT)
        self.assertEqual(retrieve(MANIFEST, NAME, self.folder, download=True), self.target)
        get.assert_not_called()

    @patch("cellgemma_demo.files.urlopen")
    def test_modified_local_file_is_never_overwritten(self, get):
        self.target.write_bytes(b"Z" * len(CONTENT))
        with self.assertRaisesRegex(ValueError, "mismatch"):
            retrieve(MANIFEST, NAME, self.folder, download=True)
        self.assertEqual(self.target.read_bytes(), b"Z" * len(CONTENT))
        get.assert_not_called()

    @patch("cellgemma_demo.files.urlopen")
    def test_valid_range_appends_and_promotes(self, get):
        self.partial.write_bytes(CONTENT[:6])
        get.return_value = Response(CONTENT[6:], 206, 6)
        retrieve(MANIFEST, NAME, self.folder, download=True)
        self.assertEqual(get.call_args.args[0].headers["Range"], "bytes=6-")
        self.assertEqual(self.target.read_bytes(), CONTENT)
        self.assertFalse(self.partial.exists())

    @patch("cellgemma_demo.files.urlopen")
    def test_full_response_replaces_incomplete_bytes(self, get):
        self.partial.write_bytes(CONTENT[:6])
        get.return_value = Response(CONTENT)
        retrieve(MANIFEST, NAME, self.folder, download=True)
        self.assertEqual(self.target.read_bytes(), CONTENT)

    @patch("cellgemma_demo.files.urlopen")
    def test_mismatched_range_is_refused(self, get):
        self.partial.write_bytes(CONTENT[:6])
        get.return_value = Response(CONTENT[6:], 206, 5)
        with self.assertRaisesRegex(ValueError, "range"):
            retrieve(MANIFEST, NAME, self.folder, download=True)
        self.assertEqual(self.partial.read_bytes(), CONTENT[:6])
        self.assertFalse(self.target.exists())

    @patch("cellgemma_demo.files.time.sleep")
    @patch("cellgemma_demo.files.urlopen")
    def test_retry_after_premature_eof(self, get, wait):
        get.side_effect = [Response(CONTENT[:4]), Response(CONTENT[4:], 206, 4)]
        retrieve(MANIFEST, NAME, self.folder, download=True)
        self.assertEqual(self.target.read_bytes(), CONTENT)
        wait.assert_called_once()

    @patch("cellgemma_demo.files.urlopen")
    def test_corrupt_payload_never_promoted(self, get):
        get.return_value = Response(b"!" * len(CONTENT))
        with self.assertRaisesRegex(ValueError, "mismatch"):
            retrieve(MANIFEST, NAME, self.folder, download=True)
        self.assertFalse(self.target.exists())

    @patch("cellgemma_demo.files.urlopen")
    def test_oversize_response_never_promoted(self, get):
        get.return_value = Response(CONTENT + b"!")
        with self.assertRaisesRegex(ValueError, "more than"):
            retrieve(MANIFEST, NAME, self.folder, download=True)
        self.assertFalse(self.target.exists())

    @patch("cellgemma_demo.files.retrieve")
    def test_tokenizer_fetch_excludes_weights(self, get):
        verify_model(self.folder, download=True, tokenizer_only=True)
        self.assertCountEqual(
            [call.args[1] for call in get.call_args_list],
            ["config.json", "tokenizer_config.json", "tokenizer.json"],
        )

    @patch("cellgemma_demo.files.retrieve")
    def test_rejects_unlisted_tokenizer_overrides(self, get):
        (self.folder / "added_tokens.json").write_text("{}", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Unexpected file"):
            verify_model(self.folder, tokenizer_only=True)


class RuntimeMessageTests(unittest.TestCase):
    def test_windows_loader_errors_keep_original_diagnostic(self):
        missing = OSError("Error loading shm.dll or one of its dependencies.")
        missing.winerror = 126
        with patch("sys.platform", "win32"):
            for error in (missing, ImportError("DLL load failed while importing an extension")):
                text = runtime_error(error)
                self.assertTrue(text.startswith(str(error)))
                self.assertIn("Visual C++ v14 x64", text)
                self.assertIn("https://learn.microsoft.com/", text)
                self.assertIn("index.html", text)
            for error in (FileNotFoundError("missing data.csv"), ValueError("bad input")):
                self.assertEqual(runtime_error(error), str(error))
        with patch("sys.platform", "linux"):
            self.assertEqual(runtime_error(missing), str(missing))


class MemoryTests(unittest.TestCase):
    def test_parent_can_limit_unbounded_child(self):
        with TemporaryDirectory() as name:
            root = Path(name)
            group = root / "jobs" / "one"
            group.mkdir(parents=True)
            member = root / "membership"
            member.write_text("0::/jobs/one\n", encoding="ascii")
            (root / "memory.max").write_text("max", encoding="ascii")
            (group / "memory.max").write_text("max", encoding="ascii")
            self.assertIsNone(cgroup_memory(root, member))
            (group.parent / "memory.max").write_text("4294967296", encoding="ascii")
            (group.parent / "memory.current").write_text("3000", encoding="ascii")
            self.assertEqual(cgroup_memory(root, member), (2**32, 3000))
            (group / "memory.max").write_text("4000", encoding="ascii")
            (group / "memory.current").write_text("300", encoding="ascii")
            self.assertEqual(cgroup_memory(root, member), (4000, 300))

    def test_unreadable_or_unavailable_limits(self):
        with TemporaryDirectory() as name:
            root = Path(name)
            member = root / "membership"
            self.assertIsNone(cgroup_memory(root, member))
            member.write_text("0::/\n", encoding="ascii")
            (root / "memory.max").write_text("max", encoding="ascii")
            self.assertIsNone(cgroup_memory(root, member))
