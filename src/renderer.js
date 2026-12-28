(function (root) {
  'use strict';

  const core = root.TextPhotoCore;

  /**
   * Generates a local synthetic portrait image on an offscreen canvas
   * with warm highlights, pink/skin midtones, and dark shadows.
   */
  function createSyntheticDemoCanvas(w = 720, h = 900) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // Deep studio backdrop
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.36, w * 0.05, w * 0.5, h * 0.5, h * 0.72);
    bg.addColorStop(0, '#3a1c17');
    bg.addColorStop(0.55, '#190b09');
    bg.addColorStop(1, '#070303');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Warm rim halo behind portrait
    const halo = ctx.createRadialGradient(w * 0.48, h * 0.34, w * 0.04, w * 0.48, h * 0.36, w * 0.44);
    halo.addColorStop(0, 'rgba(255, 196, 152, 0.45)');
    halo.addColorStop(0.6, 'rgba(210, 110, 102, 0.16)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    // Shoulders / draped silhouette
    ctx.save();
    const shoulderGrad = ctx.createLinearGradient(w * 0.2, h * 0.62, w * 0.8, h * 0.98);
    shoulderGrad.addColorStop(0, '#2a1514');
    shoulderGrad.addColorStop(0.45, '#592928');
    shoulderGrad.addColorStop(1, '#120808');
    ctx.fillStyle = shoulderGrad;
    ctx.beginPath();
    ctx.moveTo(w * 0.08, h);
    ctx.quadraticCurveTo(w * 0.16, h * 0.68, w * 0.38, h * 0.64);
    ctx.lineTo(w * 0.62, h * 0.64);
    ctx.quadraticCurveTo(w * 0.84, h * 0.68, w * 0.92, h);
    ctx.closePath();
    ctx.fill();

    // Neck
    const neckGrad = ctx.createLinearGradient(w * 0.42, h * 0.50, w * 0.58, h * 0.72);
    neckGrad.addColorStop(0, '#c4756c');
    neckGrad.addColorStop(0.5, '#e8a194');
    neckGrad.addColorStop(1, '#7a3d38');
    ctx.fillStyle = neckGrad;
    ctx.beginPath();
    ctx.moveTo(w * 0.42, h * 0.52);
    ctx.lineTo(w * 0.58, h * 0.52);
    ctx.lineTo(w * 0.60, h * 0.70);
    ctx.quadraticCurveTo(w * 0.50, h * 0.75, w * 0.40, h * 0.70);
    ctx.closePath();
    ctx.fill();

    // Hair back volume
    ctx.fillStyle = '#180b0a';
    ctx.beginPath();
    ctx.ellipse(w * 0.50, h * 0.34, w * 0.23, h * 0.23, 0, 0, Math.PI * 2);
    ctx.fill();

    // Face base with warm skin/pink gradient
    const faceGrad = ctx.createRadialGradient(w * 0.44, h * 0.33, w * 0.03, w * 0.50, h * 0.38, w * 0.22);
    faceGrad.addColorStop(0, '#ffe4d1');
    faceGrad.addColorStop(0.45, '#f2b1a2');
    faceGrad.addColorStop(0.82, '#c86e68');
    faceGrad.addColorStop(1, '#662b2b');
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.ellipse(w * 0.50, h * 0.37, w * 0.165, h * 0.195, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm rose cheek blush
    const cheekL = ctx.createRadialGradient(w * 0.41, h * 0.41, 2, w * 0.41, h * 0.41, w * 0.065);
    cheekL.addColorStop(0, 'rgba(232, 108, 114, 0.52)');
    cheekL.addColorStop(1, 'rgba(232, 108, 114, 0)');
    ctx.fillStyle = cheekL;
    ctx.fillRect(w * 0.32, h * 0.33, w * 0.18, h * 0.16);

    const cheekR = ctx.createRadialGradient(w * 0.58, h * 0.41, 2, w * 0.58, h * 0.41, w * 0.06);
    cheekR.addColorStop(0, 'rgba(218, 94, 104, 0.45)');
    cheekR.addColorStop(1, 'rgba(218, 94, 104, 0)');
    ctx.fillStyle = cheekR;
    ctx.fillRect(w * 0.50, h * 0.33, w * 0.18, h * 0.16);

    // Eyes & brows (subtle cinematic contrast)
    ctx.fillStyle = '#24100f';
    ctx.beginPath();
    ctx.ellipse(w * 0.435, h * 0.355, w * 0.024, h * 0.010, -0.05, 0, Math.PI * 2);
    ctx.ellipse(w * 0.565, h * 0.355, w * 0.024, h * 0.010, 0.05, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#2b1311';
    ctx.lineWidth = Math.max(3, w * 0.007);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.395, h * 0.325);
    ctx.quadraticCurveTo(w * 0.435, h * 0.312, w * 0.47, h * 0.326);
    ctx.moveTo(w * 0.53, h * 0.326);
    ctx.quadraticCurveTo(w * 0.565, h * 0.312, w * 0.605, h * 0.325);
    ctx.stroke();

    // Nose highlight
    const noseGrad = ctx.createLinearGradient(w * 0.49, h * 0.34, w * 0.51, h * 0.43);
    noseGrad.addColorStop(0, 'rgba(255, 240, 224, 0.65)');
    noseGrad.addColorStop(1, 'rgba(255, 220, 200, 0.1)');
    ctx.fillStyle = noseGrad;
    ctx.beginPath();
    ctx.ellipse(w * 0.496, h * 0.39, w * 0.012, h * 0.042, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lips
    const lipGrad = ctx.createLinearGradient(w * 0.46, h * 0.455, w * 0.54, h * 0.485);
    lipGrad.addColorStop(0, '#c8535d');
    lipGrad.addColorStop(1, '#8f2f39');
    ctx.fillStyle = lipGrad;
    ctx.beginPath();
    ctx.ellipse(w * 0.50, h * 0.47, w * 0.042, h * 0.014, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sweeping dark hair framing face
    ctx.fillStyle = '#140908';
    ctx.beginPath();
    ctx.moveTo(w * 0.32, h * 0.36);
    ctx.quadraticCurveTo(w * 0.34, h * 0.18, w * 0.52, h * 0.17);
    ctx.quadraticCurveTo(w * 0.68, h * 0.18, w * 0.69, h * 0.38);
    ctx.quadraticCurveTo(w * 0.65, h * 0.25, w * 0.52, h * 0.24);
    ctx.quadraticCurveTo(w * 0.39, h * 0.25, w * 0.32, h * 0.36);
    ctx.closePath();
    ctx.fill();

    // Warm key-light highlight on forehead & hair rim
    const rim = ctx.createRadialGradient(w * 0.38, h * 0.26, 2, w * 0.40, h * 0.28, w * 0.16);
    rim.addColorStop(0, 'rgba(255, 232, 198, 0.55)');
    rim.addColorStop(1, 'rgba(255, 232, 198, 0)');
    ctx.fillStyle = rim;
    ctx.fillRect(w * 0.24, h * 0.14, w * 0.35, h * 0.26);

    ctx.restore();
    return canvas;
  }

  class WordMosaicRenderer {
    constructor() {
      this.particles = [];
      this.width = 720;
      this.height = 1280;
      this.phrase = 'Every word holds a memory';
      this.glow = 0.7;
      this.seed = 20261226;
      this._sampleCanvas = document.createElement('canvas');
    }

    /**
     * Precomputes the word mosaic particles from the source image & config.
     */
    prepare(sourceImage, config) {
      const ratioSpec = core.ASPECT_RATIOS[config.aspectRatio] || core.ASPECT_RATIOS['9:16'];
      this.width = ratioSpec.width;
      this.height = ratioSpec.height;
      this.phrase = (config.phrase || '').trim() || 'Every word holds a memory';
      this.glow = core.clamp((config.glow ?? 70) / 100, 0, 1);

      const densityNorm = core.clamp((config.density ?? 65) / 100, 0.01, 1);
      const cols = Math.round(core.lerp(34, 82, densityNorm));
      const rows = Math.round(cols * (this.height / this.width) * 1.15);

      // Draw cropped/fitted image onto small sampling canvas
      const sampleW = Math.min(this.width, 360);
      const sampleH = Math.round(sampleW * (this.height / this.width));
      this._sampleCanvas.width = sampleW;
      this._sampleCanvas.height = sampleH;
      const sctx = this._sampleCanvas.getContext('2d', { willReadFrequently: true });

      sctx.fillStyle = '#070403';
      sctx.fillRect(0, 0, sampleW, sampleH);

      const srcW = sourceImage.naturalWidth || sourceImage.videoWidth || sourceImage.width;
      const srcH = sourceImage.naturalHeight || sourceImage.videoHeight || sourceImage.height;
      const crop = core.computeCropRect(srcW, srcH, sampleW, sampleH, config.fitMode);
      sctx.drawImage(sourceImage, crop.sx, crop.sy, crop.sw, crop.sh, crop.dx, crop.dy, crop.dw, crop.dh);

      const imgData = sctx.getImageData(0, 0, sampleW, sampleH);
      const cells = core.sampleImageGrid(imgData.data, sampleW, sampleH, cols, rows);

      const words = core.buildWordPool(this.phrase, config.includeMultilingual !== false);
      const rng = core.mulberry32(this.seed);
      const colorBlend = core.clamp((config.colorBlend ?? 78) / 100, 0, 1);

      const cellW = this.width / cols;
      const cellH = this.height / rows;
      const particles = new Array(cells.length);

      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const word = words[Math.floor(rng() * words.length)];
        const mapped = core.mapWordColor(cell.r, cell.g, cell.b, cell.lum, {
          colorBlend,
          warmth: 0.45 + 0.55 * this.glow
        });

        // Target position in the resolved portrait mosaic
        const tx = cell.nx * this.width + (rng() - 0.5) * cellW * 0.25;
        const ty = cell.ny * this.height + (rng() - 0.5) * cellH * 0.15;

        // Intro origin near center phrase band
        const hx = this.width * (0.2 + rng() * 0.6);
        const hy = this.height * (0.42 + (rng() - 0.5) * 0.16);

        // Scattered flowing row position
        const rowBand = (cell.row / rows);
        const sx = ((cell.col / cols) * 1.35 - 0.175) * this.width + (rng() - 0.5) * cellW * 2.2;
        const sy = (rowBand * 1.1 - 0.05) * this.height + Math.sin(cell.col * 0.35 + rng()) * cellH * 1.8;

        const baseSize = Math.max(6, cellH * (0.72 + cell.lum * 0.52));

        particles[i] = {
          word,
          tx,
          ty,
          hx,
          hy,
          sx,
          sy,
          r: mapped.r,
          g: mapped.g,
          b: mapped.b,
          lum: cell.lum,
          baseSize,
          driftSpeed: (rng() - 0.5) * 2.2,
          shimmerPhase: rng() * Math.PI * 2,
          resolveDelay: rng() * 0.18
        };
      }

      this.particles = particles;
    }

    /**
     * Renders a single deterministic frame at timestamp t (in seconds).
     */
    renderFrame(ctx, t, duration) {
      const w = this.width;
      const h = this.height;
      const state = core.getAnimationState(t, duration);

      // 1. Cinematic black/brown radial background
      ctx.save();
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.06, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
      bg.addColorStop(0, '#1e100b');
      bg.addColorStop(0.55, '#0e0705');
      bg.addColorStop(1, '#040202');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 2. Render word mosaic field (scatter -> resolve -> portrait)
      if (state.scatterIn > 0.005 && this.particles.length > 0) {
        ctx.save();
        ctx.translate(w * 0.5, h * 0.5);
        ctx.scale(state.cameraScale, state.cameraScale);
        ctx.translate(-w * 0.5, -h * 0.5);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const particles = this.particles;
        const len = particles.length;
        const scatterIn = state.scatterIn;
        const rpGlobal = state.resolveProgress;
        const colorReveal = state.colorReveal;
        const shimmerPhase = state.shimmerPhase;
        const glowBoost = this.glow;

        // Bucket font sizes slightly or set per particle cleanly
        let lastFontSize = -1;

        for (let i = 0; i < len; i++) {
          const p = particles[i];

          // Staggered resolve per particle for organic convergence
          const localResolve = core.clamp((rpGlobal - p.resolveDelay * 0.45) / (1 - p.resolveDelay * 0.45), 0, 1);
          const easedResolve = core.easeInOutCubic(localResolve);

          // Position: intro origin -> scattered flowing rows -> target portrait cell
          const flowX = p.sx + Math.sin(shimmerPhase * 0.5 + p.shimmerPhase) * (1 - easedResolve) * 28 * p.driftSpeed;
          const flowY = p.sy + Math.cos(shimmerPhase * 0.4 + p.shimmerPhase) * (1 - easedResolve) * 10;

          const startX = core.lerp(p.hx, flowX, scatterIn);
          const startY = core.lerp(p.hy, flowY, scatterIn);

          const x = core.lerp(startX, p.tx, easedResolve);
          const y = core.lerp(startY, p.ty, easedResolve);

          // Skip offscreen particles during zoom
          if (x < -40 || x > w + 40 || y < -40 || y > h + 40) continue;

          // Subtle shimmer on highlights
          const shimmer = 0.90 + 0.10 * Math.sin(shimmerPhase + p.shimmerPhase);

          // Color: warm amber/rose during scatter -> sampled portrait color
          const cr = Math.round(core.lerp(245, p.r, colorReveal));
          const cg = Math.round(core.lerp(186, p.g, colorReveal));
          const cb = Math.round(core.lerp(144, p.b, colorReveal));

          const targetAlpha = (0.16 + 0.84 * Math.pow(p.lum, 0.72)) * (0.85 + 0.25 * glowBoost) * shimmer;
          const scatterAlpha = 0.45 * scatterIn;
          const alpha = core.clamp(core.lerp(scatterAlpha, targetAlpha, colorReveal), 0, 1);

          if (alpha < 0.03) continue;

          const fontSize = Math.round(core.lerp(p.baseSize * 1.15, p.baseSize, easedResolve));
          if (fontSize !== lastFontSize) {
            ctx.font = `500 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", "Hiragino Sans", "Noto Sans Devanagari", sans-serif`;
            lastFontSize = fontSize;
          }

          ctx.globalAlpha = alpha;
          ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
          ctx.fillText(p.word, x, y);
        }

        ctx.restore();
      }

      // 3. Subtle warm atmospheric vignette & highlight bloom in portrait phase
      if (this.glow > 0.05 && state.colorReveal > 0.1) {
        const bloomAlpha = 0.14 * this.glow * state.colorReveal;
        const bloom = ctx.createRadialGradient(w * 0.5, h * 0.40, w * 0.05, w * 0.5, h * 0.45, Math.max(w, h) * 0.55);
        bloom.addColorStop(0, `rgba(255, 208, 165, ${bloomAlpha})`);
        bloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = bloom;
        ctx.fillRect(0, 0, w, h);
      }

      // 4. Phase 1: Large glowing warm serif phrase
      if (state.heroAlpha > 0.01) {
        ctx.save();
        ctx.translate(w * 0.5, h * 0.5);
        ctx.scale(state.heroScale, state.heroScale);

        const maxTextW = w * 0.80;
        const baseFontPx = Math.round(Math.min(w, h) * 0.072);
        ctx.font = `400 ${baseFontPx}px Georgia, "Times New Roman", "Noto Serif", serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const lines = wrapCanvasText(ctx, this.phrase, maxTextW);
        const lineHeight = baseFontPx * 1.28;
        const totalH = lines.length * lineHeight;

        ctx.globalAlpha = state.heroAlpha;
        ctx.shadowColor = `rgba(255, 178, 112, ${0.45 + 0.5 * this.glow})`;
        ctx.shadowBlur = 18 + 26 * this.glow;
        ctx.fillStyle = '#fff1dc';

        for (let i = 0; i < lines.length; i++) {
          const ly = -totalH / 2 + (i + 0.5) * lineHeight;
          ctx.fillText(lines[i], 0, ly);
        }
        ctx.restore();
      }

      ctx.restore();
      return state;
    }
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length === 0) return [''];
    const lines = [];
    let current = words[0];

    for (let i = 1; i < words.length; i++) {
      const testLine = current + ' ' + words[i];
      if (ctx.measureText(testLine).width <= maxWidth) {
        current = testLine;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
    return lines;
  }

  root.TextPhotoRenderer = {
    WordMosaicRenderer,
    createSyntheticDemoCanvas
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
