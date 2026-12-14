# Third-party notices

The items below are not covered by the OdoJournal Source-Available License in
[`LICENSE`](LICENSE). They remain under the licenses stated here and in the
license files beside them.

## Land Cruiser 200 Series 3D model

The vehicle exterior in the 3D service map is based on **"Toyota Landcruiser
200 Series Stock .FBX"** by **claveranass**
(https://sketchfab.com/claveranass), licensed under **CC-BY-4.0**
(http://creativecommons.org/licenses/by/4.0/).

Source: https://sketchfab.com/3d-models/toyota-landcruiser-200-series-stock-fbx-3020fa24fc0b4f0bbf2b8d79e2a0af8c

Changes: decimated and quantised with `gltf-transform optimize` (Meshopt
compression), scaled and rotated for the app, and rendered with translucent
skeleton materials. The original license text is kept at
`frontend/public/models/lc200-claveranass/license.txt`, with additional credits
beside the optimised asset.

## 2000 Honda Civic 3D model

The Civic service map uses **"2000 Honda Civic"** by **5spokehubcap**
(https://sketchfab.com/5spokehubcap), licensed under **CC-BY-4.0**
(http://creativecommons.org/licenses/by/4.0/).

Source: https://sketchfab.com/3d-models/2000-honda-civic-ee33696a9a8343ac8da48075c023a840

Changes: decimated and quantised with `gltf-transform optimize` (Meshopt
compression, WebP textures), scaled and rotated for the app, and rendered with
translucent skeleton shell materials. The original license text is kept at
`frontend/public/models/civic-2000-5spokehubcap/license.txt`.

The separate CC-BY-NC 2004 Civic model is not included in this project.

## Bundled attachment libraries

Local attachments load these libraries lazily in the browser. They remain
under their own licenses and are not covered by the OdoJournal Source-Available
License.

- **`pdfjs-dist` 4.10.38** (PDF.js) — Apache-2.0. Renders PDF attachments to
  canvas. License text: `frontend/public/licenses/pdfjs-Apache-2.0.txt`.
- **`fflate` 0.8.4** — MIT. Builds and reads the ZIP backup archive. License
  text: `frontend/public/licenses/fflate-MIT.txt`.
- **`heic-to` 1.6.7** — LGPL-3.0. Converts HEIC/HEIF photos to JPEG/WebP
  locally. It is distributed as a separate lazy-loaded chunk so it can be
  replaced independently; the source is at
  https://github.com/hoppergee/heic-to and the license text is at
  `frontend/public/licenses/heic-to-LGPL-3.0.txt`.

The LGPL component should be reviewed alongside the project's source-available
licensing before distribution.

## Bundled PDF report libraries

Vehicle history PDFs are generated lazily in the browser. These libraries and
the embedded font remain under their own licenses and are not covered by the
OdoJournal Source-Available License.

- **`jspdf` 4.2.1** — MIT. Builds the client-side PDF documents. License text:
  `frontend/public/licenses/jspdf-MIT.txt`.
- **`jspdf-autotable` 5.0.9** — MIT. Lays out the fuel and service tables.
  License text: `frontend/public/licenses/jspdf-autotable-MIT.txt`.
- **`bidi-shaper` 0.1.2** — MIT. Shapes and orders Arabic/Latin mixed text for
  the PDF renderer. License text: `frontend/public/licenses/bidi-shaper-MIT.txt`.
- **IBM Plex Sans Arabic** (Regular and Bold) — SIL Open Font License 1.1.
  Embedded into generated PDFs so Latin and Arabic text renders consistently.
  License text: `frontend/public/licenses/IBMPlexSansArabic-OFL.txt`.
