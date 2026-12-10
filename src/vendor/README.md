polygon-clipping 0.15.7 — MIT, Mike Fogel and contributors.

Pinned browser/CommonJS build from:
https://cdn.jsdelivr.net/npm/polygon-clipping@0.15.7/dist/polygon-clipping.umd.min.js

Upstream: https://github.com/mfogel/polygon-clipping
Licence: polygon-clipping.LICENSE.md

Used only for real building/boundary polygon intersection and tile-fragment union.
MapLibre's `within` expression does not support polygon building features. The
vendored helper is about 29 KB uncompressed; no package manager or build is required.

Browser dependencies hosted with the app so the service worker can install the
campus map without CDN requests. The versions match the prior CDN pins.

| Dependency | Version | Source | Licence file |
| --- | --- | --- | --- |
| MapLibre GL JS | 5.24.0 | npm `maplibre-gl`, browser JS and CSS from `dist` | `maplibre-gl.LICENSE.txt` |
| Papa Parse | 5.4.1 | npm `papaparse`, minified browser JS | `papaparse.LICENSE.txt` |
| Bootstrap Icons | 1.11.3 | npm `bootstrap-icons`, CSS and WOFF2 font | `bootstrap-icons.LICENSE.txt` |
| Marked | 18.3.0 | npm `marked`, `lib/marked.umd.js` | `marked.LICENSE.txt` |
| DOMPurify | 3.5.1 | npm `dompurify`, `dist/purify.min.js` | `DOMPurify.LICENSE.txt` |

Bootstrap Icons CSS loads the supplied WOFF2 file. The app does not distribute
the duplicate WOFF fallback. Provider tiles remain network resources.
Marked and DOMPurify render and sanitise Markdown from local browser bundles.
