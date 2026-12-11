/**
 * STL & 3MF Quick Inspector — Popup & Full-Tab Controller
 * License: MIT
 */

(function () {
  'use strict';

  const core = window.MeshInspectorCore;
  const params = new URLSearchParams(window.location.search);
  const isTabMode = params.get('mode') === 'tab';

  if (isTabMode) {
    document.body.classList.add('tab-mode');
  }

  const els = {
    expandTabBtn: document.getElementById('expandTabBtn'),
    unitToggleBtn: document.getElementById('unitToggleBtn'),
    dropZone: document.getElementById('dropZone'),
    canvas: document.getElementById('viewerCanvas'),
    emptyOverlay: document.getElementById('emptyOverlay'),
    viewerToolbar: document.getElementById('viewerToolbar'),
    fileNamePill: document.getElementById('fileNamePill'),
    dragHint: document.getElementById('dragHint'),
    fileInput: document.getElementById('fileInput'),
    chooseFileBtn: document.getElementById('chooseFileBtn'),
    loadDemoBtn: document.getElementById('loadDemoBtn'),
    wireframeBtn: document.getElementById('wireframeBtn'),
    resetViewBtn: document.getElementById('resetViewBtn'),
    openAnotherBtn: document.getElementById('openAnotherBtn'),
    errorBanner: document.getElementById('errorBanner'),
    dimUnitLabel: document.getElementById('dimUnitLabel'),
    statDims: document.getElementById('statDims'),
    statFormat: document.getElementById('statFormat'),
    statTris: document.getElementById('statTris'),
    statFileSize: document.getElementById('statFileSize'),
    statVolume: document.getElementById('statVolume'),
    statPla: document.getElementById('statPla'),
    statHealth: document.getElementById('statHealth'),
    statHealthMeta: document.getElementById('statHealthMeta'),
    printerSelect: document.getElementById('printerSelect'),
    fitResult: document.getElementById('fitResult'),
    toolsHeading: document.getElementById('toolsHeading'),
    toolsLinks: document.getElementById('toolsLinks')
  };

  if (isTabMode && els.expandTabBtn) {
    els.expandTabBtn.classList.add('hidden');
  }

  // Populate printer presets
  for (const preset of core.PRINTER_PRESETS) {
    const opt = document.createElement('option');
    opt.value = preset.id;
    opt.textContent = `${preset.name} (${preset.x}×${preset.y}×${preset.z})`;
    if (preset.id === 'ender3') opt.selected = true;
    els.printerSelect.appendChild(opt);
  }

  const viewer = new window.MeshCanvasViewer(els.canvas);
  window.addEventListener('resize', () => viewer.resize());

  let currentAnalysis = null;
  let useInches = false;
  let wireframeOn = false;

  function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function showError(message) {
    els.errorBanner.textContent = message;
    els.errorBanner.classList.remove('hidden');
  }

  function clearError() {
    els.errorBanner.textContent = '';
    els.errorBanner.classList.add('hidden');
  }

  function getSelectedPreset() {
    const id = els.printerSelect.value;
    return core.PRINTER_PRESETS.find((p) => p.id === id) || core.PRINTER_PRESETS[1];
  }

  function renderMetrics() {
    if (!currentAnalysis) return;
    const a = currentAnalysis;

    // Dimensions
    const factor = useInches ? 1 / 25.4 : 1;
    const unitStr = useInches ? 'in' : 'mm';
    const dX = (a.dimensionsMm.x * factor).toFixed(useInches ? 2 : 1);
    const dY = (a.dimensionsMm.y * factor).toFixed(useInches ? 2 : 1);
    const dZ = (a.dimensionsMm.z * factor).toFixed(useInches ? 2 : 1);

    els.dimUnitLabel.textContent = unitStr;
    els.unitToggleBtn.textContent = unitStr;
    els.statDims.textContent = `${dX} × ${dY} × ${dZ}`;
    els.statFormat.textContent = a.format;

    // Triangles & Parts
    const partLabel = a.objectCount > 1 ? `${a.objectCount} parts` : '1 object';
    els.statTris.textContent = `${a.triangleCount.toLocaleString()} tris`;
    els.statFileSize.textContent = `${partLabel} · ${formatSize(a.fileSizeBytes)}`;

    // Volume & PLA estimate
    if (a.volumeCm3 > 0.001) {
      els.statVolume.textContent = `${a.volumeCm3.toFixed(1)} cm³`;
      els.statPla.textContent = `~${Math.max(1, Math.round(a.estPlaGramsTypical))} g PLA (solid ${Math.round(a.estPlaGramsSolid)} g)`;
    } else {
      els.statVolume.textContent = 'Open surface';
      els.statPla.textContent = 'Non-closed mesh';
    }

    // Mesh Health
    els.statHealth.classList.remove('ok', 'warn');
    if (a.health.status === 'clean') {
      els.statHealth.textContent = 'Watertight ✓';
      els.statHealth.classList.add('ok');
      els.statHealthMeta.textContent = a.health.degenerateCount > 0
        ? `0 open edges · ${a.health.degenerateCount} flat faces`
        : '0 open or non-manifold edges';
    } else if (a.health.status === 'warning') {
      els.statHealth.textContent = 'Needs Repair';
      els.statHealth.classList.add('warn');
      els.statHealthMeta.textContent = `${a.health.openEdges} open · ${a.health.nonManifoldEdges} non-manifold`;
    } else {
      els.statHealth.textContent = 'High-Poly Mesh';
      els.statHealthMeta.textContent = 'Edge audit skipped (>200k tris)';
    }

    // Printer Fit
    const preset = getSelectedPreset();
    const fit = core.checkPrinterFit(a.dimensionsMm, preset);
    els.fitResult.classList.remove('neutral', 'ok', 'warn');

    if (fit.fits) {
      els.fitResult.classList.add('ok');
      els.fitResult.textContent = fit.needsRotation
        ? `Fits ${preset.name} (rotate 90° on XY bed).`
        : `Fits comfortably on ${preset.name} build plate.`;
    } else {
      els.fitResult.classList.add('warn');
      const overVal = useInches
        ? `${(fit.overflowMm / 25.4).toFixed(2)} in`
        : `${fit.overflowMm.toFixed(1)} mm`;
      els.fitResult.textContent = `Exceeds ${preset.name} by ${overVal} — split model before slicing.`;
    }

    // Contextual MeshTooly recommendations
    const recommended = new Set();
    if (!fit.fits) recommended.add('stl-splitter');
    if (a.health.status === 'warning') recommended.add('stl-repair');
    if (a.is3MF) {
      recommended.add('3mf-to-stl');
      recommended.add('3mf-viewer');
    } else if (recommended.size === 0) {
      recommended.add('stl-to-3mf');
    }

    const pills = els.toolsLinks.querySelectorAll('.tool-pill');
    pills.forEach((pill) => {
      const key = pill.getAttribute('data-tool');
      pill.classList.toggle('recommended', recommended.has(key));
    });

    if (!fit.fits && a.health.status === 'warning') {
      els.toolsHeading.textContent = 'Recommended: Split & Repair on MeshTooly';
    } else if (!fit.fits) {
      els.toolsHeading.textContent = 'Oversized Model — Recommended: STL Splitter';
    } else if (a.health.status === 'warning') {
      els.toolsHeading.textContent = 'Mesh Issues Found — Recommended: STL Repair';
    } else if (a.is3MF) {
      els.toolsHeading.textContent = '3MF Loaded — Convert or Inspect Multi-Plates';
    } else {
      els.toolsHeading.textContent = 'Ready to Slice — More Tools on MeshTooly';
    }
  }

  function displayAnalysis(analysis) {
    clearError();
    currentAnalysis = analysis;
    els.fileNamePill.textContent = analysis.fileName;
    els.fileNamePill.title = analysis.fileName;
    els.emptyOverlay.classList.add('hidden');
    els.viewerToolbar.classList.remove('hidden');
    els.dragHint.classList.remove('hidden');
    viewer.loadMesh(analysis);
    renderMetrics();
  }

  async function handleFile(file) {
    if (!file) return;
    clearError();
    try {
      const analysis = await core.parseAndAnalyzeFile(file);
      displayAnalysis(analysis);
    } catch (err) {
      showError(err && err.message ? err.message : 'Unable to parse this 3D file.');
    }
  }

  // Event bindings
  els.chooseFileBtn.addEventListener('click', () => els.fileInput.click());
  els.openAnotherBtn.addEventListener('click', () => els.fileInput.click());

  els.fileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    handleFile(file);
    els.fileInput.value = '';
  });

  els.loadDemoBtn.addEventListener('click', () => {
    displayAnalysis(core.createSampleBracketMesh());
  });

  els.unitToggleBtn.addEventListener('click', () => {
    useInches = !useInches;
    if (currentAnalysis) {
      renderMetrics();
    } else {
      els.unitToggleBtn.textContent = useInches ? 'in' : 'mm';
      els.dimUnitLabel.textContent = useInches ? 'in' : 'mm';
    }
  });

  els.printerSelect.addEventListener('change', () => {
    if (currentAnalysis) renderMetrics();
  });

  els.wireframeBtn.addEventListener('click', () => {
    wireframeOn = !wireframeOn;
    els.wireframeBtn.classList.toggle('active', wireframeOn);
    viewer.setWireframe(wireframeOn);
  });

  els.resetViewBtn.addEventListener('click', () => {
    viewer.resetView();
  });

  // Drag & drop across entire window
  let dragDepth = 0;
  ['dragenter', 'dragover'].forEach((evt) => {
    window.addEventListener(evt, (e) => {
      e.preventDefault();
      if (evt === 'dragenter') dragDepth++;
      els.dropZone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    window.addEventListener(evt, (e) => {
      e.preventDefault();
      if (evt === 'dragleave') dragDepth = Math.max(0, dragDepth - 1);
      else dragDepth = 0;
      if (dragDepth === 0) els.dropZone.classList.remove('drag-over');
    });
  });

  window.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFile(file);
  });
})();
