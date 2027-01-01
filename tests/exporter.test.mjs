import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const exporter = require('../src/exporter.js');

function createExportEnv({
  throwOnStart = false,
  emitErrorAfterStart = false,
  emitEmptyChunk = false
} = {}) {
  const tracks = [
    { stopped: 0, stop() { this.stopped += 1; } },
    { stopped: 0, stop() { this.stopped += 1; } }
  ];
  const stream = { getTracks: () => tracks };
  const rafQueue = new Map();
  let nextRafId = 1;
  let nowMs = 0;

  let recorderInstance = null;
  class FakeMediaRecorder {
    static isTypeSupported(mime) {
      return mime === 'video/webm;codecs=vp9';
    }
    constructor(s, opts) {
      this.stream = s;
      this.opts = opts;
      this.state = 'inactive';
      this.ondataavailable = null;
      this.onerror = null;
      this.onstop = null;
      this.startCalls = 0;
      this.stopCalls = 0;
      recorderInstance = this;
    }
    start() {
      this.startCalls += 1;
      if (throwOnStart) {
        throw new Error('recorder start failed');
      }
      this.state = 'recording';
      if (emitErrorAfterStart && this.onerror) {
        queueMicrotask(() => {
          if (this.onerror) this.onerror({ error: new Error('encoding crash') });
        });
      }
    }
    stop() {
      this.stopCalls += 1;
      this.state = 'inactive';
      if (this.ondataavailable) {
        this.ondataavailable({
          data: emitEmptyChunk ? new Blob([], { type: 'video/webm' }) : new Blob(['webm-bytes'], { type: 'video/webm' })
        });
      }
      if (this.onstop) {
        this.onstop();
      }
    }
  }

  const canvas = {
    width: 720,
    height: 1280,
    getContext: (type) => (type === '2d' ? { id: 'ctx2d' } : null),
    captureStream: () => stream
  };

  const origMediaRecorder = globalThis.MediaRecorder;
  const origRaf = globalThis.requestAnimationFrame;
  const origCancelRaf = globalThis.cancelAnimationFrame;
  const origPerf = globalThis.performance;

  globalThis.MediaRecorder = FakeMediaRecorder;
  globalThis.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    rafQueue.delete(id);
  };
  globalThis.performance = { now: () => nowMs };

  const flushNextRaf = (advanceMs) => {
    nowMs += advanceMs;
    const entry = rafQueue.entries().next().value;
    if (!entry) return false;
    const [id, cb] = entry;
    rafQueue.delete(id);
    cb(nowMs);
    return true;
  };

  const restore = () => {
    globalThis.MediaRecorder = origMediaRecorder;
    globalThis.requestAnimationFrame = origRaf;
    globalThis.cancelAnimationFrame = origCancelRaf;
    globalThis.performance = origPerf;
  };

  return {
    canvas,
    tracks,
    rafQueue,
    getRecorder: () => recorderInstance,
    flushNextRaf,
    restore
  };
}

test('exportWebMVideo completes, returns nonzero blob, and releases streams/timers/handlers', async () => {
  const env = createExportEnv();
  try {
    const frames = [];
    const progress = [];
    const ac = new AbortController();

    const promise = exporter.exportWebMVideo({
      canvas: env.canvas,
      renderer: {
        renderFrame(_ctx, t, duration) {
          frames.push({ t, duration });
        }
      },
      duration: 4,
      fps: 30,
      signal: ac.signal,
      onProgress: (p) => progress.push(p)
    });

    assert.equal(frames.length, 1);
    assert.equal(frames[0].t, 0);

    env.flushNextRaf(2000);
    env.flushNextRaf(2000);

    const result = await promise;
    assert.equal(result.mimeType, 'video/webm;codecs=vp9');
    assert.ok(result.blob.size > 0);
    assert.equal(progress[progress.length - 1], 1);
    assert.equal(env.tracks[0].stopped, 1);
    assert.equal(env.tracks[1].stopped, 1);
    assert.equal(env.rafQueue.size, 0);

    const rec = env.getRecorder();
    assert.equal(rec.ondataavailable, null);
    assert.equal(rec.onerror, null);
    assert.equal(rec.onstop, null);
  } finally {
    env.restore();
  }
});

test('exportWebMVideo cleans up streams, recorder, and rAF on mid-export abort and pre-abort', async () => {
  const env = createExportEnv();
  try {
    // Pre-aborted signal
    const preAborted = new AbortController();
    preAborted.abort();
    await assert.rejects(
      exporter.exportWebMVideo({
        canvas: env.canvas,
        renderer: { renderFrame() {} },
        duration: 4,
        signal: preAborted.signal
      }),
      (err) => err.name === 'AbortError'
    );
    assert.equal(env.tracks[0].stopped, 1);

    // Mid-export abort
    env.tracks.forEach((t) => { t.stopped = 0; });
    const ac = new AbortController();
    const promise = exporter.exportWebMVideo({
      canvas: env.canvas,
      renderer: { renderFrame() {} },
      duration: 4,
      signal: ac.signal
    });
    env.flushNextRaf(1000);
    ac.abort();

    await assert.rejects(promise, (err) => err.name === 'AbortError');
    assert.equal(env.tracks[0].stopped, 1);
    assert.equal(env.tracks[1].stopped, 1);
    assert.equal(env.rafQueue.size, 0);
    assert.equal(env.getRecorder().state, 'inactive');
  } finally {
    env.restore();
  }
});

test('exportWebMVideo cleans up on recorder error, start throw, renderFrame throw, and empty blob', async () => {
  // 1. recorder.start throws
  {
    const env = createExportEnv({ throwOnStart: true });
    try {
      await assert.rejects(
        exporter.exportWebMVideo({
          canvas: env.canvas,
          renderer: { renderFrame() {} },
          duration: 4
        }),
        /recorder start failed/
      );
      assert.equal(env.tracks[0].stopped, 1);
      assert.equal(env.rafQueue.size, 0);
    } finally {
      env.restore();
    }
  }

  // 2. renderFrame throws mid-export
  {
    const env = createExportEnv();
    try {
      let calls = 0;
      const promise = exporter.exportWebMVideo({
        canvas: env.canvas,
        renderer: {
          renderFrame() {
            calls += 1;
            if (calls === 2) throw new Error('boom mid-frame');
          }
        },
        duration: 4
      });
      env.flushNextRaf(500);
      await assert.rejects(promise, /boom mid-frame/);
      assert.equal(env.tracks[0].stopped, 1);
      assert.equal(env.rafQueue.size, 0);
      assert.equal(env.getRecorder().state, 'inactive');
    } finally {
      env.restore();
    }
  }

  // 3. recorder.onerror fires
  {
    const env = createExportEnv({ emitErrorAfterStart: true });
    try {
      await assert.rejects(
        exporter.exportWebMVideo({
          canvas: env.canvas,
          renderer: { renderFrame() {} },
          duration: 4
        }),
        /encoding crash/
      );
      assert.equal(env.tracks[0].stopped, 1);
      assert.equal(env.rafQueue.size, 0);
    } finally {
      env.restore();
    }
  }

  // 4. empty blob
  {
    const env = createExportEnv({ emitEmptyChunk: true });
    try {
      const promise = exporter.exportWebMVideo({
        canvas: env.canvas,
        renderer: { renderFrame() {} },
        duration: 4
      });
      env.flushNextRaf(4000);
      await assert.rejects(promise, /Recorded video was empty/);
      assert.equal(env.tracks[0].stopped, 1);
    } finally {
      env.restore();
    }
  }
});

function createElementMock(id, initial = {}) {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  return {
    id,
    value: initial.value ?? '',
    checked: initial.checked ?? false,
    disabled: false,
    hidden: false,
    textContent: '',
    max: '',
    width: initial.width ?? 720,
    height: initial.height ?? 1280,
    children: [],
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, force) => (force ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c)
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) ?? null,
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(type, event = {}) {
      const fns = listeners.get(type) || [];
      return fns.map((fn) => fn({ preventDefault() {}, target: this, ...event }));
    },
    click() {
      this.clicked = (this.clicked || 0) + 1;
    },
    getContext() {
      return {
        save() {},
        restore() {},
        translate() {},
        scale() {},
        fillRect() {},
        drawImage() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        quadraticCurveTo() {},
        ellipse() {},
        closePath() {},
        fill() {},
        stroke() {},
        fillText() {},
        measureText: (txt) => ({ width: String(txt).length * 8 }),
        createRadialGradient: () => ({ addColorStop() {} }),
        createLinearGradient: () => ({ addColorStop() {} }),
        getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(180) })
      };
    }
  };
}

test('app lifecycle freezes export inputs, blocks mid-export mutations & stale async decodes, and restores UI', async () => {
  const elements = new Map([
    ['demoBtn', createElementMock('demoBtn')],
    ['dropZone', createElementMock('dropZone')],
    ['fileInput', createElementMock('fileInput')],
    ['fileNameLabel', createElementMock('fileNameLabel')],
    ['errorBanner', createElementMock('errorBanner')],
    ['phrasePresetSelect', createElementMock('phrasePresetSelect', { value: 'Every word holds a memory' })],
    ['phraseInput', createElementMock('phraseInput', { value: 'Every word holds a memory' })],
    ['multilingualToggle', createElementMock('multilingualToggle', { checked: true })],
    ['aspectSelect', createElementMock('aspectSelect', { value: '9:16' })],
    ['fitSelect', createElementMock('fitSelect', { value: 'portrait-top' })],
    ['durationInput', createElementMock('durationInput', { value: '6' })],
    ['durationVal', createElementMock('durationVal')],
    ['densityInput', createElementMock('densityInput', { value: '68' })],
    ['densityVal', createElementMock('densityVal')],
    ['glowInput', createElementMock('glowInput', { value: '72' })],
    ['glowVal', createElementMock('glowVal')],
    ['colorBlendInput', createElementMock('colorBlendInput', { value: '78' })],
    ['colorBlendVal', createElementMock('colorBlendVal')],
    ['exportBtn', createElementMock('exportBtn')],
    ['cancelExportBtn', createElementMock('cancelExportBtn')],
    ['progressWrap', createElementMock('progressWrap')],
    ['exportProgress', createElementMock('exportProgress', { value: 0 })],
    ['exportStatus', createElementMock('exportStatus')],
    ['downloadLink', createElementMock('downloadLink')],
    ['phaseBadge', createElementMock('phaseBadge')],
    ['resolutionBadge', createElementMock('resolutionBadge')],
    ['previewCanvas', createElementMock('previewCanvas', { width: 720, height: 1280 })],
    ['playPauseBtn', createElementMock('playPauseBtn')],
    ['replayBtn', createElementMock('replayBtn')],
    ['timelineInput', createElementMock('timelineInput', { value: '0' })],
    ['timeReadout', createElementMock('timeReadout')]
  ]);

  let pendingExportResolve = null;
  let exportCalls = [];
  let createdReaders = [];
  let createdImages = [];
  const windowListeners = new Map(), revokedUrls = [];

  class FakeFileReader {
    constructor() {
      this.aborted = false;
      createdReaders.push(this);
    }
    readAsDataURL() {
      this.result = 'data:image/png;base64,AAAA';
    }
    abort() {
      this.aborted = true;
      if (this.onabort) this.onabort();
    }
  }

  class FakeImage {
    constructor() {
      this.naturalWidth = 640;
      this.naturalHeight = 640;
      createdImages.push(this);
    }
  }

  const previewFrames = new Map();
  let nextPreviewId = 1;
  let previewNow = 0;
  function advancePreview(ms) {
    previewNow += ms;
    const entry = previewFrames.entries().next().value;
    assert.ok(entry, 'an animation frame should be pending');
    previewFrames.delete(entry[0]);
    entry[1](previewNow);
  }

  const sandbox = {
    console,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Uint8ClampedArray,
    Promise,
    Error,
    DOMException,
    AbortController,
    performance: { now: () => previewNow },
    requestAnimationFrame: (frame) => {
      const id = nextPreviewId++;
      previewFrames.set(id, frame);
      return id;
    },
    cancelAnimationFrame: (id) => previewFrames.delete(id),
    URL: {
      createObjectURL: () => 'blob:fake-url',
      revokeObjectURL: (url) => revokedUrls.push(url)
    },
    FileReader: FakeFileReader,
    Image: FakeImage,
    document: {
      getElementById: (id) => elements.get(id),
      createElement: (tag) => createElementMock(tag)
    },
    window: {
      addEventListener(type, fn) { windowListeners.set(type, fn); }
    }
  };
  sandbox.globalThis = sandbox;

  const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(rootDir, 'src/core.js'), 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(path.join(rootDir, 'src/renderer.js'), 'utf8'), sandbox);

  // Stub exporter after loading real module shape so we control async export timing
  sandbox.TextPhotoExporter = {
    pickSupportedMimeType: () => 'video/webm;codecs=vp9',
    exportWebMVideo: (opts) => {
      exportCalls.push(opts);
      return new Promise((resolve, reject) => {
        pendingExportResolve = { resolve, reject, signal: opts.signal };
        opts.signal.addEventListener('abort', () => {
          reject(new DOMException('Export cancelled by user.', 'AbortError'));
        }, { once: true });
      });
    }
  };

  vm.runInContext(fs.readFileSync(path.join(rootDir, 'src/app.js'), 'utf8'), sandbox);

  // Idle previews must not continuously schedule frames.
  assert.equal(previewFrames.size, 1);
  elements.get('playPauseBtn').dispatchEvent('click');
  assert.equal(previewFrames.size, 0, 'pause cancels queued preview work');
  elements.get('playPauseBtn').dispatchEvent('click');
  assert.equal(previewFrames.size, 1, 'play resumes exactly one frame');

  elements.get('timelineInput').value = '5.95';
  elements.get('timelineInput').dispatchEvent('input');
  assert.equal(previewFrames.size, 0, 'scrubbing pauses preview work');
  elements.get('playPauseBtn').dispatchEvent('click');
  assert.equal(previewFrames.size, 1);
  advancePreview(100);
  assert.equal(elements.get('playPauseBtn').textContent, 'Play');
  assert.equal(previewFrames.size, 0, 'finished playback stays idle');

  elements.get('replayBtn').dispatchEvent('click');
  elements.get('replayBtn').dispatchEvent('click');
  assert.equal(previewFrames.size, 1, 'replay never creates duplicate loops');

  // Start an async file upload right before export
  elements.get('fileInput').dispatchEvent('change', {
    target: {
      files: [{ name: 'stale-photo.png', type: 'image/png', size: 1024 }],
      value: 'C:\\fakepath\\stale-photo.png'
    }
  });
  assert.equal(createdReaders.length, 1);

  // Start export before FileReader finishes
  elements.get('exportBtn').dispatchEvent('click');
  assert.equal(exportCalls.length, 1);
  assert.equal(createdReaders[0].aborted, true);
  assert.equal(previewFrames.size, 0, 'export pauses the preview loop');

  // Verify all mutating controls are disabled during export
  for (const id of [
    'exportBtn', 'demoBtn', 'fileInput', 'phrasePresetSelect', 'phraseInput',
    'multilingualToggle', 'aspectSelect', 'fitSelect', 'durationInput',
    'densityInput', 'glowInput', 'colorBlendInput', 'playPauseBtn',
    'replayBtn', 'timelineInput'
  ]) {
    assert.equal(elements.get(id).disabled, true, `${id} should be disabled during export`);
  }
  assert.equal(elements.get('cancelExportBtn').hidden, false);
  assert.equal(elements.get('dropZone').getAttribute('aria-disabled'), 'true');
  assert.equal(elements.get('dropZone').classList.contains('is-disabled'), true);

  // Snapshot check: renderer captured initial phrase and dimensions
  const activeExportRenderer = exportCalls[0].renderer;
  assert.equal(activeExportRenderer.phrase, 'Every word holds a memory');
  assert.equal(activeExportRenderer.width, 720);
  assert.equal(activeExportRenderer.height, 1280);

  // Attempt mid-export mutations (phrase, multilingual, crop/aspect, glow, drop)
  elements.get('phraseInput').value = 'MUTATED PHRASE हर शब्द';
  elements.get('phraseInput').dispatchEvent('input');
  elements.get('aspectSelect').value = '16:9';
  elements.get('aspectSelect').dispatchEvent('change');
  elements.get('glowInput').value = '10';
  elements.get('glowInput').dispatchEvent('input');
  elements.get('dropZone').dispatchEvent('drop', {
    dataTransfer: { files: [{ name: 'intruder.png', type: 'image/png', size: 1024 }] }
  });

  // Active export renderer & canvas dimensions must remain untouched
  assert.equal(activeExportRenderer.phrase, 'Every word holds a memory');
  assert.equal(elements.get('previewCanvas').width, 720);
  assert.equal(elements.get('previewCanvas').height, 1280);
  assert.equal(createdReaders.length, 1);

  // Simulate stale FileReader/Image onload firing mid-export
  if (createdReaders[0].onload) createdReaders[0].onload();
  assert.equal(createdImages.length, 0);
  assert.equal(elements.get('fileNameLabel').textContent, 'Using: Synthetic Demo Portrait');

  // Cancel export and verify full UI restoration
  elements.get('cancelExportBtn').dispatchEvent('click');
  await new Promise((r) => setTimeout(r, 10));

  for (const id of [
    'exportBtn', 'demoBtn', 'fileInput', 'phrasePresetSelect', 'phraseInput',
    'multilingualToggle', 'aspectSelect', 'fitSelect', 'durationInput',
    'densityInput', 'glowInput', 'colorBlendInput', 'playPauseBtn',
    'replayBtn', 'timelineInput'
  ]) {
    assert.equal(elements.get(id).disabled, false, `${id} should be re-enabled after export`);
  }
  assert.equal(elements.get('cancelExportBtn').hidden, true);
  assert.equal(elements.get('dropZone').getAttribute('aria-disabled'), 'false');
  assert.equal(elements.get('dropZone').classList.contains('is-disabled'), false);
  assert.equal(elements.get('exportStatus').textContent, 'Export cancelled.');
  assert.equal(previewFrames.size, 1, 'cancelled export restores active playback');
  elements.get('playPauseBtn').dispatchEvent('click');
  assert.equal(previewFrames.size, 0);
  elements.get('exportBtn').dispatchEvent('click');
  assert.equal(exportCalls.length, 2);
  elements.get('cancelExportBtn').dispatchEvent('click');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(previewFrames.size, 0, 'cancelled export preserves paused playback');

  // A rejected newer selection must supersede any older pending caption/image.
  elements.get('fileInput').dispatchEvent('change', {
    target: { files: [{ name: 'older.png', type: 'image/png', size: 1024 }] }
  });
  const olderReader = createdReaders[createdReaders.length - 1];
  elements.get('fileInput').dispatchEvent('change', {
    target: { files: [{ name: 'newer.pdf', type: 'application/pdf', size: 1024 }] }
  });
  assert.equal(olderReader.aborted, true);
  assert.match(elements.get('errorBanner').textContent, /Unsupported file format/);
  olderReader.onload();
  assert.equal(createdImages.length, 0);
  assert.equal(elements.get('fileNameLabel').textContent, 'Using: Synthetic Demo Portrait');

  // A FileReader can already be done while the Image decode is still pending.
  elements.get('fileInput').dispatchEvent('change', {
    target: { files: [{ name: 'pending.png', type: 'image/png', size: 1024 }] }
  });
  createdReaders[createdReaders.length - 1].onload();
  assert.equal(createdImages.length, 1);
  const pendingImage = createdImages[0];
  elements.get('dropZone').dispatchEvent('drop', {
    dataTransfer: { files: [{ name: 'empty.png', type: 'image/png', size: 0 }] }
  });
  assert.match(elements.get('errorBanner').textContent, /empty/);
  pendingImage.onload();
  assert.equal(elements.get('fileNameLabel').textContent, 'Using: Synthetic Demo Portrait');
  assert.equal(previewFrames.size, 0);

  // A subsequent valid image still loads and restarts playback normally.
  elements.get('fileInput').dispatchEvent('change', {
    target: { files: [{ name: 'latest.png', type: 'image/png', size: 1024 }] }
  });
  createdReaders[createdReaders.length - 1].onload();
  createdImages[createdImages.length - 1].onload();
  assert.equal(elements.get('fileNameLabel').textContent, 'Loaded: latest.png (640×640)');
  assert.equal(elements.get('errorBanner').hidden, true);
  assert.equal(previewFrames.size, 1);

  // Save one successful export, then simulate a later renderer preparation failure.
  const [firstExport] = elements.get('exportBtn').dispatchEvent('click');
  pendingExportResolve.resolve({ blob: new Blob(['frames']) });
  await firstExport;
  assert.equal(elements.get('downloadLink').hidden, false);
  const lastHref = elements.get('downloadLink').href;
  const prepare = sandbox.TextPhotoRenderer.WordMosaicRenderer.prototype.prepare;
  sandbox.TextPhotoRenderer.WordMosaicRenderer.prototype.prepare = function () { throw new Error('sampling unavailable'); };
  const [failedExport] = elements.get('exportBtn').dispatchEvent('click');
  await assert.doesNotReject(failedExport);
  assert.match(elements.get('errorBanner').textContent, /sampling unavailable/);
  assert.equal(elements.get('downloadLink').hidden, false, 'existing download remains usable');
  assert.equal(elements.get('downloadLink').href, lastHref);
  assert.equal(elements.get('exportBtn').disabled, false);
  assert.equal(previewFrames.size, 1);
  sandbox.TextPhotoRenderer.WordMosaicRenderer.prototype.prepare = prepare;
  const revokedBeforeCache = revokedUrls.length;
  windowListeners.get('pagehide')({ persisted: true });
  assert.equal(revokedUrls.length, revokedBeforeCache, 'cached pages must retain their download URL');
  assert.equal(previewFrames.size, 0);
  windowListeners.get('pageshow')({ persisted: true });
  assert.equal(previewFrames.size, 1);

  const [navigatingExport] = elements.get('exportBtn').dispatchEvent('click');
  const active = pendingExportResolve;
  windowListeners.get('pagehide')({ persisted: false });
  // If navigation failed to abort capture, settle the test stream without waiting.
  const aborted = active.signal.aborted;
  if (!aborted) active.reject(new DOMException('Test cleanup', 'AbortError'));
  await navigatingExport;
  assert.equal(aborted, true, 'navigation must stop the active export');
  assert.equal(previewFrames.size, 0, 'navigation must not restart the stopped animation');

  // Loading a new demo under reduced-motion preferences must not auto-animate.
  windowListeners.get('pageshow')({ persisted: true });
  sandbox.window.matchMedia = () => ({ matches: true });
  elements.get('demoBtn').dispatchEvent('click');
  assert.equal(previewFrames.size, 0, 'reduced motion prevents automatic playback');
  assert.equal(elements.get('playPauseBtn').textContent, 'Play');
  assert.equal(elements.get('phaseBadge').textContent, 'Phase: Portrait');
  elements.get('fileInput').dispatchEvent('change', {
    target: { files: [{ name: 'reduced.png', type: 'image/png', size: 1024 }] }
  });
  createdReaders[createdReaders.length - 1].onload();
  createdImages[createdImages.length - 1].onload();
  assert.equal(elements.get('fileNameLabel').textContent, 'Loaded: reduced.png (640×640)');
  assert.equal(previewFrames.size, 0, 'reduced motion also applies to uploaded images');
  elements.get('playPauseBtn').dispatchEvent('click');
  assert.equal(previewFrames.size, 1, 'explicit play remains available');
});

test('invalid recording duration or frame rate is rejected before acquiring capture stream', async () => {
  for (const settings of [
    { duration: Infinity, fps: 30 },
    { duration: 4, fps: 0 },
    { duration: 4, fps: NaN },
    { duration: 4, fps: Infinity }
  ]) {
    const env = createExportEnv();
    try {
      let captures = 0;
      const capture = env.canvas.captureStream;
      env.canvas.captureStream = () => { captures++; return capture(); };
      const ac = new AbortController();
      const result = exporter.exportWebMVideo({
        canvas: env.canvas, renderer: { renderFrame() {} }, ...settings, signal: ac.signal
      });
      ac.abort(); // Also settles the operation if an invalid value was inadvertently accepted.
      await assert.rejects(result, /finite positive/);
      assert.equal(captures, 0);
      assert.equal(env.rafQueue.size, 0);
    } finally { env.restore(); }
  }
});
