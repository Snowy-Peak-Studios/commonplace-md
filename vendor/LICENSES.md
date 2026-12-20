# Third-party code in vendor/

`vendor.js` is built by `tools/vendor` from these npm packages (exact versions in `tools/vendor/package-lock.json`):

| Package | License |
|---|---|
| CodeMirror 6 (`@codemirror/*`, `@lezer/*`, `style-mod`, `w3c-keyname`, `crelt`) | MIT |
| markdown-it (with `linkify-it`, `mdurl`, `uc.micro`, `punycode.js`) | MIT |
| `entities` (used by markdown-it) | BSD-2-Clause |
| DOMPurify | Apache-2.0 or MPL-2.0 |
| js-yaml | MIT |
| Lucide icons (`lucide`) | ISC |

`mermaid.min.js` is Mermaid's own prebuilt bundle (`mermaid`, exact version in `tools/vendor/package.json`), copied as it is. Its license notices, and those of the packages it bundles, are at the end of the file.

| Package | License |
|---|---|
| Mermaid (`mermaid`) | MIT |

`fonts/` holds Pixelify Sans (weight 500, its Latin and Latin Extended parts as served by Google Fonts), used only for the app's name and a few titles. Its license text is `fonts/OFL.txt`.

| Font | License |
|---|---|
| Pixelify Sans (The Pixelify Sans Project Authors) | SIL Open Font License 1.1 |

Each package's full license text is in its folder under `tools/vendor/node_modules/` after `npm install`.

`pdf-export.js` is the separately bundled, locally loaded PDF renderer, built by `tools/vendor` from the exact versions in its lockfile. It is executed only for PDF export and makes no service calls.

| Package | License |
| --- | --- |
| html2pdf.js | MIT |
| jsPDF (with fflate, fast-png and iobuffer) | MIT |
| ICC profile code bundled by jsPDF (Adobe Systems Incorporated) | BSD-3-Clause |
| html2canvas (with css-line-break, text-segmentation, utrie and base64-arraybuffer) | MIT |
| core-js | MIT |
| DOMPurify | Apache-2.0 or MPL-2.0 |

The bundle retains the packages' license notices; full license texts are also present in their installed package folders.
