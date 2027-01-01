(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.TextPhotoExporter = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function pickSupportedMimeType() {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
      return null;
    }
    const candidates = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
    return null;
  }

  /**
   * Exports a silent WebM video by rendering deterministic frames onto the
   * canvas while MediaRecorder captures the stream. Supports cancellation and
   * guarantees stream/timer/recorder cleanup on completion, error, or abort.
   */
  async function exportWebMVideo({ canvas, renderer, duration, fps = 30, onProgress, signal }) {
    if (!canvas || typeof canvas.captureStream !== 'function') {
      throw new Error('This browser does not support canvas.captureStream() for video export.');
    }
    if (!renderer || typeof renderer.renderFrame !== 'function') {
      throw new Error('A valid frame renderer is required for video export.');
    }
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('Export duration must be a finite positive number.');
    }
    if (!Number.isFinite(fps) || fps <= 0) {
      throw new Error('Export frame rate must be a finite positive number.');
    }

    const mimeType = pickSupportedMimeType();
    if (!mimeType) {
      throw new Error('This browser does not support WebM MediaRecorder encoding.');
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context for video export.');
    }

    const stream = canvas.captureStream(fps);
    const chunks = [];

    let recorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 4_500_000
      });
    } catch (err) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (_) {
          // ignore track stop errors
        }
      });
      throw new Error(`Unable to initialize video recorder: ${err.message}`);
    }

    return new Promise((resolve, reject) => {
      let rafId = 0;
      let cancelled = false;
      let settled = false;
      let cleaned = false;

      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch (_) {
            // ignore track stop errors
          }
        });
        if (signal) {
          signal.removeEventListener('abort', onAbort);
        }
        recorder.ondataavailable = null;
        recorder.onerror = null;
        recorder.onstop = null;
      };

      const fail = (err) => {
        if (settled) return;
        settled = true;
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch (_) {
            // ignore stop errors during failure cleanup
          }
        }
        cleanup();
        reject(err);
      };

      const onAbort = () => {
        cancelled = true;
        fail(new DOMException('Export cancelled by user.', 'AbortError'));
      };

      if (signal) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunks.push(e.data);
        }
      };

      recorder.onerror = (e) => {
        fail(new Error(e && e.error ? e.error.message : 'MediaRecorder encoding failed.'));
      };

      recorder.onstop = () => {
        cleanup();
        if (cancelled || settled) return;
        settled = true;
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size === 0) {
          reject(new Error('Recorded video was empty.'));
          return;
        }
        resolve({ blob, mimeType });
      };

      try {
        // Render frame 0 before starting so the first frame is captured cleanly
        renderer.renderFrame(ctx, 0, duration);
        recorder.start(250);
      } catch (err) {
        fail(err instanceof Error ? err : new Error('Failed to start video recording.'));
        return;
      }

      const startMs = performance.now();
      const totalMs = duration * 1000;

      const tick = (now) => {
        if (cancelled || settled) return;
        try {
          const elapsedMs = now - startMs;
          const t = Math.min(duration, elapsedMs / 1000);

          renderer.renderFrame(ctx, t, duration);
          if (typeof onProgress === 'function') {
            onProgress(Math.min(0.99, elapsedMs / totalMs));
          }

          if (elapsedMs >= totalMs) {
            if (typeof onProgress === 'function') onProgress(1);
            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
            return;
          }

          rafId = requestAnimationFrame(tick);
        } catch (err) {
          fail(err instanceof Error ? err : new Error('Frame rendering failed during export.'));
        }
      };

      rafId = requestAnimationFrame(tick);
    });
  }

  return {
    pickSupportedMimeType,
    exportWebMVideo
  };
});
