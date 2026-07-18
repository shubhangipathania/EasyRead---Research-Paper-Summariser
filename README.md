<div align="center">

# § EasyRead

**Read the paper, skip the slog.**

A fully offline research paper summarizer that runs entirely in your browser — no API key, no backend, no build step, no data ever leaves your machine.

[Features](#features) • [How It Works](#how-it-works) • [Getting Started](#getting-started) • [Project Structure](#project-structure) • [Customizing](#customizing) • [Limitations](#limitations)

</div>

---

## Overview

EasyRead takes a research PDF and turns it into a structured, plain-language summary — overview, key contributions, methodology, results, limitations, and conclusion — with key terms pulled out into a margin sidebar, the way you'd annotate a paper by hand.

It's a single static site: three JavaScript files and a stylesheet, no server, no dependencies to install, no account to create. Text extraction and summarization both happen client-side.

## Features

- 📄 **Drag-and-drop PDF upload** — or click to browse
- 🧠 **Offline extractive summarization** — no LLM, no API key, no rate limits
- 🗂️ **Structured output** — overview, contributions, methodology, results, limitations, conclusion
- 🏷️ **Automatic keyword extraction** — pulled into a margin-notes sidebar
- 📊 **Readability rating** — Beginner-friendly / Intermediate / Advanced, via a Flesch reading-ease estimate
- ⬇️ **Export summaries** as plain-text files
- 🎨 **Dark, distraction-free reading UI**
- 🔒 **100% private** — nothing is uploaded anywhere; everything runs in the browser tab

## How It Works

Earlier iterations of this project called an LLM API for summarization. This version replaces that with a self-contained statistical NLP pipeline (`nlp.js`):

1. **Extraction** — [PDF.js](https://mozilla.github.io/pdf.js/) pulls text out of the PDF, grouping text items by vertical position to reconstruct line structure.
2. **Section detection** — regex rules look for standalone lines matching common academic headers (*Abstract, Introduction, Methodology, Results, Limitations, Conclusion, ...*) and split the document into those buckets.
3. **Extractive summarization** — sentences within each section are scored by how many high-frequency, non-stopword terms they contain (a Luhn-style approach), with a boost for sentences containing cue phrases like *"we propose"*, *"outperforms"*, or *"limitation"*. The top-scoring sentences, in their original order, become that section's summary.
4. **Keyword extraction** — the most frequent meaningful unigrams and bigrams in the document, after stopword removal.
5. **Difficulty rating** — a [Flesch reading-ease](https://en.wikipedia.org/wiki/Flesch%E2%80%93Kincaid_readability_tests) score over the whole document, bucketed into three tiers.

This is genuinely *extractive* — it reuses the paper's own sentences rather than generating new prose — which means no API dependency, no cost, and no latency, at the cost of being less fluent than an LLM-generated summary.

## Getting Started

### Prerequisites

None. Any modern browser (Chrome, Firefox, Edge, Safari) works.

### Installation

```bash
git clone https://github.com/<your-username>/easyread.git
cd easyread
```

### Run it

**Simplest:** double-click `index.html`.

**Recommended:** some browsers restrict local-file access for the PDF.js worker when opened via `file://`, so serve it over a tiny local server instead:

```bash
python3 -m http.server 8000
```

Then open **http://localhost:8000**.

## Project Structure

```
easyread/
├── index.html    # page structure & markup
├── styles.css    # dark theme, layout, typography
├── app.js        # UI logic — upload, rendering, PDF extraction
└── nlp.js        # the offline summarization engine
```

## Customizing

| What | Where |
|---|---|
| Recognized section headers | `HEADER_RULES` in `nlp.js` |
| Stopword list | `STOPWORDS` in `nlp.js` |
| Cue phrases for contributions/results/limitations | `CUES` in `nlp.js` |
| Colors, fonts, spacing | CSS variables at the top of `styles.css` |
| Truncation / performance tuning | `extractPdfLines` in `app.js` |

## Limitations

- Section detection relies on the paper having recognizable headers on their own line. Papers without clear structure still get a usable overview and key contributions, but methodology/results/limitations may fall back to "not detected."
- Scanned PDFs with no embedded text layer can't be summarized (no OCR is performed) — this surfaces as a clear error instead of a blank summary.
- Summaries are extractive, not generative — they're built from the paper's actual sentences.
- Papers are kept in memory for the current browser tab only; refreshing the page clears your library. Nothing is written to disk besides what you explicitly download.

## Tech Stack

- Vanilla JavaScript (no framework, no build tooling)
- [PDF.js](https://mozilla.github.io/pdf.js/) for PDF text extraction
- [Source Serif 4](https://fonts.google.com/specimen/Source+Serif+4), [Inter](https://fonts.google.com/specimen/Inter), and [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono) via Google Fonts

## License

[MIT](LICENSE) — feel free to fork, modify, and use this however you'd like.

## Contributing

Issues and pull requests are welcome. If you're improving the summarization quality, the interesting surface area is entirely in `nlp.js` — section detection rules, sentence scoring, and keyword extraction.
