# How the numbers are produced

[Short tour](../README.md) · [Walkthrough notebook](../walkthrough.ipynb) · [Source records](sources.md)

## 1. What the control table measures

Read the first line of [controls.csv](../data/controls.csv). Each row is a gene. The three numbered examples in the source sample are called A, B and C here. Each value is a processed RNA measurement. A value of zero is a recorded value. A missing row or unknown symbol means there is no measurement to display.

The Tahoe sample identifies the cell line as A549, or CVCL_0023. Google describes grouping similar cells within a condition and combining their counts, a procedure called *micro-pseudobulking*. It smooths out some of the variation between individual cells. The study’s cell counts and the number of supplied profiles answer different questions.

Google’s [technical report, Table M.4](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf#page=31) lists a target neighborhood size of 20 cells and a library depth of 1,543 for Tahoe. Those are processing settings. The supplied JSON does not give us every cell membership. The profile values are already on the processed scale. Do not normalize them again.

The [source check](../tools/extract.py) verifies that the sum of `exp(value) − 1` over all genes in each column is within 0.01 of 1,543. This checks the scale. The original raw molecule counts cannot be reconstructed from these processed values alone.

## 2. From RNA to a model prompt

![Diagram showing two ranked gene lists and an intervention entering the model, followed by signed names and the Tahoe decoder](../assets/model.svg)

In this example a *perturbation* means a change to a cell’s environment. The fixed public question concerns panobinostat in A549. The [model release](https://huggingface.co/google/cellgemma-e4b/blob/6212145e0131d3744171739ea5232afc6aaa7c76/README.md) provides the exact example text and field order.

For each gene, write `x` for the control and `d` for its release-supplied typical change. Compute the reference `b = max(0, x + d)`. The typical change comes from the model release. We never fit it using the study table displayed in this guide.

The [prompt builder](../cellgemma_demo/inputs.py) converts the control and mean shifts to float32. It sorts each of the two vectors from highest to lowest, keeping up to 1,000 gene names with positive values. The prompt contains the task, the public example, the source list, the reference list and the target field in the Gemma turn format. Compare the saved prompts for [A](../data/runs/A/prompt.txt), [B](../data/runs/B/prompt.txt) and [C](../data/runs/C/prompt.txt). The question stays fixed. Each pair of ranked lists comes from that run’s starting profile.

The guide breaks ties alphabetically when displaying its short charts. Inference uses the release’s NumPy sort. Tied entries can change order across NumPy versions and hardware. For reproducibility keep the prompt as well as the seed.

## 3. Read the output in two steps

**First, read the tags.** The language model produces an ordered sequence of signed gene names. A plus or minus expresses an intended direction relative to the reference. A tag does not provide an effect size or a confidence score. The [saved text](../data/runs/A/response.txt) excludes special tokens. The [token IDs](../data/runs/A/tokens.json) preserve the generated sequence, including any stop token.

**Then, decode the values.** The [Tahoe decoder](../cellgemma_demo/decoder.py) is a small neural network. It uses the rank within each sign list, the size of both lists, the numeric reference for that gene and a code for the global-reference task. For the exact features we follow the released inference implementation. Its positive flag is 1 for a plus and 0 for a minus. Ranks start at zero. The numeric reference is appended to the 12 features before batch normalization and three hidden layers.

We keep the order of known signed symbols within each list. The published implementation writes the plus list, then the minus list. If an index repeats, we explicitly retain the last write in this order. A gene present with both signs therefore keeps the last negative-list occurrence. Counts, repetitions, conflicts and ignored words are reported in [run.json](../data/runs/A/run.json). Inspect them before interpreting an individual example.

The decoder learns the correction without enforcing a sign constraint. The correction can disagree with the tag. A gene absent from the signed list receives zero correction, leaving its reference value intact. That is different from predicting zero expression or no change from the original profile.

| Quantity | Calculation | Interpretation |
| --- | --- | --- |
| Reference | `max(0, control + mean_shift)` | Typical response with a floor of zero |
| Correction | `prediction − reference` | Numerical adjustment to the typical response |
| Net change | `prediction − control` | Predicted change from the start |

The official code calls the last array `lfc`. In this pipeline it is a subtraction on the processed scale. Do not interpret it as a percentage or a group log₂ fold change. Values are decoded in float32, then written with nine significant digits. The guide rounds for display after doing the arithmetic.

**A real example of a sign conflict.** In [B’s output](../data/runs/B/predictions.csv), MDM2 appears twice. The retained tag is negative, at position 3,010 and rank 1,504 in the negative list. The reference is 0.651788712 and the prediction is 0.651888311. Subtracting the reference gives a small **positive** correction, approximately +0.0000996. Subtracting the control of 0.633892 gives a net change of about +0.0179963. Neither number is a confidence score.

**Rounding near zero.** The decoder formula keeps expression nonnegative in exact arithmetic. Subtracting almost equal float32 numbers can cross that boundary by one representable step. We preserve the original negative number in `tags.roundoff_to_zero` and display zero only when the correction is exactly the next float32 value below the negative reference. Larger negative excursions, a negative result from a zero reference and non-finite values stop verification. The [extended CPU record](../data/checks/cpu-A-extended/run.json) has one such case for ACAN. The [tests](../tests/test_model.py) check the boundary in both directions.

**A check you can do by hand.** A starting value of 8, typical change of −3 and correction of +2 give a reference of 5 and a result of 7. The net change is −1. This is a fictional example. Run [the notebook](../walkthrough.ipynb) to do the same checks on a measured input and a real prediction.

## 4. Compare with the right kind of evidence

<img src="../assets/study.svg" width="420" alt="Control and treated groups in the A549 study, with 4,846 and 2,481 cells respectively">

The [published Tahoe group comparison](../data/study.csv) and the model share the cell line, drug and concentration. The control profile’s exact source plate and its constituent cells are not established by the release. The experimental data compare separate groups. None of these records gives a one-to-one before-and-after observation for a specific cell.

Tahoe reports a group **log₂ fold change**. Raise 2 to that power to obtain an estimated ratio of treated to control levels. Standard error reflects uncertainty in the estimate. The adjusted p-value is a multiple-testing statistic. A missing estimate stays blank. A reported zero p-value can reflect finite storage precision.

For example, the published group result for MDM2 is approximately −2.927 on the log₂ scale. That corresponds to about 0.13 times the control group’s RNA level. The model’s net change is in different units and for a different object. Subtracting the two numbers would be meaningless.

For a genuine evaluation, agree on the question with a biologist, use independent held-out conditions and comparable control groups, align the processing and measurement scales, and compare with a simple reference predictor. Account for independent biological replicates. Cells from the same experiment can share many sources of variation. Counting them as independent experiments can overstate the evidence. Tahoe contributed to model training. Use this example to learn to read a prediction. It cannot establish efficacy or measure generalization.

## 5. Simulate data safely and repeatably

[synthetic_counts.py](../examples/synthetic_counts.py) makes eight fictional gene labels. Each column is a sample with replacement from weights 12, 8, 5, 3, 2, 1, 1, 1. The counts in a column follow a multinomial sampling model and always sum to the requested number of draws. Python and the browser use the same deterministic integer sequence. The seed controls reproducibility, with no connection to the CellGemma seed.

The last row has probability 1/33 on each draw. Under independent sampling with replacement, the probability of seeing zero copies in a column of `n` draws is `(32/33)^n`. At 30 draws that is about 40%. A zero can occur even when a label is in the bag. Try 10 and 100 draws with the same seed. Notice the zeros in the lower-frequency rows. This example illustrates sampling variation under fixed weights. It has no cell types, learned gene relationships, batch effects or drug response. [simulate.py](../examples/simulate.py) separately generates arithmetic examples. Both scripts write CSV to standard output.

### A simulated input that runs through CellGemma

[Profile S](../data/resampled-A.csv) is a more demanding software check. It uses the gene labels and relative abundances from [measured profile A](../data/controls.csv). Run `python3 examples/resample.py` to recompute its rows and compare them with the packaged CSV. You can also try `python3 examples/resample.py --draws 10000 --seed 21 --output runs/practice.csv` for a separate table. The demonstration runner recognizes only the fixed version of S. Changing the practice file cannot change a published result.

1. Compute a weight for each gene as `w = exp(control_A) − 1`. This reverses the logarithm and leaves the normalization in place. The original raw counts remain unknown.
2. Sample 30,000 times with replacement. A draw picks gene i with probability `w_i / sum(w)`. The [generator](../cellgemma_demo/resampling.py) uses cumulative weights in file order and a Park–Miller sequence with multiplier 48,271 and seed 7. The total of 30,000 is a teaching choice.
3. For a gene drawn n times, store `ln(1 + 1543 × n / 30000)`. Use the released mean shifts to form its reference. This puts S on the expected numerical scale while preserving the gene order.
4. Build the same kind of ranked lists and run the same model and decoder. Inspect the [prompt](../data/runs/S/prompt.txt), [model output](../data/runs/S/response.txt), [predictions](../data/runs/S/predictions.csv) and [settings](../data/runs/S/run.json). Model sampling uses its own seed, 42.

A check by hand is possible for MDM2. The simulated count is 72. Substituting 72 into the formula gives about 1.54824. For LAS1L, the actual measured start was 0.037183 and the synthetic count was zero. The chance of missing it in 30,000 independent draws is about 47.9%. TNMD started at zero and cannot be sampled at all.

S has only 57 distinct numerical levels. There are 199 genes tied at the cutoff for the first 1,000 ranked names. A different ordering of tied genes can change which names reach the model. More generally, resampling from one profile cannot introduce genes with zero weight, model variation between donors, or reproduce relationships between genes beyond the fixed-sum sampling constraint. The saved result shows what the software did with this particular synthetic input. It is not an observation of a cell’s response.

For more sophisticated statistical simulations, read the [Splatter paper](https://doi.org/10.1186/s13059-017-1305-0) and [a review of simulation limitations](https://doi.org/10.1186/s13059-023-02904-1). A realistic marginal distribution by itself cannot establish how a real cell will respond.

## Column reference

| File | Key fields |
| --- | --- |
| [controls.csv](../data/controls.csv) | `gene`, `control_A`, `control_B`, `control_C` in processed units |
| [predictions.csv](../data/runs/A/predictions.csv) | `gene`, `control`, `mean_shift`, `reference`, `prediction`, `correction` and `net_change` in the same units |
| Prediction tags | `tag` is +, − or blank. `position` starts at 1 in the combined text. `rank` starts at 0 within its sign. `occurrences` counts all matching entries. Blank tag, rank and position indicate an absent tag. |
| [resampled-A.csv](../data/resampled-A.csv) | `gene`, `synthetic_count` and `synthetic_level` for S. The latter is the processed value used as the model input. |
| [study.csv](../data/study.csv) | `gene` is the model symbol. `study_gene` preserves the original case. `status` distinguishes a supplied estimate from a missing one. `log2_fold_change`, `standard_error` and `adjusted_p` come from Tahoe. |
| [run.json](../data/runs/A/run.json) | Model and source identities, generation settings, lengths, timings, software, tag counts and SHA-256 checksums for the output files |
