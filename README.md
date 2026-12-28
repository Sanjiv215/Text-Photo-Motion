# Text-Photo-Motion

A lightweight, 100% local HTML/CSS/Canvas/JS studio that transforms any image into a cinematic word-mosaic motion video:
1. **Intro**: Large glowing warm serif phrase on a dark black/brown backdrop.
2. **Scatter**: Phrase dissolves into thousands of flowing multilingual words.
3. **Resolve**: Camera pulls out as words converge and sample image colors into a recognizable portrait with warm highlights, source-derived skin/rose midtones, dark shadows, and subtle shimmer.

## Launch (No Installation Required)

Option 1 — Open directly:
```bash
open index.html
```

Option 2 — Serve locally (recommended for consistent MediaRecorder behavior):
```bash
python3 -m http.server 8080
```
Then open `http://localhost:8080` in Chrome, Edge, or Firefox.

## Privacy & Offline Guarantee

- **Zero network requests**: No external fonts, CDNs, analytics, or paid APIs.
- **On-device processing**: Uploaded images are read via `FileReader` and sampled locally on an HTML5 `<canvas>`.
- **Built-in Demo**: Includes a locally generated synthetic portrait (`createSyntheticDemoCanvas`) so you can preview and export immediately without uploading a file.

## Format & Browser Limitations

- **Silent WebM Export**: Exports use `canvas.captureStream(30)` and `MediaRecorder` (`video/webm;codecs=vp9`, `vp8`, or `video/webm`). Audio is not included.
- **MP4 Support**: Native `MediaRecorder` MP4 is not universally supported across desktop browsers and is intentionally omitted in favor of verified WebM export. Use `ffmpeg -i text-photo-motion.webm -c:v libx264 -pix_fmt yuv420p out.mp4` if you need MP4.
- **Real-time encoding**: `MediaRecorder` encodes at playback speed (4–15 seconds depending on your chosen duration) and supports mid-export cancellation.

## Automated Tests

Requires Node.js (built-in `node:test`, zero dependencies):

```bash
node --test tests/core.test.mjs
```
