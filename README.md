# Reading CellGemma

**[Open the interactive guide](https://nick-vi.github.io/cellgemma-demo/)** · [Download the offline ZIP](https://github.com/nick-vi/cellgemma-demo/archive/refs/heads/main.zip)

**Can a minus sign mean an increase?** This independent guide explains how to read Google DeepMind’s CellGemma predictions. Follow one gene from measured RNA levels to a prediction, then see what a published study found. The example uses A549, a human lung cancer cell line grown in a lab.

The practical question is **“Given these starting RNA measurements, which genes might become more or less active after this change?”** A researcher can use the answer to frame a hypothesis and compare it with published observations. The input is a table of gene activity. A microscope image or a DNA sequence alone will not work.

**To use the guide offline**, extract the ZIP and open [index.html](index.html) in a browser. You can share this HTML file by itself. The tour, glossary, gene lookup, simulations, exports and printing work without a network, installation or account. The page uses saved model runs. Visiting outside references and opening public links requires an internet connection.

**On Windows**, right-click the ZIP in File Explorer, choose **Extract All**, then double-click **index.html** in the extracted folder. If extensions are hidden, look for **index** with a browser icon. Choose Edge or Chrome if prompted. [Start here](START-HERE.txt) gives a short tour, and [Windows setup](docs/runtime.md#windows-setup) covers the optional Python workflow.

[Printable example](output/pdf/cellgemma-mdm2.pdf) · [Python notebook](walkthrough.ipynb) · [Run the model](docs/runtime.md) · [How it works](docs/technical.md) · [Data and credits](docs/sources.md)

## Choose a starting point

- **New to the topic?** Open the [guide](https://nick-vi.github.io/cellgemma-demo/) and choose **3-minute tour**. Try three questions about MDM2. You can reveal each answer and see the numbers behind it.
- **Exploring results?** Start with [the correction for MDM2 in B](https://nick-vi.github.io/cellgemma-demo/#model/MDM2/B?depth=1&step=correction). Switch profiles or enter another gene. Try [an uncertain estimate](https://nick-vi.github.io/cellgemma-demo/#study/TNMD/A?case=uncertain) and [a missing estimate](https://nick-vi.github.io/cellgemma-demo/#study/TMEM176A/A?case=missing).
- **Working with code?** [Run & data](https://nick-vi.github.io/cellgemma-demo/#sources/MDM2/A?depth=1) explains the files and local commands. Start with the saved data before deciding whether to download the model.

Choose **Basics** or **In depth** to change the explanations. Tap a dotted term or a **+** on the cell, hover with the mouse or focus it with the keyboard. Press **Esc** to dismiss the definition. The book icon opens the searchable glossary. The moon or sun switches the color scheme for the open page.

The gene, the starting profile and the chapters stay on screen as you scroll. On a phone, the chapters sit at the bottom. Choose **Enlarge** beside a chart to see it on its own, and press **Esc** to go back. In the tour, reveal an answer to visit the chart it comes from, then return to the same question.

**Movement follows your device’s reduced motion setting.** The button beside the color switch turns it on or off for the open page. Charts move only when you change something. The numbers change at once and never count through values in between. With motion off, you step through the calculations yourself.

## Explore the five chapters

Color and shape name the kind of evidence throughout the guide. A green circle marks **measured** RNA, an amber dashed square **simulated** values, a violet diamond a **prediction** and a blue square a **published** estimate.

1. **Read a profile.** Start with MDM2. Switch between A, B and C. Each column summarizes RNA from a different group of cells before the test drug. Even the controls differ.
2. **Simulate.** Start at 8, subtract a typical drop of 3 and add a correction of 2. The result is 7. It’s above the reference of 5 and below the starting value of 8. Choose **Play the steps** to see the sum one part at a time, or pick a step yourself. The arrows under **How it moved from the start** show both facts at once. Then try **a missed gene** and switch between **Measured A** and **Simulated S**. Both use saved predictions. Only S starts with a simulated input.
3. **Read the prediction.** The model estimates how gene activity might change with panobinostat. Search any of the 19,720 symbols. Follow the control, reference and prediction for your gene. The bars start at zero. The arrows measure the same numbers from the control, so a small change stays visible. Under **How did we get this number?**, play or pick the five steps for that gene. The table below the chart compares all three profiles and lets you save the three rows as a CSV.
4. **Look at the study.** Tahoe reports a comparison between 2,481 treated cells and 4,846 controls. The chart shows each estimate with one standard error either side. More than a quarter of the estimates are no larger than their standard error, and the guide says so when you open one. Try TMEM176A to see a missing result. Use **Print gene summary** for a one-page handout or download the row as CSV.
5. **Run & data** gives you the files and the command to generate a new prediction.

### Share a result

Choose **Share** (the link icon), review the public link and select **Copy link**. If the browser blocks copying, use **Ctrl+C**, **⌘C** or the device’s Copy action on the selected text. You can also share an individual prediction step, input comparison or study example from the controls beside it.

After you save a file, the guide says what it handed to the browser. It can’t see whether the browser kept the file, so check your downloads.

The link identifies the public chapter, gene, profile and selected teaching controls. Anyone who receives it can see those choices. It excludes local file paths, unsubmitted searches and generated practice tables. Guides built with a local run disable public links because the hosted guide uses the bundled results. Review any CSV or PDF before sharing it.

<img src="assets/cell.svg" width="390" alt="Schematic cell with a nucleus and an enlarged RNA strand">

## What do the numbers mean?

A cell makes RNA as it uses its genes. An RNA profile lists the signals measured for many genes. The values here have been processed to make different samples easier to compare.

CellGemma reads a starting profile, a description of a change and a reference representing a typical response. It writes an ordered list of gene names with plus or minus signs. A second, smaller model called the decoder turns the list into numbers.

![The starting profile, reference and intervention go into CellGemma. A decoder uses the signed list and the reference to estimate RNA levels.](assets/model.svg)

A tag describes an intended direction relative to the **reference**. Check the actual decoder output to learn the size and direction of the numerical correction. To see the predicted change from the **start**, subtract the control from the prediction.

**Try [MDM2 in profile B](https://nick-vi.github.io/cellgemma-demo/#model/MDM2/B).** The model wrote a minus tag for MDM2 in both A and B. In A the level went from 1.457636 to a predicted 0.894536. In B it went from 0.633892 to a predicted 0.651888. For B, even the small numerical correction went in the opposite direction from the retained sign. The table beneath the chart shows the intermediate steps.

The three measured starting profiles come from the same cell line. The guide shows one sampled response per profile. Differences among the predictions can reflect the starting values and the randomness of generation. They tell us little about the reliability of any individual result.

**The study and the model use different units.** The study estimates a ratio between groups. The model estimates an RNA level for one starting profile. The exact study group for that starting profile is unknown. Tahoe also contributed to model training. These data illustrate how to read the evidence. They cannot independently establish accuracy, drug efficacy or a treatment recommendation.

## Choose a data source

| If you want to… | Open this file | Where it came from |
| --- | --- | --- |
| Explore real starting measurements | [Control profiles](data/controls.csv) | First three A549 profiles in [Google’s sample](https://huggingface.co/google/cellgemma-e4b/blob/6212145e0131d3744171739ea5232afc6aaa7c76/controls_sample.json) |
| Practice with invented data | [Counts](data/synthetic-counts.csv) and [arithmetic](data/synthetic.csv) | Two local generators with repeatable seeds |
| See a synthetic input that ran through CellGemma | [Simulated counts and levels](data/resampled-A.csv) and [its own model response](data/runs/S/) | A repeatable resampling of profile A, labeled S throughout |
| Inspect actual model output | Predictions for [A](data/runs/A/predictions.csv), [B](data/runs/B/predictions.csv) and [C](data/runs/C/predictions.csv), with [raw text and settings for each](data/runs/) | [CellGemma E4B](https://huggingface.co/google/cellgemma-e4b) with its Tahoe decoder |
| Examine a published group comparison | [Study table](data/study.csv) | [Tahoe-100M](https://huggingface.co/datasets/tahoebio/Tahoe-100M), plate 11, aligned by gene name |

Import gene symbols as text in a spreadsheet. Blank study estimates are missing. Preserve them as blanks. Keep private or patient data out of public demos.

Google’s sample contains 100 Tahoe and 100 K562 profiles. For other tissues, browse [CELLxGENE Discover](https://cellxgene.cziscience.com/). For more detailed synthetic RNA counts, see [Splatter](https://bioconductor.org/packages/release/bioc/html/splatter.html). Simulated data can test software. Fictional gene names and unprocessed counts do not satisfy the model’s input requirements.

## Can I make my own data?

**Yes.** For a first look, make fictional counts in the [Simulation chapter](https://nick-vi.github.io/cellgemma-demo/#simulate/MDM2/A). We also drew 30,000 gene names using profile A as a set of weights, converted the counts to the model’s scale and ran CellGemma on that artificial profile. Its name is **S**. The [generator](examples/resample.py) reproduces the exact input. For a concrete example, [compare LAS1L in A and S](https://nick-vi.github.io/cellgemma-demo/#simulate/LAS1L/A?input=S).

![Of 7,723 genes with a positive reading, 6,220 were sampled and 1,503 were missed. LAS1L had a chance of being drawn. TNMD had none.](assets/resampling.svg)

This demonstrates sampling noise. We cannot recover the original counts, create a new independent experiment or discover the true response from this simulation. The [technical notes](docs/technical.md#5-simulate-data-safely-and-repeatably) explain the assumptions.

## Can my computer run it?

**The guide runs offline in a browser.** The notebook and small numerical decoder also work without the large model. For a new model response, budget about 15.5 GB for the model files alone.

**CPU generation works.** With eight CPU threads on an Apple M4 Max with 64 GiB of memory, the standard run for profile A took 42 min 22 s to generate 8,192 tokens. Its GPU run took 18 min 59 s. Both reached the output limit without an end marker. The [run records](docs/verification.md#local-model-runs) give the settings and limitations.

[Google estimates about 18 GB of GPU memory](https://gemma.ai/models/cellgemma/inference/) for bfloat16. There is no published minimum CPU RAM figure in the release materials we checked. I would plan for 32 GB of system memory on a CPU machine. That is an estimate. See [hardware and platform notes](docs/runtime.md) for Linux, Windows and macOS.

## Run it yourself

From this directory, Python 3.9 or later is sufficient for these offline examples. On Windows use `py -3` if needed.

```sh
python3 examples/read_data.py --gene MDM2
python3 examples/read_data.py --gene MDM2 --profile B
python3 examples/synthetic_counts.py --cells 6 --draws 50 --seed 7
python3 examples/simulate.py --rows 12 --seed 7
python3 examples/resample.py
python3 -m cellgemma_demo verify
```

For a **new prediction**, install [uv](https://docs.astral.sh/uv/getting-started/installation/) and use the commands below. The first checks the setup. The second fetches about 15.5 GB of model files on first use. See the [runtime guide](docs/runtime.md) for memory, Windows, Linux, Apple silicon, CUDA and offline instructions.

```sh
uv run --locked --extra model python -m cellgemma_demo doctor
uv run --locked --extra model python -m cellgemma_demo run --fetch
```

Each run saves a fresh interactive guide, the full prediction table, input text, generated token IDs and settings in its own directory under `runs/`. Add `--profile S` to the last command to start from the fixed synthetic input. Your runs leave all bundled results unchanged. To try the model online with public sample data, use [Google’s hosted demo](https://huggingface.co/spaces/google/cellgemma).

### Run the notebook

The [notebook](walkthrough.ipynb) contains saved illustrations and output. To reproduce all of it in a fresh Python kernel, use `uv run --locked --extra notebook python tools/notebook.py`. For interactive use, run `uv sync --locked --extra notebook`, open the notebook in a Jupyter-compatible editor and select this project’s `.venv` kernel. Set the gene to `LAS1L` or `TMEM176A` and run all cells again.

## Reproduce the work

The [verification instructions](docs/verification.md) cover source downloads, numerical reconstruction, tests, accessibility and rebuilding the HTML. A separate check uses Pratik Gandhi’s [published benchmark](https://huggingface.co/datasets/pratikgx/cellgemma-e4b-m5-pro-mac-mini-bench) to test the decoder. We generated every example in the guide separately from that benchmark.

This is an independent educational project. See [sources and reuse terms](docs/sources.md) before redistributing data or code. No large language model weights or personal data are bundled.
