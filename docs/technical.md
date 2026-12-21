# Reading the numbers

[Back to the short tour](../README.md) · [Data sources and reuse](sources.md)

## 1. What CellGemma reads

Open [controls.csv](../data/controls.csv). Each row has one gene symbol and three processed RNA values. Each column represents a different control cell. All three samples describe starting conditions. The values use the scale supplied by Google. Treat them as processed expression values, never molecule counts, probabilities or percentages.

In the [published inference example](https://gemma.ai/models/cellgemma/inference/), the following pieces travel together.

- The **control** is an expression vector for a starting cell. The model sees a ranked list of up to 1,000 genes with positive values.
- The **reference** starts with that control and adds a typical shift for each gene. Its own ranked list describes an average response.
- The **intervention** describes the change being considered. The saved example uses the Tahoe drug example from the model card.
- The **decoder** is a separate, dataset-specific model. It uses the numeric reference along with the signs, ranks and list lengths from the model output to estimate expression. The alignment of the gene names, values, preprocessing and decoder matters.

![Two-stage prediction diagram](../assets/model.svg)

CellGemma generates signed gene names such as `+ZMIZ2`. The sign refers to the correction relative to the reference. The tag alone tells you neither a probability nor an effect size. The [Google model card](https://huggingface.co/google/cellgemma-e4b) explains the input contract and limitations. The technical report describes additional choices of reference during training. This guide follows the public example’s global reference.

## 2. Work through one gene

Pick ZMIZ2 in [recording.csv](../data/recording.csv). The values below are in the same processed units. Round only at the end.

| Quantity | How to get it | Rounded value |
| --- | --- | ---: |
| Control | Processed starting measurement | 0.037183 |
| Mean shift | Average shift supplied for that gene | −0.013930 |
| Reference | Maximum of zero and the sum of the first two values | 0.023253 |
| Predicted level | Saved decoder output | 0.032210 |
| Correction | Predicted level minus reference | +0.008957 |
| Net change | Predicted level minus control | −0.004973 |

The predicted value falls **between** the reference and the control. That explains the plus sign and the negative net change. This small example was chosen to explain a sign convention. No significance test or treatment conclusion follows.

The recorded file contains two other edge cases. PCBP2 has a negative correction but ends above the control. GAPDH was absent from the full signed list, so this decoder leaves it at its reference. A missing tag still allows a nonzero difference from the starting value. A gene absent from the six-row excerpt is a separate case. The guide makes no claim about other genes’ tags.

### What the columns mean

- `gene` is the symbol. `sign` is the saved tag prefix. `tag_position` counts space-separated entries from 1 in the combined signed list. The decoder uses separate, zero-based ranks within the positive and negative lists.
- `control_A` is the first control cast to float32. `mean_shift` is the matching Tahoe per-gene shift cast to float32. `reference` includes the zero floor.
- `prediction` and `net_change` come from the publisher’s `expr` and `lfc` arrays. For this run the upstream script defines `lfc` as subtraction on its processed scale. Avoid interpreting it as percentage change or a ratio of raw counts.
- `correction` is calculated here by subtracting the reference from the saved prediction. Rounding the source JSON, float32 arithmetic and the displayed precision can introduce small differences.

The run used greedy decoding with a BF16 model. It reached the 8,192-token limit and contains 4,096 signed entries covering 3,772 distinct symbols. Some tags recur. We retained the publisher’s decoded numbers and chose genes with a single occurrence or none. The positions belong to this one run. Repeating the example in another runtime or using the sampled settings in Google’s guide can give different output.

## 3. Make practice data

All commands start in the repository root. Use a modern Python 3 interpreter. No package installation is required.

```sh
python3 examples/synthetic_counts.py --cells 4 --draws 30 --seed 7
python3 examples/simulate.py --rows 12 --seed 7
```

The first script draws fictional labels from a weighted bag. Each column sums to the chosen number of draws. Some low-frequency labels have zeros even when the underlying weight is positive. It illustrates sampling variability under made-up assumptions. The second script generates rows for the control/reference arithmetic. The seed makes the choices repeatable on the same Python version.

These artificial files are for testing parsers, charts and edge cases. They deliberately use invented labels and arbitrary values. They do not satisfy CellGemma’s input contract. A plausible count distribution by itself provides no evidence about how an intervention affects a real cell. For a more complete simulator see [Splatter](https://doi.org/10.1186/s13059-017-1305-0) and a [review of simulation limitations](https://doi.org/10.1186/s13059-023-02904-1).

## 4. What would an accuracy check require?

A saved prediction demonstrates what the software emitted. To ask whether it was right, find independently measured treated samples with comparable controls, ask a domain expert which groups are comparable and account for variation across independent biological replicates. Single-cell RNA measurements commonly use separate cells for the treated and control groups. Avoid inventing a one-to-one before-and-after pairing.

Check cell context, timing, measurement method, units and any overlap with the training data. Choose a metric before comparing the model with a simple average on held-out data. Tahoe featured in CellGemma training. Its public availability alone cannot establish that a particular subset is independent. The [original report](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf#page=6) describes its evaluation splits.

## 5. Reproduce the files

```sh
python3 examples/read_data.py --cell A --gene ZMIZ2
python3 examples/read_data.py --cell B --gene ZMIZ2
python3 tools/build.py --check
python3 -m unittest discover -s tests -v
```

The second command should show a control value and explicitly report that there is no saved prediction for B in this excerpt. The standalone guide contains three complete control columns, the synthetic count table and six example predictions. The chart shows the top eight readings. The lookup searches every row in the control table. Edit the sources in `src/` or `assets/`, then run `python3 tools/build.py` to regenerate `index.html` locally.

**Optional source verification** downloads about 67 MB from Hugging Face into memory. It requires internet access, reads only the four pinned files in [sources.json](../data/sources.json), checks their SHA-256 hashes and regenerates the two derived CSVs for comparison. It never loads a model or runs downloaded code.

```sh
python3 tools/extract.py --download
```

For an offline source check, put the four upstream files in one directory under their original basenames and use `python3 tools/extract.py --local PATH_TO_FILES`. The default behavior compares bytes. Add `--write` only to intentionally regenerate the two derived CSVs. This verifies the excerpt and the input alignment. Reproducing the original model execution and testing biological accuracy are separate tasks.
