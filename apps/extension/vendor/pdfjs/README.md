# pdf.js (vendored)

`pdfjs-dist` 6.5.438 from npm (Apache-2.0, Mozilla Foundation, see `LICENSE`), unmodified:
`build/pdf.min.mjs`, `build/pdf.worker.min.mjs`, `cmaps/`, `standard_fonts/`.
Used by `pdf/viewer.html`. The `wasm/` image decoders (JPEG 2000, JBIG2) are left out to keep the extension small.

To update: download `https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-<version>.tgz`, check its npm integrity hash,
then copy the same files and update `pdf/viewer.css` if `.textLayer` rules changed in `web/pdf_viewer.css`.
