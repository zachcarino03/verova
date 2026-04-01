/**
 * Scene 7 — Outro / CTA. Pure black, wordmark, underline draw, hold, fade.
 * Seq: global 1580–1800. Local frame 0 = global 1580.
 *
 * Timeline (local):
 *   0    → Black (video layer is already gone)
 *   25   → "verova" springs in — Instrument Serif 160px, letter-spacing 22→0
 *   55   → SVG underline draws via strokeDashoffset spring — faster wipe
 *   90   → "Your voice. Perfectly written." fades in
 *   110  → "verova.co" springs in — DM Sans 24px #f5a623
 *   160  → Slow fade to black
 */

import React from "react";
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  spring,
  interpolate,
} from "remotion";
import { CameraMotionBlur } from "@remotion/motion-blur";
import { BRAND, SPRINGS, SEQ } from "../constants";
import { SERIF, SANS } from "../fonts";
import { CameraLayer } from "../components/CameraLayer";

const UNDERLINE_W = 490;

const AccentUnderline: React.FC<{ progress: number; opacity: number }> = ({
  progress,
  opacity,
}) => {
  const H = 14;
  const STROKE = 3;
  const dash = UNDERLINE_W;
  const offset = interpolate(progress, [0, 1], [dash, 0]);

  return (
    <svg
      width={UNDERLINE_W}
      height={H}
      style={{ overflow: "visible", display: "block", opacity }}
    >
      <line
        x1={0} y1={H / 2} x2={UNDERLINE_W} y2={H / 2}
        stroke={BRAND.accent} strokeWidth={STROKE + 10} strokeLinecap="round"
        strokeDasharray={`${dash} ${dash}`} strokeDashoffset={offset}
        opacity={0.2}
      />
      <line
        x1={0} y1={H / 2} x2={UNDERLINE_W} y2={H / 2}
        stroke={BRAND.accent} strokeWidth={STROKE} strokeLinecap="round"
        strokeDasharray={`${dash} ${dash}`} strokeDashoffset={offset}
        opacity={1}
      />
    </svg>
  );
};

export const Scene7Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const EXIT = 160;

  // ── Wordmark ──
  const wordEnter = spring({
    frame: Math.max(0, frame - 25),
    fps,
    config: { damping: 18, stiffness: 130, mass: 1.1 },
    from: 0, to: 1,
  });

  // ── Underline — faster spring ──
  const lineDraw = spring({
    frame: Math.max(0, frame - 55),
    fps,
    config: { damping: 20, stiffness: 110, mass: 1.0 },
    from: 0, to: 1,
  });

  // ── Tagline ──
  const tagEnter = spring({ frame: Math.max(0, frame - 90), fps, config: SPRINGS.entry, from: 0, to: 1 });

  // ── URL ──
  const urlEnter = spring({ frame: Math.max(0, frame - 110), fps, config: SPRINGS.entry, from: 0, to: 1 });

  // ── Final fade to black ──
  const finalFade = interpolate(frame, [160, 218], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const wordOp   = interpolate(wordEnter, [0, 0.4, 1], [0, 1, 1]) * (1 - finalFade);
  const wordY    = interpolate(wordEnter, [0, 1], [40, 0]);
  const wordLs   = interpolate(wordEnter, [0, 1], [22, 0]);
  const wordSc   = interpolate(wordEnter, [0, 1], [0.9, 1]);
  const tagOp    = interpolate(tagEnter,  [0, 0.4, 1], [0, 1, 1]) * (1 - finalFade);
  const tagY     = interpolate(tagEnter,  [0, 1], [20, 0]);
  const urlOp    = interpolate(urlEnter,  [0, 0.4, 1], [0, 1, 1]) * (1 - finalFade);
  const urlY     = interpolate(urlEnter,  [0, 1], [16, 0]);

  return (
    <AbsoluteFill
      style={{
        zIndex: 10,
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "column",
        gap: 0,
      }}
    >
      <CameraLayer sceneDuration={SEQ.s7.dur} exitFrame={EXIT}>
        {/* Wordmark + underline */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <CameraMotionBlur shutterAngle={140} samples={10}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 18,
                opacity: wordOp,
                transform: `translateY(${wordY}px) scale(${wordSc})`,
                willChange: "transform, opacity",
              }}
            >
              <div
                style={{
                  fontFamily: SERIF,
                  fontSize: 160,
                  fontWeight: 400,
                  color: BRAND.cream,
                  letterSpacing: `${wordLs}px`,
                  lineHeight: 1,
                  textShadow: "0 0 40px rgba(245,166,35,0.15), 0 2px 80px rgba(0,0,0,0.5)",
                }}
              >
                verova
              </div>
              <AccentUnderline progress={lineDraw} opacity={wordOp} />
            </div>
          </CameraMotionBlur>

          {/* Tagline */}
          <div
            style={{
              fontFamily: SANS,
              fontSize: 28,
              fontWeight: 400,
              color: BRAND.cream,
              opacity: tagOp * 0.7,
              transform: `translateY(${tagY + 380}px)`,
              letterSpacing: "0.3px",
              textAlign: "center",
              position: "absolute",
              textShadow: "0 0 40px rgba(245,166,35,0.1)",
            }}
          >
            Your voice. Perfectly written.
          </div>

          {/* verova.co */}
          <div
            style={{
              fontFamily: SANS,
              fontSize: 24,
              fontWeight: 400,
              color: BRAND.accent,
              opacity: urlOp,
              transform: `translateY(${urlY + 460}px)`,
              letterSpacing: "2.5px",
              position: "absolute",
              textShadow: "0 0 40px rgba(245,166,35,0.3)",
            }}
          >
            verova.co
          </div>
        </div>
      </CameraLayer>

      {/* Final fade overlay — outside CameraLayer so it covers everything cleanly */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: BRAND.bg,
          opacity: finalFade,
          pointerEvents: "none",
          zIndex: 999,
        }}
      />
    </AbsoluteFill>
  );
};
