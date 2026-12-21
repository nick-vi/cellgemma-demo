# Run CellGemma locally

[Short tour](../README.md) · [How it works](technical.md) · [Verification](verification.md)

## What you need

| Task | Software and hardware |
| --- | --- |
| Open the saved interactive guide | A modern browser with JavaScript. No GPU, account or network connection is needed. |
| Check the saved files and practice with CSV | Python 3.9 or later and its standard library |
| Recompute the numeric predictions from the saved signed list | The model Python packages and the small bundled Tahoe decoder. No large weight download is needed. |
| Generate another signed list | Python 3.12 via uv, the pinned model files and a supported PyTorch device |

The first full model download is **15,501,829,301 bytes** (15.50 GB or 14.44 GiB). Reserve space for dependencies and temporary files as well. I would allow 25 GB of free disk for the CPU or Apple setup and extra space for a CUDA environment. The [checkpoint index](https://huggingface.co/google/cellgemma-e4b/blob/6212145e0131d3744171739ea5232afc6aaa7c76/model.safetensors.index.json) lists 15,461,062,740 bytes of tensor data, roughly 14.4 GiB. Generation also needs space for temporary calculations and the growing token cache.

[Google’s inference guide](https://gemma.ai/models/cellgemma/inference/) estimates roughly 18 GB of GPU memory for full bfloat16 inference. That is a GPU estimate. The sources checked here provide no official minimum for a CPU. On a CPU or shared-memory machine, 32 GB of RAM with other large applications closed is a planning estimate. It is not a tested minimum. FP32 roughly doubles the weight storage in memory. A 64 GB machine leaves more room for that option. Memory use also depends on the backend, input, output and other applications.

**Why does a model called E4B need so much memory?** Google reports about 4.5 billion *effective* parameters and about 8 billion counting embeddings in the [model overview](https://huggingface.co/google/cellgemma-e4b/blob/6212145e0131d3744171739ea5232afc6aaa7c76/README.md). CellGemma stores large lookup tables for tokens in its layers. Only some entries are needed for a particular token, but the tables still take space. The checkpoint size is a better starting point for planning storage than multiplying the name’s “4B” by two.

If you have limited hardware, open the saved guide or run the small decoder on CPU. The [official inference guide](https://gemma.ai/models/cellgemma/inference/) also describes a separate four-bit GPU option for demos and cautions that its accuracy has not been formally tested. The runner here keeps the released weights at bfloat16 or expands them to float32.

## Windows setup

**To explore the saved examples, stop after opening the guide.** In File Explorer, [extract the ZIP](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/zip-and-unzip-files), open the extracted folder and double-click [index.html](../index.html). Choose Edge or Chrome if prompted. If your organization blocks local HTML, use the [printable example](../output/pdf/cellgemma-mdm2.pdf) or ask your IT team about approved options.

For a new calculation, use a writable local folder with a short path. The model packages here target 64-bit Intel or AMD Windows. Check [System type](https://support.microsoft.com/en-gb/windows/experience/compatibility/32-bit-and-64-bit-windows-frequently-asked-questions) in **Settings → System → About**. The browser guide works independently of your processor.

1. In File Explorer, open the extracted folder containing `pyproject.toml`. Click the address bar, type `powershell` and press Enter. The commands below run in that folder.
2. Run `uv --version`. If it is missing and you can install software, use [Astral’s Windows installation instructions](https://docs.astral.sh/uv/getting-started/installation/) or run `winget install --id=astral-sh.uv -e`. Reopen PowerShell in the same folder after installation. You do not need to activate a virtual environment or change the PowerShell execution policy.
3. Run these commands one at a time. The first can download Python. Neither needs PyTorch or the large model files.

```powershell
uv run --locked python examples/read_data.py --gene MDM2 --profile B
uv run --locked python -m cellgemma_demo verify
```

The first prints a measured level and a prediction. The second should print six verified results. The output-limit messages describe the saved runs. They are expected. You can also run any `python3` command in this guide by replacing `python3` with `uv run --locked python`.

If PyTorch reports `[WinError 126]` while loading `shm.dll` or `torch_cpu.dll`, one possible cause is a missing Microsoft C++ runtime. Ask IT to check the [Microsoft Visual C++ v14 x64 Redistributable](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist) or install the current x64 package from Microsoft if permitted. Then run `doctor` again. Other dependencies can cause the same error, so keep the original message if it persists. The browser guide does not need this runtime.

If you want the tables in Excel, use [Data → From Text/CSV](https://support.microsoft.com/en-us/excel/get-started/import-or-export-text-txt-or-csv-files), choose the comma delimiter, and import gene symbols as text. The number format in the CSV uses a period for the decimal point. Keep blank study results empty.

For the small decoder, continue with the setup checks below. The same commands work in PowerShell. For a new result on a PC without an NVIDIA GPU, use the [CPU command](#cpu-on-windows-linux-or-macos). Its first run downloads the model. If you have a compatible NVIDIA card, use the [NVIDIA instructions](#nvidia-on-linux-or-windows) instead. The notebook has its own dependencies and can run without the model. See [Run the notebook](../README.md#run-the-notebook).

## Set up once

1. Extract the repository ZIP, or use a checkout. Open a terminal in the folder containing `pyproject.toml`.
2. Install [uv](https://docs.astral.sh/uv/getting-started/installation/). It can supply the Python version selected in `.python-version`.
3. Run the commands below. They use an isolated environment in the project folder. No API key, sign-in, hosted inference service or global Python package installation is required.

```sh
uv run --locked --extra model python -m cellgemma_demo doctor
uv run --locked --extra model python -m cellgemma_demo verify --decode
```

The first command reports available devices, memory, disk and model file sizes. On Linux it also reports the lowest visible [cgroup v2 memory limit](https://docs.kernel.org/admin-guide/cgroup-v2.html#memory) when the kernel exposes one. Host RAM and the limit inside a container can differ. Current cgroup usage includes cache, some of which the system may reclaim. Size alone is insufficient to establish integrity. The second runs the small decoder on CPU and checks the packaged predictions without loading the main model.

## Generate a new result

```sh
uv run --locked --extra model python -m cellgemma_demo run --fetch
```

The runner downloads missing public files, checks their SHA-256 hashes, and loads the model from the local directory. Generation can take a long time. Before emitting its first token, the model processes the whole input. This initial wait was about 5 minutes in the standard CPU run and about 16 minutes in a separate extended run on the same hardware. Progress messages then report elapsed time and the generated token count. See the [timing notes](verification.md#local-model-runs) before starting a long run. The program creates a new directory in `runs/` and prints the path to its standalone `index.html`.

The question is fixed to Google’s public A549 example. No sample-upload endpoint is provided. Choose one of the three measured profiles (A, B or C) or the simulated input (S). The `--seed` option controls sampling by the model. It leaves the input data unchanged.

```sh
uv run --locked --extra model python -m cellgemma_demo run --profile B --seed 7 --output runs/profile-b
```

This second command uses the cached weights. The output folder must be new. Change the folder name if it already exists. The packaged guide includes a separate result for each profile. A fresh run for A, B or C creates a smaller guide with only that new result. You can still inspect all three profiles in the first chapter. The prediction remains tied to the profile used at generation time.

### Run the synthetic example

```sh
python3 examples/resample.py
uv run --locked --extra model python -m cellgemma_demo run --fetch --profile S
```

The first command checks the fixed simulation from profile A. The second loads that synthetic input and runs the complete model. Its guide opens at the new result in **Simulation**. The three measured examples on the other pages remain available as context. We keep the synthetic result separate from the study comparison. See [the sampling method](technical.md#5-simulate-data-safely-and-repeatably).

### CPU on Windows, Linux or macOS

```sh
uv run --locked --extra model python -m cellgemma_demo run --fetch --device cpu --threads 8
```

On Windows and Linux this extra selects PyTorch’s CPU wheels. The package check covered Windows x86-64 and Linux x86-64 and ARM64 with CPython 3.12. On macOS it selects the native PyTorch release. If your CPU backend lacks a bfloat16 operation, you can explicitly choose `--precision fp32` with enough available RAM. The runner does not silently change precision or move to another device. Use fewer threads if the machine is in shared use.

### Apple silicon

```sh
uv run --locked --extra model python -m cellgemma_demo run --fetch --device mps
```

The pinned native wheel targets macOS 14 or later on Apple silicon. The Metal backend and CPU share system memory. A Mac with 16 GB of total memory has little room after loading these weights. The automatic device choice prefers CUDA, then MPS, then CPU where available.

### NVIDIA on Linux or Windows

```sh
uv run --locked --extra cuda python -m cellgemma_demo doctor
uv run --locked --extra cuda python -m cellgemma_demo run --fetch --device cuda
```

The `cuda` extra selects the PyTorch 2.15.0 CUDA 13.2 wheels. It requires compatible drivers and hardware. Use either `model` or `cuda` for a given environment. [PyTorch’s installation selector](https://pytorch.org/get-started/locally/) and [uv’s PyTorch guidance](https://docs.astral.sh/uv/guides/integration/pytorch/) explain platform requirements. Quantized models, other drivers and other accelerator backends are outside this demonstration.

## Work offline

After the initial setup, the HTML and Python checks run offline. For offline inference, cache the complete model and dependencies on the same machine first.

```sh
uv sync --locked --extra model
uv run --locked --extra model python -m cellgemma_demo fetch
uv run --offline --locked --extra model python -m cellgemma_demo run --device cpu
```

Set `--model-dir PATH` on `doctor`, `fetch` or `run` to use a separate dedicated folder. The default is `.cache/model`. A full model directory contains only the eight files in the `files` block of [model.json](../data/model.json). The control table, mean shifts, decoder weights and configuration are already in the package. No checkpoint data is uploaded.

### Read the result folder

| File | Contents |
| --- | --- |
| `index.html` | New interactive guide with this run’s values |
| `prompt.txt` | Exact input sent to the model |
| `tokens.json` and `response.txt` | Generated token IDs and the decoded signed list |
| `predictions.csv` | All 19,720 numerical predictions with references and changes |
| `run.json` | Settings, provenance, hashes and actual termination reason |

To recheck a new run, replace the directory below with the path printed by the runner.

```sh
uv run --locked --extra model python -m cellgemma_demo verify runs/profile-b --decode --tokenizer-dir .cache/model
```

## Generation settings and failure modes

- The default follows [Google’s model card](https://huggingface.co/google/cellgemma-e4b/blob/6212145e0131d3744171739ea5232afc6aaa7c76/README.md) with sampling enabled, temperature 0.7 and up to 8,192 new tokens. This project picks seed 42 and profile A by default. Different kernels and software versions can change the result.
- `end_of_turn` and `eos` record a generated end marker. `length` means the configured limit was reached without one. The guide flags this condition. A full numerical table can still be produced because untagged genes keep their reference.
- `--max-new-tokens 16384` is an extended diagnostic. It allows us to see whether the model emits an end marker with more time. [Google’s report, section M.1](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf) describes a 16,384-token training context. The input consumes part of that window. With a 4,128-token input, output beyond 12,256 tokens goes outside that window. The guide labels the extended budget and flags any overrun. Extra tokens take more time and may reduce quality.
- A stopped download leaves a `.part` file. Run `fetch` again to resume. A range mismatch or hash failure prevents the file from loading. Check the connection and remove only a confirmed damaged copy before retrying.
- A missing model file with no `--fetch` flag stops the run without contacting Hugging Face. A device error stops execution. An empty or unusable signed list produces an error. If reconstruction or verification fails after generation, the program keeps an unverified directory with a `.partial-` suffix and prints its location. A completed result appears under the requested directory name only after verification.
- A model load failure or exhausted memory can happen even when `doctor` sees the device. Close other memory-heavy applications or use a machine with more RAM. The saved guide and small-decoder check remain available.

## Retry after a numerical decoding failure

If the language model finished and the `.partial-` folder contains `generation.json`, `prompt.txt`, `tokens.json` and `response.txt`, you can retry just the numerical step. First resolve the original cause. For a working example, the command below uses the saved long CPU diagnostic. It requires the small tokenizer files and the model software. Replace the input directory to recover your own saved generation.

```sh
python3 -m cellgemma_demo fetch --tokenizer-only
uv run --locked --extra model python -m cellgemma_demo recover data/checks/cpu-A-extended --output runs/reconstructed
```

Recovery verifies the raw file hashes, checks the saved token IDs and reconstructs every numerical result. It writes a new folder, keeping the previous files untouched. Compare the original `generation.json` with the `reconstruction` section of the new `run.json`. If generation itself was interrupted, there is no complete response to decode. In that case, start a new run from the cached weights.

See [verification](verification.md) for what was actually run and the limits of that evidence.
