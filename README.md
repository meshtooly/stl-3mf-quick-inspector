# STL & 3MF Quick Inspector

[![License: MIT](https://img.shields.io/badge/License-MIT-9a681b.svg)](LICENSE)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-1c1a16.svg)](#installation)
[![Zero Permissions](https://img.shields.io/badge/Permissions-Zero-2f7d4a.svg)](#privacy)

A lightweight, **100% client-side** browser extension for Chrome and Firefox that lets 3D printing makers inspect local **STL** (binary & ASCII) and **3MF** files directly in the browser—zero uploads, zero permissions, zero external dependencies.

Built by **[MeshTooly](https://meshtooly.com/)**.

---

## Features

- **Native Binary/ASCII STL & 3MF Parsing:** Zero third-party libraries; parses ZIP-compressed `.3mf` archives locally using the browser's built-in `DecompressionStream('deflate-raw')` and `DOMParser`.
- **Interactive 3D Canvas Preview:** Drag to orbit, scroll to zoom, toggle Solid / Wireframe mode, and expand to a full browser tab.
- **Instant Printability Metrics:**
  - Bounding-box dimensions (`X × Y × Z`) with instant `mm` / `inch` toggle
  - Triangle count, part count, and file size
  - Exact tetrahedral mesh volume (`cm³`) and estimated PLA filament weight (`g`)
  - Local edge-manifold health audit (open boundary edges, non-manifold edges, degenerate faces)
- **3D Printer Build Plate Checker:** Built-in presets for Bambu Lab A1 mini (`180³`), Ender-3 (`220×220×250`), Prusa MK4S (`250×210×220`), Bambu P1S/X1C (`256³`), and Large Format (`300³`) with automatic 90° XY rotation check.
- **Quick Pre-Slicer Links:** Jump straight to [MeshTooly 3MF to STL](https://meshtooly.com/3mf-to-stl), [STL to 3MF](https://meshtooly.com/stl-to-3mf), [Online 3MF Viewer](https://meshtooly.com/3mf-viewer), [STL Splitter](https://meshtooly.com/stl-splitter), or [STL Repair](https://meshtooly.com/stl-repair) when a file needs conversion, splitting, or repair.

---

## Privacy

- **Zero browser permissions requested** (`"permissions": []`)
- **100% offline processing** — your 3D models never leave your computer
- **No analytics, no telemetry, no remote scripts**

See [PRIVACY.md](PRIVACY.md) and the [MeshTooly Privacy Policy](https://meshtooly.com/privacy).

---

## Installation (Load Unpacked)

### Chrome / Edge / Brave
1. Clone or download this repository.
2. Open `chrome://extensions/` and enable **Developer mode**.
3. Click **Load unpacked** and select this folder.

### Firefox
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `manifest.json` from the Firefox build.

---

## Companion Online Tools

- **[MeshTooly.com](https://meshtooly.com/)** — Free browser-based pre-slicer utilities
- **[Awesome 3D Printing Tools](https://github.com/meshtooly/awesome-3d-printing-tools)** — Curated list of open-source 3D printing software

## License

MIT License — see [LICENSE](LICENSE).
