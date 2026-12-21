"""Execute the notebook in a fresh kernel, with no model or web requests."""

from __future__ import annotations

import argparse
import os
from pathlib import Path
from tempfile import TemporaryDirectory

import nbformat
from nbclient import NotebookClient
from traitlets.config import Config

ROOT = Path(__file__).resolve().parents[1]


def execute():
    notebook = nbformat.read(ROOT / "walkthrough.ipynb", as_version=4)
    nbformat.validate(notebook)
    for cell in notebook.cells:
        if cell.cell_type == "code":
            cell.outputs = []
            cell.execution_count = None
    with TemporaryDirectory(prefix="cg-") as directory:
        config = Config()
        if os.name == "posix" and len(os.fsencode(directory)) < 85:
            config.KernelManager.transport = "ipc"
            config.KernelManager.ip = str(Path(directory) / "kernel")
        else:
            config.KernelManager.ip = "127.0.0.1"
        runner = NotebookClient(
            notebook,
            kernel_name="python3",
            config=config,
            timeout=90,
            record_timing=False,
            # The timing of stdout flushes changes, even when the text is identical.
            coalesce_streams=True,
            resources={"metadata": {"path": str(ROOT)}},
        )
        runner.execute()
    notebook.metadata.language_info = {"name": "python"}
    for cell in notebook.cells:
        if cell.cell_type == "code":
            for output in cell.outputs:
                if output.output_type == "display_data":
                    output.data.pop(
                        "text/plain", None
                    )  # IPython repr can include object addresses.
    nbformat.validate(notebook)
    return notebook


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Save the verified output cells")
    args = parser.parse_args()
    result = execute()
    if args.write:
        nbformat.write(result, ROOT / "walkthrough.ipynb")
    elif nbformat.read(ROOT / "walkthrough.ipynb", as_version=4) != result:
        raise SystemExit("Notebook results changed. Review before regenerating with --write.")
    print("Executed and checked every notebook cell.")


if __name__ == "__main__":
    main()
