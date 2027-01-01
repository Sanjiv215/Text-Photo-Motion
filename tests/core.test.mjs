import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../src/core.js');

test('tokenizeMultilingualText handles Latin, Devanagari, CJK, Arabic, and punctuation', () => {
  const mixed = 'Every word — हर शब्द, 言葉が記憶, نورٌ! ✨';
  const tokens = core.tokenizeMultilingualText(mixed);
  assert.ok(tokens.includes('Every'));
  assert.ok(tokens.includes('word'));
  assert.ok(tokens.includes('हर'));
  assert.ok(tokens.includes('शब्द'));
  assert.ok(tokens.includes('نورٌ') || tokens.includes('نور'));
  assert.ok(tokens.length >= 6);
});

test('tokenizeMultilingualText returns empty array for blank input', () => {
  assert.deepEqual(core.tokenizeMultilingualText('   '), []);
  assert.deepEqual(core.tokenizeMultilingualText(''), []);
});

test('computeCropRect computes cover, portrait-top, and contain accurately', () => {
  // Landscape 1600x800 into 9:16 (720x1280) cover
  const cover = core.computeCropRect(1600, 800, 720, 1280, 'cover');
  assert.equal(cover.dw, 720);
  assert.equal(cover.dh, 1280);
  assert.equal(cover.sh, 800);
  assert.equal(Math.round(cover.sw), 450);
  assert.equal(Math.round(cover.sx), 575);

  // Portrait 800x1600 into 1:1 (960x960) portrait-top biases sy toward top (18% vs 50%)
  const topCrop = core.computeCropRect(800, 1600, 960, 960, 'portrait-top');
  const centerCrop = core.computeCropRect(800, 1600, 960, 960, 'cover');
  assert.ok(topCrop.sy < centerCrop.sy);
  assert.equal(Math.round(topCrop.sy), Math.round(800 * 0.18));

  // Contain 1600x800 into 960x960
  const contain = core.computeCropRect(1600, 800, 960, 960, 'contain');
  assert.equal(contain.dw, 960);
  assert.equal(contain.dh, 480);
  assert.equal(contain.dy, 240);
});

test('sampleImageGrid computes accurate RGB and luminance per cell', () => {
  // 2x2 image: top-left white, top-right black, bottom-left red, bottom-right warm pink
  const rgba = new Uint8ClampedArray([
    255, 255, 255, 255,   0,   0,   0, 255,
    200,  50,  50, 255, 240, 180, 170, 255
  ]);
  const cells = core.sampleImageGrid(rgba, 2, 2, 2, 2);
  assert.equal(cells.length, 4);
  assert.equal(cells[0].r, 255);
  assert.ok(cells[0].lum > 0.99);
  assert.equal(cells[1].r, 0);
  assert.equal(cells[1].lum, 0);
  assert.equal(cells[2].r, 200);
  assert.ok(cells[3].lum > cells[2].lum);
});

test('mapWordColor preserves dark shadows and warms highlights', () => {
  const dark = core.mapWordColor(10, 8, 8, 0.03, { colorBlend: 0.7, warmth: 0.7 });
  const bright = core.mapWordColor(245, 220, 200, 0.92, { colorBlend: 0.7, warmth: 0.7 });
  assert.ok(dark.r < 50 && dark.g < 40 && dark.b < 40);
  assert.ok(bright.r > 230 && bright.g > 200);
});

test('getAnimationState is deterministic across intro, scatter, resolve, and portrait phases', () => {
  const s0 = core.getAnimationState(0, 12);
  const sIntro = core.getAnimationState(1.2, 12);
  const sScatter = core.getAnimationState(3.2, 12);
  const sResolve = core.getAnimationState(6.6, 12);
  const sEnd = core.getAnimationState(12, 12);

  assert.equal(s0.phaseName, 'intro');
  assert.ok(sIntro.heroAlpha > 0.8);
  assert.equal(sScatter.phaseName, 'scatter');
  assert.equal(sResolve.phaseName, 'resolve');
  assert.equal(sEnd.phaseName, 'portrait');
  assert.equal(sEnd.resolveProgress, 1);
  assert.ok(sScatter.cameraScale > sEnd.cameraScale);

  // Determinism check: identical inputs yield identical outputs
  assert.deepEqual(core.getAnimationState(5.5, 12), core.getAnimationState(5.5, 12));
});

test('validation rejects invalid files, oversized files, and out-of-range configs', () => {
  assert.equal(core.validateImageFile(null).ok, false);
  assert.equal(core.validateImageFile({ type: 'application/pdf', size: 1024, name: 'doc.pdf' }).ok, false);
  assert.equal(core.validateImageFile({ type: 'image/png', size: 0, name: 'empty.png' }).ok, false);
  assert.equal(core.validateImageFile({ type: 'image/jpeg', size: 30 * 1024 * 1024, name: 'huge.jpg' }).ok, false);
  assert.equal(core.validateImageFile({ type: 'image/webp', size: 1024, name: 'ok.webp' }).ok, true);

  assert.equal(core.validateConfig({ duration: 3, aspectRatio: '9:16', fitMode: 'cover', density: 50 }).ok, false);
  assert.equal(core.validateConfig({ duration: 16, aspectRatio: '9:16', fitMode: 'cover', density: 50 }).ok, false);
  assert.equal(core.validateConfig({ duration: 10, aspectRatio: '4:3', fitMode: 'cover', density: 50 }).ok, false);
  assert.equal(core.validateConfig({ duration: 10, aspectRatio: '9:16', fitMode: 'portrait-top', density: 60 }).ok, true);
});

test('invalid numerical preview settings cannot propagate NaN or infinity into the renderer', () => {
  const valid = { duration: 8, aspectRatio: '9:16', fitMode: 'cover', density: 60, glow: 70, colorBlend: 80 };
  for (const key of ['density', 'glow', 'colorBlend']) {
    for (const value of [NaN, Infinity, -Infinity, -1, 101]) {
      assert.equal(core.validateConfig({ ...valid, [key]: value }).ok, false, key + ': ' + value);
    }
  }
  assert.equal(core.validateConfig({ ...valid, glow: 0, colorBlend: 100 }).ok, true);
  for (const dimension of [NaN, Infinity]) {
    assert.throws(() => core.computeCropRect(dimension, 100, 100, 100), /finite positive/);
  }
});
