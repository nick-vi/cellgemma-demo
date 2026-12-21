# Reading CellGemma

CellGemma predicts how a cell’s gene activity might change after an intervention such as a drug treatment. This illustrated demo starts with a measured cell and explains how to read one saved prediction.

**Open [index.html](index.html) in a web browser.** If you are reading this on a code hosting site, download the file first. You can share that one file on its own. It contains the pictures, the interactive examples and the credits.

No install, account, model weights or GPU are needed. The guide runs offline. External resources open only when you follow a link.

## A three-minute tour

1. **Read a cell.** Switch from A to B. Both are control cells, yet the gene with the highest RNA reading changes. Open **Look up a gene** and compare GAPDH in all three cells.
2. **Simulate.** A fictional gene starts at 8. The typical change is −3, giving a reference of 5. Add a correction of +2. The result is 7. Change the correction to +3 and the result returns to 8.
3. **Replay.** Choose ZMIZ2 in the saved CellGemma example. It has a plus sign even though the predicted level is below the control. Try PCBP2 and then GAPDH. Each teaches a different way to read the result.
4. **Find data.** Save the control table, practice counts or recorded example as a CSV. In a spreadsheet, import gene symbols as text to preserve their names. For a live prediction, use the public example in [Google’s separate demo](https://huggingface.co/spaces/google/cellgemma). Keep private data out of public demos.

**The takeaway** is that a sign describes a correction to a reference. To see the predicted change from the original cell, compare the final prediction with the control.

<img src="assets/cell.svg" alt="Illustrated cell with a nucleus and a magnified strand of RNA" width="420">

## What are these numbers?

Cells use genes to make RNA. A gene expression profile is a list of genes and how much RNA from each one was detected. One way to store it is a table with one row per gene and one column per cell. A drug, an immune signal or another change to a cell’s environment is called a *perturbation*.

CellGemma uses a starting profile, a description of a perturbation and a reference built from average changes. It predicts what may differ from that reference. A second, smaller model turns the ranked gene names into numbers.

![How the control, average reference, intervention and decoder fit together](assets/model.svg)

| Open this example | What it contains | What it can teach |
| --- | --- | --- |
| [Three measured controls](data/controls.csv) | 19,720 genes from Google’s processed Tahoe sample | What a real starting table looks like |
| [Synthetic counts](data/synthetic-counts.csv) | Fictional labels and invented integer counts | Test imports, sorting, missing signals and plots |
| [Synthetic arithmetic](data/synthetic.csv) | Four made-up before, reference and result examples | Test signs and differences |
| [Saved prediction](data/recording.csv) | Six genes from a previously recorded CellGemma run | How to read an estimate, including a gene with no tag |

The controls come from lab cell profiles. **There is no measured treated sample in this package.** The saved prediction is a model output, and the artificial examples are teaching aids. Neither can show whether the drug worked. This guide makes no new predictions and gives no treatment advice.

## Where to get data

| Your question | Start here |
| --- | --- |
| Can we try a real starting cell today? | Use the three controls above or [Google’s sample file](https://huggingface.co/google/cellgemma-e4b/blob/6212145e0131d3744171739ea5232afc6aaa7c76/controls_sample.json) with 100 Tahoe and 100 K562 controls. |
| What do other human cells look like? | [CZ CELLxGENE Discover](https://cellxgene.cziscience.com/) lets you browse expression across cell types and tissues. |
| Do measured responses exist? | [Tahoe-100M](https://huggingface.co/datasets/tahoebio/Tahoe-100M) includes controls and drug-treated cells. Confirm which samples belong together and check whether the model already saw them. |
| Can we make practice data? | The two synthetic examples above are ready to open. For a statistical count simulator, see [Splatter](https://bioconductor.org/packages/release/bioc/html/splatter.html) and its [paper](https://doi.org/10.1186/s13059-017-1305-0). |

**A good question for the first conversation** is whether the goal is to understand an output, test some software, or evaluate a biological hypothesis. Only the last one requires independent biological measurements. A realistic-looking spreadsheet alone cannot answer it.

## For someone who writes code

The [technical notes](docs/technical.md) cover the calculations, data formats, synthetic examples, reproducibility checks and limits. The [data credits](docs/sources.md) explain where each file came from. The examples below work offline with Python 3.9 or later and its standard library. On Windows, use `py -3` if that is how you launch Python.

```sh
python3 examples/read_data.py --cell B
python3 examples/read_data.py --gene ZMIZ2
python3 examples/synthetic_counts.py --cells 5 --seed 7
python3 examples/simulate.py --rows 5 --seed 7
python3 -m unittest discover -s tests -v
```

This is an independent teaching project. Google DeepMind provides the model and control samples. The recording is adapted from [Pratik Gandhi’s published benchmark](https://huggingface.co/datasets/pratikgx/cellgemma-e4b-m5-pro-mac-mini-bench) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The guide uses six selected rows and adds its own comparisons and illustrations.
