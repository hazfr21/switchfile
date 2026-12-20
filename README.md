# Switchfile

A file converter that runs in your browser. Pick **Word to PDF**, choose a document, and the download starts when it’s ready.

[**Open Switchfile**](https://hazfr21.github.io/switchfile/)  ·  [PDF tools](https://hazfr21.github.io/switchfile/#tools)  ·  [Download the offline app](https://hazfr21.github.io/switchfile/Switchfile.zip)

[![Switchfile home screen with a file picker and quick conversions](docs/switchfile.jpg)](https://hazfr21.github.io/switchfile/)

## How to use it

- **One file** — Choose a shortcut or search **All formats**. Pick the file to convert and download it.
- **Mixed batch** — Drop files together. Change any output in its row, then download each result or save a ZIP.
- **PDF tools** — Merge in the order you choose, split a PDF into separate files, extract page ranges, rotate pages, or turn several images into a PDF.
- **Offline** — Extract `Switchfile.zip` once, then open `Switchfile.html` in a recent desktop browser. The file includes the conversion engines and fonts.

## Checking a Word report

Select **Choose files** and open a DOC or DOCX document. **Preview** lets you check the generated PDF page by page, jump to a page number, or zoom in. Word conversions use Word-style line wrapping, keep manually ended lines from stretching, and ignore empty picture outlines.

- **Hide picture borders** removes frames added by Word, including intentional ones. Lines inside the image itself remain.
- **Reduce page gaps** trims plain blank paragraphs immediately after hard page breaks and keeps styled headings with the following text.
- **Even word spacing** aligns justified body paragraphs to the starting margin. Centered titles retain their alignment.

The preview and the file in the queue update together. **Reset** restores the initial conversion. Download the revised copy when ready. These adjustments apply only to the current result and leave the original document untouched.

## Format guide

| Input | Available conversions |
| --- | --- |
| Word (DOC, DOCX) | PDF, Markdown, plain text, and DOC to DOCX |
| PDF | Word, JPG, PNG, plain text, Markdown |
| Excel (XLS, XLSX) | PDF, CSV, TSV, JSON, and XLS to XLSX |
| PowerPoint (PPT, PPTX) | PDF, Markdown |
| JPG, JPEG, PNG, WebP, GIF, BMP, AVIF | PDF, JPG, PNG, WebP |
| CSV, TSV, JSON | XLSX, PDF, other supported table formats |
| Plain text, Markdown source | PDF, DOCX |
| MP3, WAV, FLAC, AAC, M4A, OGG, Opus, MP4, WebM | MP3 or WAV audio, depending on browser codec support |

The app lists compatible outputs for each input and skips same-format copies.

## Privacy and limits

Switchfile is a static site. The browser loads code and fonts from GitHub Pages. Files are processed locally, with no conversion server, analytics, or login. Only the theme preference is saved by the app. Clear the list or close the tab when you finish. Downloads are saved by your browser.

- Up to 20 files per batch, 100 MB per file, 250 MB combined. Available memory may limit large jobs.
- Check the output before sharing it. Fonts, page breaks, tables, formulas, and advanced Office features can change. PDF to Word may use positioned text boxes. Scans need a separate OCR tool. Password-protected files are unsupported.
- Table exports use stored values from the first worksheet. JSON input must be an array of records or rows. CSV and TSV exports escape possible spreadsheet formulas. Text input uses UTF-8. Markdown is treated as source text.
- Images use the first frame, up to 40 megapixels. PDF image export accepts up to 100 pages and returns a ZIP for multiple pages. Split handles up to 300 pages.
- Audio export accepts up to 20 minutes of browser-decodable audio. MP4 and WebM inputs supply the audio track only.

## Build and check

Use Linux with Node.js 24, Python 3.12, Chrome, and the Liberation fonts package. On Ubuntu install `fonts-liberation2` if the fonts are missing. Run Python commands inside a virtual environment.

```sh
npm ci --ignore-scripts
npm run build
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [localhost:8000](http://localhost:8000). In a separate terminal, generate synthetic samples and test both editions.

```sh
python -m pip install python-docx python-pptx openpyxl Pillow pymupdf
python tests/samples.py
CHROME_PATH="$(command -v google-chrome)" npm test
python tests/verify.py
```

The tests use Playwright to download conversions, check requests, and repeat core workflows with networking turned off. Independent readers reopen the results and verify their contents. GitHub Actions publishes only `dist/` after the checks pass on `main`.

## Components

Switchfile uses Ream for Office conversion, PDF.js and pdf-lib for PDF tools, Papa Parse for tables, fflate for archives, and the LAME encoder via @breezystack/lamejs for MP3. The interface uses Lucide, DM Sans, and Manrope. Liberation Sans and Serif are bundled for document rendering.

[Third-party notices](https://hazfr21.github.io/switchfile/notices.txt) are also available in **How it works** in both editions.
