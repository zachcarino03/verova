# Verova — Remotion Ad (v3)

Instagram Reel promo for verova.co  
**1080×1920 · 60fps · 30s · 1800 frames**

Base layer: `public/verova_demo-vid.mov` (real app screen recording)  
Style: yasin.vfx — cinematic text overlays slammed on top of a zooming app demo

## Setup

```bash
cd remotion
npm install
```

## Preview (live scrubbing, hot reload)

```bash
npm run studio
# Opens http://localhost:3000
```

## Render to MP4

```bash
npm run render
# → out/verova-ad.mp4
```

Remotion auto-downloads a compatible Chromium build if needed.

## Video file

The base video must be at:
```
remotion/public/verova_demo-vid.mov
```
It's already there. If you need to swap it, just replace the file — same filename.

---

## Layer stack

```
┌─ Segment overlays (zIndex 10) ──────────────────────────────────┐
│  Text, badges, cards — pure React/CSS                           │
├─ Fade-to-black overlay (zIndex 2) ──────────────────────────────┤
│  Ramps 0→1 at global frames 1470–1530 for the outro             │
├─ Dark scrim (zIndex 1, always on) ──────────────────────────────┤
│  #0a0a0f at 45% opacity — makes text readable over any video    │
├─ OffthreadVideo (Ken Burns) ────────────────────────────────────┤
│  scale 1.0→1.08 + slight left drift over 30s                   │
└─────────────────────────────────────────────────────────────────┘
```

## Segment breakdown

| # | Segment | Global Frames | Duration | Content |
|---|---------|--------------|----------|---------|
| 1 | Hook | 0–360 | 6s | "Stop writing. / Start talking." slam + verova.co pill |
| 2 | Talk | 270–630 | 6s | "Talk. Verova writes." + floating recording badge |
| 3 | Profile | 540–930 | 6.5s | "It learns your voice." + Voice Profile card |
| 4 | Formats | 840–1230 | 6.5s | "Any format. / Instantly." + Essay/Email/CoverLetter pills |
| 5 | Stat | 1140–1560 | 7s | "9.5/10 voice authenticity" slam + ChatGPT sub-label |
| 6 | Outro | 1470–1800 | 5.5s | wordmark + SVG underline + tagline + fade to black |

Segments overlap by ~60 frames — seamless transitions, zero hard cuts.

## Animation techniques

| Technique | Detail |
|-----------|--------|
| `SPRINGS.slam` | `damping:11, stiffness:260, mass:0.7` — fast, slight overshoot for "land" feel |
| Letter-spacing settle | All headlines enter at 14–22px spacing, spring to ≤0.5px |
| Ken Burns | `interpolate(frame, [0, 1800], [1.0, 1.08])` — slow zoom, always moving |
| `CameraMotionBlur` | Wraps fast text entries in Segments 1–4 (`shutterAngle:150–180`) |
| SVG underline draw | `strokeDashoffset` from `UNDERLINE_W → 0` via `SPRINGS.wipe` |
| Trait bar fill | `spring()` width `0% → target%`, staggered 10 frames each |
| Idle bob | `Math.sin(frame/fps * π * 2 * freq + phase)` — different phase per element |

## Brand

```
#0a0a0f  background
#f5a623  accent (amber)
#f0ece4  cream (primary text)
#111118  card background
```

Fonts: **Instrument Serif** (headlines) + **DM Sans** (body/UI) — `@remotion/google-fonts`
