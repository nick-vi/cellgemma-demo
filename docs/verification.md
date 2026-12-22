# Check the demonstration

[Short tour](../README.md) · [How the values are calculated](technical.md) · [Run the full model](runtime.md)

Open a terminal at the project root, alongside [pyproject.toml](../pyproject.toml). The data, predictions and study results in this repository are public examples. Reproducing a result from the same files establishes consistency. A biological accuracy claim would need separate evidence.

## Local model runs

We used Google’s pinned checkpoint, bfloat16, seed 42, temperature 0.7, top-k 64, top-p 0.95 and eight CPU threads. The machine was an Apple M4 Max with 16 CPU cores and 64 GiB of shared memory, running macOS 27.2.1. MPS is PyTorch’s Apple GPU backend. Each record includes the operating system family, processor architecture, package versions and file hashes. The hardware and OS version were read locally with `sysctl` and `sw_vers`.

Generation time includes processing the prompt. It excludes downloading, verifying the checkpoint, loading weights, the numerical decoder and creating the guide. This was a shared computer. Load varied across runs, so these are observations from individual runs. Times on other hardware can be very different.

| Run record | Backend | Time to generate | New tokens | Stop | Distinct genes tagged | Levels changed from reference |
| --- | --- | ---: | ---: | --- | ---: | ---: |
| [A measured](../data/runs/A/run.json) | MPS | 18 min 59 s | 8,192 | length | 3,510 | 3,225 |
| [B measured](../data/runs/B/run.json) | MPS | 13 min 16 s | 8,192 | length | 3,545 | 3,316 |
| [C measured](../data/runs/C/run.json) | MPS | 23 min 57 s | 8,192 | length | 3,549 | 3,284 |
| [S simulated](../data/runs/S/run.json) | MPS | 18 min 48 s | 8,192 | length | 3,589 | 3,096 |
| [A on CPU](../data/checks/cpu-A/run.json) | CPU | 42 min 22 s | 8,192 | length | 3,510 | 3,253 |
| [A extended](../data/checks/cpu-A-extended/run.json) | CPU | 115 min 13 s | 16,384 | length | 5,068 | 4,604 |

Run `python3 tools/observations.py` to recompute this table from the verified files. A stop value of `length` means no end marker was generated before the limit. A, B and C use measured starting profiles. S uses simulated input. All six rows describe model outputs.

The CPU’s peak process resident memory was 10.53 GiB in the standard run and 11.66 GiB in the extended run. A checkpoint can be memory-mapped, so all its bytes need not be resident at once. On the GPU, the highest sampled Metal driver allocation for profile A was 22.28 GiB. That figure includes caches and other allocations. It was sampled at the start and end of generation, at the first token and roughly every 20 seconds in between. Peaks between samples may be higher. These counters measure different things and overlap on shared-memory hardware. Do not add them or treat either as a minimum hardware specification.

### What the token limit changes

The standard generator allows 8,192 new tokens, following the [model card](https://huggingface.co/google/cellgemma-e4b/blob/6212145e0131d3744171739ea5232afc6aaa7c76/README.md). When a run ends at the limit, its signed list may be incomplete. The decoder still returns a number for every gene because it starts from a full reference vector. The number of rows alone cannot tell us how many corrections the model supplied.

We ran the same A input twice from scratch on CPU. The [standard CPU run](../data/checks/cpu-A/run.json) and [extended diagnostic](../data/checks/cpu-A-extended/run.json) have identical first 8,192 token IDs. The extended run reached 16,384 new tokens without an end marker. Including the prompt, that is 20,512 tokens, beyond the reported 16,384-token training window. We kept this case outside the main guide.

Here’s why allowing more tokens changes even an early result. In the standard CPU output, MDM2 occurs once, at position 4. The longer output mentions it again at position 4,548. The decoder uses the last copy in the negative list, and the list sizes are also inputs to the decoder. The MDM2 prediction changes from 0.898264 to 1.451238. Overall, 4,582 of the 19,720 saved values differ between these two CPU tables. This check does not establish that either list is biologically better.

The extended run also exposed an arithmetic edge case for ACAN. The original float32 decoder returned −5.684341886080802 × 10⁻¹⁴ after adding two nearly equal and opposite numbers. The initial check stopped. We retained the [original generation record](../data/checks/cpu-A-extended/generation.json), prompt, tokens and output byte for byte, then repeated only the [numerical decoding](runtime.md#retry-after-a-numerical-decoding-failure). The [one-step rule](technical.md#3-read-the-output-in-two-steps) records the unadjusted value and uses zero for this single row. Negative values outside that boundary still fail. The extended result is included so this case can be reproduced.

## Check without an internet connection

With Python 3.9 or later, run the following. Windows users can use `py -3` in place of `python3`.

```sh
python3 -m cellgemma_demo verify
python3 tools/build.py --check
python3 -m unittest discover -s tests -v
```

The [verifier](../cellgemma_demo/audit.py) checks the three measured-input examples, the synthetic input example and both CPU runs. It checks source and output checksums, gene order, input profile, condition, ranked lists, token count, termination, parsed signs, duplicate handling, missing estimates and the arithmetic for all 19,720 rows per run. The [build check](../tools/build.py) regenerates the page in memory and compares every byte. The unit tests include damaged copies with recomputed file hashes. Tests requiring NumPy and PyTorch are marked as skipped if those libraries are absent.

The standard library check repeats the float32 arithmetic and verifies the exact nine-significant-digit representation, including values too small to display as ordinary decimals. It cannot infer token text or rerun the neural network by itself. The hashes are useful for finding changed files. They are stored in the same archive as the files, so they do not establish who created an archive.

## Recompute the predictions and execute the notebook

With [uv installed](https://docs.astral.sh/uv/getting-started/installation/), the commands below use the versions in [uv.lock](../uv.lock). The first run installs packages. None of these commands requires the multi-gigabyte language model.

```sh
uv run --locked --extra model python -m cellgemma_demo verify --decode
uv run --locked --extra model python -m unittest discover -s tests -v
uv run --locked --extra notebook python tools/notebook.py
```

The first command parses the saved response, runs the official Tahoe decoder on CPU, and checks **every** prediction in all six saved CSVs. The tolerance is an absolute difference below `0.00001`. The last command executes the [walkthrough](../walkthrough.ipynb) in a fresh Jupyter kernel and compares its output with the saved cells.

You can also verify the exact mapping of the saved token IDs to the text and the input token count. The first command fetches just the tokenizer and configuration, about 41 MB. It reuses these files if they are already present.

```sh
python3 -m cellgemma_demo fetch --tokenizer-only
uv run --locked --extra model python -m cellgemma_demo verify --decode --tokenizer-dir .cache/model
```

To check another run, put its folder immediately after `verify`. To generate a new signed list, follow the [inference instructions](runtime.md). A repeat can produce a different answer even with identical settings.

## Where the checks ran

| Environment | What we reproduced |
| --- | --- |
| Apple silicon, macOS | All six model generations in the timing table, CPU decoding and exact token-to-text checks. The largest absolute difference between a recomputed level and the saved decimals was below 0.000000005. |
| Ubuntu 24.04, Linux ARM64 | A read-only, offline container with four CPU cores and a 4 GiB memory limit reproduced the guide, synthetic table and all six decoded results. The largest absolute difference from the CSVs was below 0.00000036. The container had the tokenizer and small decoder only. Generating new text requires much more memory. |
| Windows x64 compatibility | We used the Windows builds of Python 3.12.9 and uv 0.14.0 under Wine in an isolated Linux container. Python extracted the ZIP into a Windows path with spaces, parentheses and Hebrew characters. The gene example, simulation, guide rebuild and verification of all six saved tables passed. The Windows CPU decoder reproduced 118,320 values with an absolute difference below 0.00000042. See [Windows setup](runtime.md#windows-setup). |
| Clean Python environments | All 72 tests passed on macOS. The standard-library runs on macOS and Linux passed 67 tests and skipped five tests requiring model packages. The notebook ran in a separate environment without PyTorch or Transformers, including a missing estimate for TMEM176A and a sign disagreement for MDM2 in B. |
| Browser engines | We tested the offline guide in Chromium 147, Firefox 148 and WebKit 26.4 on macOS. All three ran the checks for chart animation, reduced motion, sticky controls, enlarged figures, the Windows setup panel and device-specific commands. We used touch emulation for narrow screens. We did not test Microsoft Edge, a physical Windows PC, a phone, a screen reader or an NVIDIA GPU. |

### Windows test conditions

We ran the 67 standard-library checks and five model checks in separate passes with the Windows interpreter. We used the Windows uv executable for the gene and simulation examples. For the model checks we installed the 41 locked Windows CPU packages on the build machine and mounted them read-only in the offline container. We did not run WinGet or test installation permissions on a Windows PC.

The numerical tests used Wine 11, PyTorch 2.15.0+cpu and the Microsoft Visual C++ runtime component needed by the Windows wheel. The emulator lacks some CPU topology functions, so we disabled OpenMP affinity, selected flat topology and used one thread for OpenMP and MKL. These were test settings specific to emulation. The ZIP includes no emulation software or Windows runtime files.

We reproduced a missing DLL failure and checked that the command reports the original error and points to Microsoft's runtime instructions. We also checked that the device report works with the runtime available. These checks cannot establish how much RAM a particular PC needs or how fast it will generate a new prediction. All full model generation times above come from the Mac.

### What the package checks cover

The CPU and NVIDIA dependency sets are separate. For CPython 3.12, the lock contains compatible wheel tags for every package in the exported dependency lists on Windows x86-64 and Linux x86-64 and ARM64. All 40 packages in the Apple silicon set have matching wheel tags as well. This check looks at the locked package metadata. It cannot confirm a particular driver, physical GPU or computer will run inference.

## Checkpoint and download checks

The full download was checked against the eight SHA-256 values in [model.json](../data/model.json). To test interruption recovery, we made separate copies of the three large shards, omitted the last 128 KiB of each, and ran the packaged fetcher in an otherwise empty directory. It completed all three files, downloaded the five smaller files and verified the eight hashes. The [offline tests](../tests/test_files.py) also simulate invalid byte ranges, truncated streams, incorrect hashes and unexpected files.

Reading the three safetensors headers gave 665 bfloat16 tensors containing 7,730,531,370 values. Of these, 42 are one-value layer buffers. The loaded PyTorch model reported 7,730,531,328 parameters, counting shared weights once. The [checkpoint index](https://huggingface.co/google/cellgemma-e4b/blob/6212145e0131d3744171739ea5232afc6aaa7c76/model.safetensors.index.json) gives a larger parameter count. The difference is exactly one 282,240 × 2,560 embedding matrix. The [configuration](https://huggingface.co/google/cellgemma-e4b/blob/6212145e0131d3744171739ea5232afc6aaa7c76/config.json) specifies tied input and output weights. The measured tensor size agrees with the index’s byte count.

## Go back to the original files

These optional commands download about 155 MB in total. Each checker uses its pinned revision, verifies SHA-256 before reading, and fails on any disagreement.

```sh
python3 tools/extract.py --download
uv run --locked --extra study python tools/study.py --download
uv run --locked --extra model python tools/crosscheck.py --download
```

| Checker | Input cache | What it establishes |
| --- | --- | --- |
| [extract.py](../tools/extract.py) | `.cache/inputs` | Google’s three source vectors, column ordering, identifiers and processing scale match the packaged CSV. The small packaged decoder files have the pinned hashes. |
| [study.py](../tools/study.py) | `.cache/tahoe` | The public metadata identify the sample, cell line and two group sizes. The fixed published contrast reproduces the study table with the same missing values. |
| [crosscheck.py](../tools/crosscheck.py) | `.cache/crosscheck` | The decoder can reproduce a separate publisher’s numerical predictions and net changes from the signed response. |

In the [Pratik Gandhi reference check](sources.md#external-software-check) the maximum absolute prediction difference across all 19,720 genes was zero on the Apple silicon CPU and 0.000000224 on Linux ARM64. The net change check had the same differences. Reconstructing the control from the publisher’s rounded arrays differed from Google’s stored input by at most 0.0000000728 on each system. These are numerical implementation checks. They say nothing about prediction quality.

After the first download, omit `--download` to work from the caches. All three tools also accept `--local PATH` for a directory of the original files with their published basenames. [Source notes](sources.md) explain the selection, reuse terms and limits of the comparison.

## Check the browser guide

The [page](../index.html) itself requires only a browser. For automated checks, install Node.js and npm, then run the locked test tools.

```sh
npm ci --ignore-scripts
npm run install-browser
npm test
```

The [browser test](../tests/browser.cjs) opens a local file at widths of 1,200, 768, 390 and 320 pixels. It checks all five chapters, all 1,573 arithmetic settings at each width, seed and count controls, individual gene lookups, sign disagreements when present, the three-profile comparison and its exported rows, missing study results, navigation, printing and reloads. For run downloads it checks the saved bytes against the recorded hashes. Chromium pauses extremely rapid bursts of downloads, so the test uses a deliberate click for each file. Requests over HTTP or HTTPS fail the test.

The same command also checks the [reading tools](../tests/reading.cjs), including the tour, cell labels, searchable glossary, explanation levels, prediction steps, measured and simulated inputs, and examples of misleading interpretations. It uses touch emulation at 390 and 320 pixels. The [link tests](../tests/links.cjs) open shared selections with fresh page state and simulate both clipboard success and refusal without touching the system clipboard. The [appearance tests](../tests/appearance.cjs) exercise both palettes, system changes and the light print layout. The [chart tests](../tests/charts.cjs) compare the drawn arrows and error bars with the data rows, for every gene at the widest size. They also check that bars and selected controls stay visible in a Windows contrast theme. The suite runs axe at the widest and narrowest sizes. Automated checks cannot replace testing with people who use assistive technology.

The [motion tests](../tests/motion.cjs) run on a controlled clock. They stop charts partway and check that every number already shows its final value, that marks stay between the two real positions, and that a new gene starts from its own origin. They cover interrupted changes, very small, negative and missing values, playing and stepping through both calculations, the keyboard, and the device and page motion settings.

The [control tests](../tests/controls.cjs) scroll, jump and tab through each chapter. They check that the fixed bars leave the focused control visible and that the skip link keeps the selected chapter, gene and profile on reload. They also follow each tour answer to its chart and back, light each part of the cell, enlarge all eight figures and return them to their place, and read the messages after a save, a reset, a blocked download and a blocked print.

The layout checks cover definitions in a 568 × 320 window and the switch from stacked prediction steps to five columns at 701 pixels. They measure the text on the chart with the default font and a wider font to catch numbers split across lines or hidden by a marker. The motion checks also verify that zero on the prediction scale lines up with the control. On the simulator, zero is the lowest possible level.

Use `npm test -- --reading-only` for the reading tools, links and appearance checks alone, `--motion-only` for moving charts, `--controls-only` for the fixed bars, definitions, tour and enlarged charts, and `--guide-only` for the rest. Add `--widths=1200,320` to choose sizes. To finish sooner, start several of these parts in separate terminals. To check a separate run, pass its HTML path, for example `npm test -- runs/profile-b/index.html`. With a single measured-input run, the guide adapts the tour and omits the bundled comparison. A guide made with a synthetic run uses the original measured profiles for the Prediction and Study chapters. Both kinds of local guide disable public links to results.

To run the same checks in two other browser engines, use the following.

```sh
npm exec -- playwright-core install firefox webkit
npm test -- --engine=firefox
npm test -- --engine=webkit
```

To make a handout, select a gene on the Study page, then choose **Print gene summary**. The command below exports the same print layout to [the example PDF](../output/pdf/cellgemma-mdm2.pdf) and replaces that file. The second example selects another symbol, output path, guide and profile.

```sh
npm run handout
npm run handout -- GAPDH runs/gapdh-summary.pdf index.html B
```

## Rebuild after an intentional change

- `python3 tools/build.py` rebuilds the standalone guide from the verified predictions for A, B, C and the separate synthetic S. Use `--run runs/profile-b` to rebuild the guide inside a separate run folder.
- `uv run --locked --extra notebook python tools/notebook.py --write` re-executes the notebook and replaces its saved outputs.
- The source extraction and study scripts accept `--write` to restore their respective CSVs from checked source data. Both verify the expected derivative hash before writing.
- The inference command writes only to a new directory and leaves the packaged prediction in place.
