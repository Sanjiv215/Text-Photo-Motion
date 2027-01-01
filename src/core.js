(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TextPhotoCore = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ASPECT_RATIOS = {
    '9:16': { width: 720, height: 1280, label: '9:16 Portrait' },
    '1:1': { width: 960, height: 960, label: '1:1 Square' },
    '16:9': { width: 1280, height: 720, label: '16:9 Landscape' }
  };

  const ALLOWED_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/avif'
  ]);

  const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp|gif|avif)$/i;
  const MAX_FILE_BYTES = 25 * 1024 * 1024;

  const PHRASE_PRESETS = [
    { id: 'en', label: 'English', text: 'Every word holds a memory' },
    { id: 'es', label: 'Español', text: 'Luz y sombra en cada palabra' },
    { id: 'fr', label: 'Français', text: 'Une mémoire tissée de lumière' },
    { id: 'hi', label: 'हिन्दी', text: 'हर शब्द में एक रोशनी है' },
    { id: 'ja', label: '日本語', text: '言葉が記憶を紡ぐ' },
    { id: 'ar', label: 'العربية', text: 'نورٌ يسكن كل كلمة' }
  ];

  const MULTILINGUAL_BANK = [
    'light', 'memory', 'warmth', 'breath', 'shadow', 'glow', 'presence', 'grace',
    'luz', 'alma', 'calma', 'piel', 'brillo', 'latido',
    'lumière', 'souffle', 'douceur', 'éclat', 'cœur', 'rêve',
    'रोशनी', 'सांस', 'छांव', 'मन', 'स्पर्श', 'धड़कन',
    '光', '記憶', '温もり', '影', '息', '心',
    '빛', '기억', '온기', '숨', '마음',
    'نور', 'روح', 'دفء', 'ظل', 'نبض',
    '光影', '温柔', '呼吸', '瞬间', '心跳'
  ];

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function easeOutCubic(t) {
    const inv = 1 - clamp(t, 0, 1);
    return 1 - inv * inv * inv;
  }

  function easeInOutCubic(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  /**
   * Deterministic PRNG (Mulberry32) so every timestamp renders identically.
   */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Unicode-safe word tokenizer using Intl.Segmenter when available,
   * preserving Devanagari, CJK, Arabic, Latin, and combining marks.
   */
  function tokenizeMultilingualText(text) {
    const cleaned = String(text || '').trim();
    if (!cleaned) return [];

    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
      const tokens = [];
      for (const seg of segmenter.segment(cleaned)) {
        const s = seg.segment.trim();
        if (!s) continue;
        if (seg.isWordLike || /[\p{L}\p{N}]/u.test(s)) {
          tokens.push(s);
        }
      }
      if (tokens.length > 0) return tokens;
    }

    const matches = cleaned.match(/[\p{L}\p{N}\p{M}]+/gu);
    return matches ? matches.filter(Boolean) : [];
  }

  function buildWordPool(phrase, includeBank = true) {
    const phraseTokens = tokenizeMultilingualText(phrase);
    if (!includeBank) {
      return phraseTokens.length > 0 ? phraseTokens : ['memory'];
    }
    const merged = [...phraseTokens, ...MULTILINGUAL_BANK];
    return merged.length > 0 ? merged : [...MULTILINGUAL_BANK];
  }

  function validateImageFile(file) {
    if (!file || typeof file !== 'object') {
      return { ok: false, error: 'No image file provided.' };
    }
    const mime = (file.type || '').toLowerCase();
    const name = file.name || '';
    const hasValidMime = ALLOWED_MIME_TYPES.has(mime);
    const hasValidExt = !mime && ALLOWED_EXTENSIONS.test(name);

    if (!hasValidMime && !hasValidExt) {
      return {
        ok: false,
        error: 'Unsupported file format. Please upload a PNG, JPEG, WebP, GIF, or AVIF image.'
      };
    }
    if (typeof file.size !== 'number' || file.size <= 0) {
      return { ok: false, error: 'The selected image file is empty.' };
    }
    if (file.size > MAX_FILE_BYTES) {
      return {
        ok: false,
        error: 'Image exceeds the 25 MB local limit. Please choose a smaller image.'
      };
    }
    return { ok: true };
  }

  function validateConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') {
      return { ok: false, error: 'Invalid configuration.' };
    }
    if (typeof cfg.duration !== 'number' || Number.isNaN(cfg.duration) || cfg.duration < 4 || cfg.duration > 15) {
      return { ok: false, error: 'Duration must be between 4 and 15 seconds.' };
    }
    if (!ASPECT_RATIOS[cfg.aspectRatio]) {
      return { ok: false, error: 'Unsupported aspect ratio.' };
    }
    if (!['cover', 'contain', 'portrait-top'].includes(cfg.fitMode)) {
      return { ok: false, error: 'Unsupported crop/fit mode.' };
    }
    if (!Number.isFinite(cfg.density) || cfg.density < 1 || cfg.density > 100) {
      return { ok: false, error: 'Word density must be between 1 and 100.' };
    }
    for (const [key, label] of [['glow', 'Glow'], ['colorBlend', 'Color blend']]) {
      if (cfg[key] != null && (!Number.isFinite(cfg[key]) || cfg[key] < 0 || cfg[key] > 100)) {
        return { ok: false, error: label + ' must be between 0 and 100.' };
      }
    }
    return { ok: true };
  }

  /**
   * Computes source and destination rectangles for cover, portrait-top, and contain modes.
   */
  function computeCropRect(srcW, srcH, dstW, dstH, fitMode = 'portrait-top') {
    if (![srcW, srcH, dstW, dstH].every(value => Number.isFinite(value) && value > 0)) {
      throw new Error('Image and canvas dimensions must be finite positive numbers.');
    }
    const srcAspect = srcW / srcH;
    const dstAspect = dstW / dstH;

    if (fitMode === 'contain') {
      let dw = dstW;
      let dh = dstH;
      if (srcAspect > dstAspect) {
        dh = dstW / srcAspect;
      } else {
        dw = dstH * srcAspect;
      }
      const dx = (dstW - dw) / 2;
      const dy = (dstH - dh) / 2;
      return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx, dy, dw, dh };
    }

    // Cover or portrait-top
    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;

    if (srcAspect > dstAspect) {
      sw = srcH * dstAspect;
      sx = (srcW - sw) / 2;
    } else {
      sh = srcW / dstAspect;
      const excessY = srcH - sh;
      sy = fitMode === 'portrait-top' ? excessY * 0.18 : excessY * 0.5;
    }

    return { sx, sy, sw, sh, dx: 0, dy: 0, dw: dstW, dh: dstH };
  }

  /**
   * Samples an RGBA pixel buffer into a grid of cells with average RGB and luminance.
   */
  function sampleImageGrid(rgba, width, height, cols, rows) {
    if (!rgba || rgba.length < width * height * 4) {
      throw new Error('Invalid RGBA buffer for image sampling.');
    }
    if (cols <= 0 || rows <= 0) {
      throw new Error('Grid columns and rows must be positive.');
    }

    const cells = new Array(cols * rows);
    const cellW = width / cols;
    const cellH = height / rows;

    let idx = 0;
    for (let row = 0; row < rows; row++) {
      const y0 = Math.floor(row * cellH);
      const y1 = Math.max(y0 + 1, Math.min(height, Math.floor((row + 1) * cellH)));

      for (let col = 0; col < cols; col++) {
        const x0 = Math.floor(col * cellW);
        const x1 = Math.max(x0 + 1, Math.min(width, Math.floor((col + 1) * cellW)));

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumA = 0;
        let count = 0;

        // Sub-sample up to 4x4 points inside each cell to keep Mac load low
        const stepX = Math.max(1, Math.floor((x1 - x0) / 4));
        const stepY = Math.max(1, Math.floor((y1 - y0) / 4));

        for (let y = y0; y < y1; y += stepY) {
          const rowOffset = y * width;
          for (let x = x0; x < x1; x += stepX) {
            const p = (rowOffset + x) * 4;
            sumR += rgba[p];
            sumG += rgba[p + 1];
            sumB += rgba[p + 2];
            sumA += rgba[p + 3];
            count++;
          }
        }

        const r = Math.round(sumR / count);
        const g = Math.round(sumG / count);
        const b = Math.round(sumB / count);
        const a = sumA / (count * 255);
        const lum = ((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255) * a;

        cells[idx++] = {
          col,
          row,
          nx: (col + 0.5) / cols,
          ny: (row + 0.5) / rows,
          r,
          g,
          b,
          a,
          lum
        };
      }
    }

    return cells;
  }

  /**
   * Maps sampled pixel RGB + luminance to cinematic warm highlights,
   * source-derived skin/pink midtones, and deep espresso shadows.
   */
  function mapWordColor(r, g, b, lum, options = {}) {
    const colorBlend = clamp(options.colorBlend ?? 0.78, 0, 1);
    const warmth = clamp(options.warmth ?? 0.65, 0, 1);

    // Warm cinematic reference palette: deep umber -> warm rose/skin -> cream gold
    const shadowR = 28;
    const shadowG = 14;
    const shadowB = 11;

    const midR = 212;
    const midG = 128;
    const midB = 118;

    const hiR = 255;
    const hiG = 232;
    const hiB = 198;

    let palR, palG, palB;
    if (lum < 0.5) {
      const k = lum * 2;
      palR = lerp(shadowR, midR, k);
      palG = lerp(shadowG, midG, k);
      palB = lerp(shadowB, midB, k);
    } else {
      const k = (lum - 0.5) * 2;
      palR = lerp(midR, hiR, k);
      palG = lerp(midG, hiG, k);
      palB = lerp(midB, hiB, k);
    }

    // Blend source-derived color with warm palette, then apply subtle warmth lift
    let outR = lerp(palR, r, colorBlend);
    let outG = lerp(palG, g, colorBlend);
    let outB = lerp(palB, b, colorBlend);

    // Warm highlight boost
    const highlightWeight = smoothstep(0.55, 0.98, lum) * warmth;
    outR = lerp(outR, 255, highlightWeight * 0.35);
    outG = lerp(outG, 226, highlightWeight * 0.25);
    outB = lerp(outB, 188, highlightWeight * 0.14);

    // Shadow depth preservation
    const shadowSuppress = smoothstep(0.0, 0.22, lum);
    outR = Math.round(clamp(lerp(18, outR, 0.35 + 0.65 * shadowSuppress), 0, 255));
    outG = Math.round(clamp(lerp(10, outG, 0.35 + 0.65 * shadowSuppress), 0, 255));
    outB = Math.round(clamp(lerp(8, outB, 0.35 + 0.65 * shadowSuppress), 0, 255));

    return { r: outR, g: outG, b: outB };
  }

  /**
   * Deterministic timeline state for any time t in [0, duration].
   */
  function getAnimationState(t, duration) {
    const safeDur = clamp(duration || 10, 4, 15);
    const p = clamp(t / safeDur, 0, 1);

    // Phase 1: Glowing hero serif phrase
    const heroFadeIn = smoothstep(0.0, 0.08, p);
    const heroBreakOut = smoothstep(0.18, 0.30, p);
    const heroAlpha = heroFadeIn * (1 - heroBreakOut);
    const heroScale = lerp(0.96, 1.08, smoothstep(0.0, 0.28, p));

    // Phase 2: Scattered flowing multilingual rows
    const scatterIn = smoothstep(0.15, 0.28, p);
    const resolveProgress = easeInOutCubic(smoothstep(0.38, 0.78, p));

    // Phase 3: Camera pulls out smoothly as portrait resolves, then gentle final drift
    const cameraScale = lerp(1.28, 1.0, easeOutCubic(smoothstep(0.24, 0.80, p))) -
      0.03 * smoothstep(0.75, 1.0, p);

    // Color transition from warm uniform amber/rose text -> full source-derived mosaic
    const colorReveal = smoothstep(0.42, 0.78, p);
    const shimmerPhase = p * Math.PI * 6;

    let phaseName = 'intro';
    if (p >= 0.78) {
      phaseName = 'portrait';
    } else if (p >= 0.38) {
      phaseName = 'resolve';
    } else if (p >= 0.18) {
      phaseName = 'scatter';
    }

    return {
      progress: p,
      phaseName,
      heroAlpha,
      heroScale,
      scatterIn,
      resolveProgress,
      cameraScale,
      colorReveal,
      shimmerPhase
    };
  }

  return {
    ASPECT_RATIOS,
    ALLOWED_MIME_TYPES,
    MAX_FILE_BYTES,
    PHRASE_PRESETS,
    MULTILINGUAL_BANK,
    clamp,
    lerp,
    smoothstep,
    easeOutCubic,
    easeInOutCubic,
    mulberry32,
    tokenizeMultilingualText,
    buildWordPool,
    validateImageFile,
    validateConfig,
    computeCropRect,
    sampleImageGrid,
    mapWordColor,
    getAnimationState
  };
}));
