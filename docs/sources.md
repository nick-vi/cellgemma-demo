# Data sources and reuse

[Short tour](../README.md) · [Technical notes](technical.md) · [Check the sources](verification.md)

The browser guide uses the local tables and separate model results for three measured starting profiles and one synthetic input. Following an external link takes you to its publisher. No private samples, patient records or user-provided measurements are included.

## Control data and model

Google DeepMind, [CellGemma E4B at revision 6212145e0131](https://huggingface.co/google/cellgemma-e4b/tree/6212145e0131d3744171739ea5232afc6aaa7c76), [Apache License 2.0](../licenses/Apache-2.0.txt).

[model.json](../data/model.json) records the complete revision, source paths, file sizes and SHA-256 checksums. The large model and tokenizer are fetched separately. The [control table](../data/controls.csv) is a selection and transposition of the first three Tahoe profiles in [controls_sample.json](https://huggingface.co/google/cellgemma-e4b/blob/6212145e0131d3744171739ea5232afc6aaa7c76/controls_sample.json). The original contains 100 Tahoe A549 and 100 K562 profiles. We retained all 19,720 column-aligned Tahoe gene symbols in source order.

| Local label | Index in the Tahoe sample | Source identifier |
| --- | ---: | --- |
| A | 0 | `95_006_105-lib_1873` |
| B | 1 | `96_177_108-lib_1873` |
| C | 2 | `96_165_083-lib_1882` |

The [Tahoe decoder files](../data/tahoe/) are exact copies of Google’s [decoder configuration, mean shifts and small neural network](https://huggingface.co/google/cellgemma-e4b/tree/6212145e0131d3744171739ea5232afc6aaa7c76/decoders/tahoe). This includes a 12,100-byte safetensors file. These are distinct from the separately downloaded main model weights.

The [prompt builder](../cellgemma_demo/inputs.py), [generation code](../cellgemma_demo/runner.py) and [decoder](../cellgemma_demo/decoder.py) adapt the public [inference example](https://huggingface.co/google/cellgemma-e4b/blob/6212145e0131d3744171739ea5232afc6aaa7c76/README.md). The adaptations fix the question to the published Tahoe example, load local assets, check file identities, track duplicates, preserve the raw output and record numerical results. The profile and model diagrams are original illustrations. [Google’s technical report](https://storage.googleapis.com/deepmind-media/gemma/cellgemma-report.pdf#page=31) describes the preprocessing and grouping.

The guide’s Prediction page uses three separately generated responses, one per measured starting profile. [A](../data/runs/A/run.json), [B](../data/runs/B/run.json) and [C](../data/runs/C/run.json) each have a separate record and payloads. Each [prediction table](../data/runs/A/predictions.csv) joins the run’s output with its starting values, mean shifts, reference, tag positions and calculated changes. It is model output. The reference shifts are those supplied with the release. The separate study table is never passed to the model.

## Group results

Zhang, Ubas, de Borja, Svensson and colleagues, [Tahoe-100M](https://huggingface.co/datasets/tahoebio/Tahoe-100M/tree/349e2a55f5538a3e73b32a06c6bdd8e9e87011e8), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). See the [peer-reviewed study](https://pubmed.ncbi.nlm.nih.gov/42753697/) and the [dataset documentation](https://huggingface.co/datasets/tahoebio/Tahoe-100M).

[study.json](../data/study.json) records the data revision, files and selection. [The extraction script](../tools/study.py) checks the public [sample metadata](https://huggingface.co/datasets/tahoebio/Tahoe-100M/blob/349e2a55f5538a3e73b32a06c6bdd8e9e87011e8/metadata/sample_metadata.parquet) and [cell line metadata](https://huggingface.co/datasets/tahoebio/Tahoe-100M/blob/349e2a55f5538a3e73b32a06c6bdd8e9e87011e8/metadata/cell_line_metadata.parquet) against the [published group comparison](https://huggingface.co/datasets/tahoebio/Tahoe-100M/blob/349e2a55f5538a3e73b32a06c6bdd8e9e87011e8/metadata/pseudobulk_differential_expression/train-00015-of-01026.parquet).

We selected A549 (CVCL_0023), panobinostat at 0.5 µM on plate 11, sample `smp_2546`, with 2,481 treated cells and 4,846 controls. The table reports the study’s group estimates. We did not fit a new statistical model or infer which of these cells were in the input.

The published contrast has 62,710 unique gene names. Of the 19,720 symbols in the CellGemma sample, 19,491 match character for character. The remaining 229 match uniquely when uppercased according to the model’s convention. We preserve both spellings, reject collisions and perform no alias guessing. The [derived table](../data/study.csv) has 16,716 estimates and 3,004 rows with no estimate. The source field names are `log2FoldChange`, `lfcSE` and `padj`. Blank fields preserve unavailable values. Numeric zeros remain zeros.

This is a comparison of different sample populations. The public control identifiers alone do not establish a match to plate 11. Tahoe data were used in model training, so the study cannot serve as an independent test without additional split and provenance evidence.

## External software check

Pratik Gandhi, [CellGemma E4B on a 64GB M5 Pro Mac mini](https://huggingface.co/datasets/pratikgx/cellgemma-e4b-m5-pro-mac-mini-bench/tree/9ee4e7c0e51808d0a86b19782c01d8ce0afe1b4f/mlx/results/transformers-bf16-greedy), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

[benchmark.json](../data/benchmark.json) identifies the two public files used by [crosscheck.py](../tools/crosscheck.py). We select the first timed Tahoe BF16 greedy response, recompute the numerical vectors, and compare them with the publisher’s arrays. The [benchmark script](https://huggingface.co/datasets/pratikgx/cellgemma-e4b-m5-pro-mac-mini-bench/blob/9ee4e7c0e51808d0a86b19782c01d8ce0afe1b4f/mlx/scripts/bench_quant.py) specifies control index 0. This reference reaches the 8,192-token limit. Its role is to test the software, including repeated tags. The benchmark files are fetched only by this optional check and are excluded from the ZIP.

## Synthetic examples and additional data

The two [practice generators](../examples/) use invented labels and arbitrary parameters. They produce [counts](../data/synthetic-counts.csv) and [arithmetic exercises](../data/synthetic.csv) with no downloaded biological records.

The [resampled input](../data/resampled-A.csv) is a synthetic derivative of Google’s profile A. It uses the gene list and relative weights from that profile and the same licensing terms. The [recipe](technical.md#5-simulate-data-safely-and-repeatably) describes how we generated the counts and processed values. The [result for S](../data/runs/S/run.json) records the recipe and the hash of this separate input. It is shown only in Simulation. The extra [CPU checks](../data/checks/) use measured profile A and are documented in [verification](verification.md#local-model-runs).

For more datasets, see [CZ CELLxGENE Discover](https://cellxgene.cziscience.com/). For a statistical simulator, see [Splatter](https://bioconductor.org/packages/release/bioc/html/splatter.html). These resources are optional. Review access and reuse conditions before sharing a new dataset.

Keep the applicable license and credit information with redistributed material. This project is independent and implies no endorsement by the original authors or their institutions.
