(function (root) {
  'use strict';

  const core = root.TextPhotoCore;
  const rendererApi = root.TextPhotoRenderer;
  const exporterApi = root.TextPhotoExporter;

  const els = {
    demoBtn: document.getElementById('demoBtn'),
    dropZone: document.getElementById('dropZone'),
    fileInput: document.getElementById('fileInput'),
    fileNameLabel: document.getElementById('fileNameLabel'),
    errorBanner: document.getElementById('errorBanner'),
    phrasePresetSelect: document.getElementById('phrasePresetSelect'),
    phraseInput: document.getElementById('phraseInput'),
    multilingualToggle: document.getElementById('multilingualToggle'),
    aspectSelect: document.getElementById('aspectSelect'),
    fitSelect: document.getElementById('fitSelect'),
    durationInput: document.getElementById('durationInput'),
    durationVal: document.getElementById('durationVal'),
    densityInput: document.getElementById('densityInput'),
    densityVal: document.getElementById('densityVal'),
    glowInput: document.getElementById('glowInput'),
    glowVal: document.getElementById('glowVal'),
    colorBlendInput: document.getElementById('colorBlendInput'),
    colorBlendVal: document.getElementById('colorBlendVal'),
    exportBtn: document.getElementById('exportBtn'),
    cancelExportBtn: document.getElementById('cancelExportBtn'),
    progressWrap: document.getElementById('progressWrap'),
    exportProgress: document.getElementById('exportProgress'),
    exportStatus: document.getElementById('exportStatus'),
    downloadLink: document.getElementById('downloadLink'),
    phaseBadge: document.getElementById('phaseBadge'),
    resolutionBadge: document.getElementById('resolutionBadge'),
    previewCanvas: document.getElementById('previewCanvas'),
    playPauseBtn: document.getElementById('playPauseBtn'),
    replayBtn: document.getElementById('replayBtn'),
    timelineInput: document.getElementById('timelineInput'),
    timeReadout: document.getElementById('timeReadout')
  };

  const ctx = els.previewCanvas.getContext('2d');
  const mosaicRenderer = new rendererApi.WordMosaicRenderer();

  let currentImage = null;
  let currentTime = 0;
  let isPlaying = true;
  let lastFrameMs = 0;
  let rafId = null;
  let exportAbortController = null;
  let lastObjectUrl = null;
  let imageLoadToken = 0;
  let activeFileReader = null;
  let pageSuspended = false;

  function isExporting() {
    return Boolean(exportAbortController);
  }

  function abortPendingFileRead() {
    imageLoadToken += 1;
    if (activeFileReader) {
      try {
        activeFileReader.abort();
      } catch (_) {
        // ignore abort errors
      }
      activeFileReader = null;
    }
  }

  function showError(msg) {
    els.errorBanner.textContent = msg;
    els.errorBanner.hidden = false;
  }

  function clearError() {
    els.errorBanner.textContent = '';
    els.errorBanner.hidden = true;
  }

  function getConfig() {
    return {
      phrase: els.phraseInput.value,
      includeMultilingual: els.multilingualToggle.checked,
      aspectRatio: els.aspectSelect.value,
      fitMode: els.fitSelect.value,
      duration: Number(els.durationInput.value),
      density: Number(els.densityInput.value),
      glow: Number(els.glowInput.value),
      colorBlend: Number(els.colorBlendInput.value)
    };
  }

  function syncOutputs() {
    els.durationVal.textContent = `${els.durationInput.value}s`;
    els.densityVal.textContent = `${els.densityInput.value}%`;
    els.glowVal.textContent = `${els.glowInput.value}%`;
    els.colorBlendVal.textContent = `${els.colorBlendInput.value}%`;
    els.timelineInput.max = els.durationInput.value;
  }

  function rebuildMosaic() {
    if (!currentImage || isExporting()) return;
    const cfg = getConfig();
    const check = core.validateConfig(cfg);
    if (!check.ok) {
      showError(check.error);
      return;
    }

    const ratioSpec = core.ASPECT_RATIOS[cfg.aspectRatio];
    els.previewCanvas.width = ratioSpec.width;
    els.previewCanvas.height = ratioSpec.height;

    mosaicRenderer.prepare(currentImage, cfg);
    els.resolutionBadge.textContent = `${ratioSpec.width} × ${ratioSpec.height} · ${mosaicRenderer.particles.length} words`;
    drawCurrentFrame();
  }

  function drawCurrentFrame() {
    if (isExporting()) return;
    const duration = Number(els.durationInput.value);
    currentTime = core.clamp(currentTime, 0, duration);
    const state = mosaicRenderer.renderFrame(ctx, currentTime, duration);

    const phaseLabel = state.phaseName.charAt(0).toUpperCase() + state.phaseName.slice(1);
    els.phaseBadge.textContent = `Phase: ${phaseLabel}`;
    els.timelineInput.value = currentTime.toFixed(2);
    els.timeReadout.textContent = `${currentTime.toFixed(1)}s / ${duration.toFixed(1)}s`;
  }

  function stopPlaybackLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function startPlaybackLoop() {
    if (rafId !== null || !isPlaying || isExporting() || pageSuspended) return;
    lastFrameMs = performance.now();

    const step = (now) => {
      rafId = null;
      if (!isPlaying || isExporting()) return;

      const dt = Math.min(0.1, (now - lastFrameMs) / 1000);
      lastFrameMs = now;
      const duration = Number(els.durationInput.value);
      currentTime += dt;
      if (currentTime >= duration) {
        currentTime = duration;
        isPlaying = false;
        els.playPauseBtn.textContent = 'Play';
      }
      drawCurrentFrame();

      if (isPlaying && !isExporting()) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
  }

  function resetPreviewForImage() {
    const reducedMotion = typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    isPlaying = !reducedMotion;
    currentTime = reducedMotion ? Number(els.durationInput.value) : 0;
    els.playPauseBtn.textContent = isPlaying ? 'Pause' : 'Play';
    if (!isPlaying) stopPlaybackLoop();
  }

  function loadDemoPortrait() {
    if (isExporting()) return;
    abortPendingFileRead();
    clearError();
    currentImage = rendererApi.createSyntheticDemoCanvas(720, 900);
    els.fileNameLabel.textContent = 'Using: Synthetic Demo Portrait';
    resetPreviewForImage();
    rebuildMosaic();
    startPlaybackLoop();
  }

  function handleUploadedFile(file) {
    if (isExporting()) return;
    // Every explicit selection supersedes an older read or decode, even if
    // the newer file is rejected. Otherwise a stale callback can replace
    // the visible image after the user's latest choice failed validation.
    abortPendingFileRead();
    clearError();
    const validation = core.validateImageFile(file);
    if (!validation.ok) {
      showError(validation.error);
      return;
    }

    const token = imageLoadToken;
    const reader = new FileReader();
    activeFileReader = reader;

    reader.onload = () => {
      if (activeFileReader === reader) activeFileReader = null;
      if (token !== imageLoadToken || isExporting()) return;

      const img = new Image();
      img.onload = () => {
        if (token !== imageLoadToken || isExporting()) return;
        if (img.naturalWidth === 0 || img.naturalHeight === 0) {
          showError('Could not decode image dimensions.');
          return;
        }
        currentImage = img;
        els.fileNameLabel.textContent = `Loaded: ${file.name} (${img.naturalWidth}×${img.naturalHeight})`;
        resetPreviewForImage();
        rebuildMosaic();
        startPlaybackLoop();
      };
      img.onerror = () => {
        if (token !== imageLoadToken || isExporting()) return;
        showError('Failed to decode the selected image. Try another PNG, JPEG, or WebP file.');
      };
      img.src = reader.result;
    };
    reader.onerror = () => {
      if (activeFileReader === reader) activeFileReader = null;
      if (token !== imageLoadToken || isExporting()) return;
      showError('Failed to read the selected file from disk.');
    };
    reader.onabort = () => {
      if (activeFileReader === reader) activeFileReader = null;
    };
    reader.readAsDataURL(file);
  }

  function populatePhrasePresets() {
    core.PHRASE_PRESETS.forEach((preset) => {
      const opt = document.createElement('option');
      opt.value = preset.text;
      opt.textContent = `${preset.label}: ${preset.text}`;
      els.phrasePresetSelect.appendChild(opt);
    });
    els.phrasePresetSelect.value = core.PHRASE_PRESETS[0].text;
  }

  function setExportBusy(busy) {
    els.exportBtn.disabled = busy;
    els.cancelExportBtn.hidden = !busy;
    if (busy) {
      els.progressWrap.hidden = false;
      els.dropZone.classList.remove('drag-over');
    }
    els.dropZone.classList.toggle('is-disabled', busy);
    els.dropZone.setAttribute('aria-disabled', String(busy));
    els.fileInput.disabled = busy;
    els.demoBtn.disabled = busy;
    els.phrasePresetSelect.disabled = busy;
    els.phraseInput.disabled = busy;
    els.multilingualToggle.disabled = busy;
    els.aspectSelect.disabled = busy;
    els.fitSelect.disabled = busy;
    els.durationInput.disabled = busy;
    els.densityInput.disabled = busy;
    els.glowInput.disabled = busy;
    els.colorBlendInput.disabled = busy;
    els.playPauseBtn.disabled = busy;
    els.replayBtn.disabled = busy;
    els.timelineInput.disabled = busy;
  }

  async function startExport() {
    if (!currentImage || isExporting()) return;
    clearError();

    const cfg = getConfig();
    const check = core.validateConfig(cfg);
    if (!check.ok) {
      showError(check.error);
      return;
    }

    const frozenConfig = Object.freeze({ ...cfg });
    const snapshotImage = currentImage;
    const ratioSpec = core.ASPECT_RATIOS[frozenConfig.aspectRatio];
    let exportRenderer;
    try {
      exportRenderer = new rendererApi.WordMosaicRenderer();
      exportRenderer.prepare(snapshotImage, frozenConfig);
    } catch (err) {
      showError(err ? err.message : 'Unable to prepare video export.');
      return;
    }

    // Only clear the previous download and pending upload once preparation succeeds.
    abortPendingFileRead();
    if (lastObjectUrl) {
      URL.revokeObjectURL(lastObjectUrl);
      lastObjectUrl = null;
    }
    els.downloadLink.hidden = true;
    els.previewCanvas.width = ratioSpec.width;
    els.previewCanvas.height = ratioSpec.height;

    exportAbortController = new AbortController();
    stopPlaybackLoop();
    setExportBusy(true);
    els.exportProgress.value = 0;
    els.exportStatus.textContent = 'Encoding WebM frames locally (0%)…';

    try {
      const { blob } = await exporterApi.exportWebMVideo({
        canvas: els.previewCanvas,
        renderer: exportRenderer,
        duration: frozenConfig.duration,
        fps: 30,
        signal: exportAbortController.signal,
        onProgress: (p) => {
          const pct = Math.round(p * 100);
          els.exportProgress.value = pct;
          els.exportStatus.textContent = `Encoding WebM frames locally (${pct}%)…`;
        }
      });

      lastObjectUrl = URL.createObjectURL(blob);
      els.downloadLink.href = lastObjectUrl;
      els.downloadLink.download = `text-photo-motion-${Date.now()}.webm`;
      els.downloadLink.hidden = false;
      els.exportStatus.textContent = `Done! ${(blob.size / (1024 * 1024)).toFixed(2)} MB WebM ready.`;

      // Trigger automatic download cleanly
      els.downloadLink.click();
    } catch (err) {
      if (err && err.name === 'AbortError') {
        els.exportStatus.textContent = 'Export cancelled.';
      } else {
        els.exportStatus.textContent = 'Export failed.';
        showError(err ? err.message : 'Video export failed.');
      }
    } finally {
      exportAbortController = null;
      setExportBusy(false);
      drawCurrentFrame();
      startPlaybackLoop();
    }
  }

  function wireEvents() {
    els.demoBtn.addEventListener('click', loadDemoPortrait);

    els.dropZone.addEventListener('click', () => {
      if (isExporting()) return;
      els.fileInput.click();
    });
    els.dropZone.addEventListener('keydown', (e) => {
      if (isExporting()) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        els.fileInput.click();
      }
    });

    els.fileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (isExporting()) return;
      if (file) handleUploadedFile(file);
    });

    els.dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (isExporting()) return;
      els.dropZone.classList.add('drag-over');
    });
    els.dropZone.addEventListener('dragleave', () => {
      els.dropZone.classList.remove('drag-over');
    });
    els.dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      els.dropZone.classList.remove('drag-over');
      if (isExporting()) return;
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleUploadedFile(file);
    });

    els.phrasePresetSelect.addEventListener('change', () => {
      if (isExporting()) return;
      if (els.phrasePresetSelect.value !== 'custom') {
        els.phraseInput.value = els.phrasePresetSelect.value;
        rebuildMosaic();
      }
    });

    els.phraseInput.addEventListener('input', () => {
      if (isExporting()) return;
      els.phrasePresetSelect.value = 'custom';
      rebuildMosaic();
    });

    [els.multilingualToggle, els.aspectSelect, els.fitSelect].forEach((el) => {
      el.addEventListener('change', () => {
        if (isExporting()) return;
        rebuildMosaic();
      });
    });

    els.durationInput.addEventListener('input', () => {
      if (isExporting()) return;
      syncOutputs();
      drawCurrentFrame();
    });

    [els.densityInput, els.glowInput, els.colorBlendInput].forEach((el) => {
      el.addEventListener('input', () => {
        if (isExporting()) return;
        syncOutputs();
        rebuildMosaic();
      });
    });

    els.playPauseBtn.addEventListener('click', () => {
      if (isExporting()) return;
      const duration = Number(els.durationInput.value);
      if (!isPlaying && currentTime >= duration) {
        currentTime = 0;
      }
      isPlaying = !isPlaying;
      els.playPauseBtn.textContent = isPlaying ? 'Pause' : 'Play';
      if (isPlaying) {
        startPlaybackLoop();
      } else {
        stopPlaybackLoop();
      }
    });

    els.replayBtn.addEventListener('click', () => {
      if (isExporting()) return;
      currentTime = 0;
      isPlaying = true;
      els.playPauseBtn.textContent = 'Pause';
      drawCurrentFrame();
      startPlaybackLoop();
    });

    els.timelineInput.addEventListener('input', () => {
      if (isExporting()) return;
      isPlaying = false;
      stopPlaybackLoop();
      els.playPauseBtn.textContent = 'Play';
      currentTime = Number(els.timelineInput.value);
      drawCurrentFrame();
    });

    els.exportBtn.addEventListener('click', startExport);
    els.cancelExportBtn.addEventListener('click', () => {
      if (exportAbortController) {
        exportAbortController.abort();
      }
    });

    window.addEventListener('pagehide', (event) => {
      pageSuspended = true;
      stopPlaybackLoop();
      if (exportAbortController) exportAbortController.abort();
      if (!event.persisted && lastObjectUrl) {
        URL.revokeObjectURL(lastObjectUrl);
        lastObjectUrl = null;
      }
    });
    window.addEventListener('pageshow', () => {
      pageSuspended = false;
      startPlaybackLoop();
    });
  }

  // Initialize
  populatePhrasePresets();
  syncOutputs();
  wireEvents();
  loadDemoPortrait();
})(typeof globalThis !== 'undefined' ? globalThis : this);
