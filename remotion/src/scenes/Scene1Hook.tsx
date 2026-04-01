/**
 * Scene 1 — Hook.
 * Seq: global 0–360. Local frame === global frame.
 *
 * Timeline (local):
 *   0    → "verova" wordmark fades in top-left + subtitle
 *   8    → "Stop writing." slams up — 120px Instrument Serif
 *   26   → "Start talking." slams up — 140px #f5a623
 *   200  → Both lines scale down to 0.82 + fade to 0 (overlap with Scene 2)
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

interface SlamLineProps {
  text: string;
  color: string;
  delay: number;
  exitFrame: number;
  fontSize?: number;
}

const SlamLine: React.FC<SlamLineProps> = ({
  text,
  color,
  delay,
  exitFrame,
  fontSize = 120,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({ frame: Math.max(0, frame - delay), fps, config: SPRINGS.slam, from: 0, to: 1 });
  const exit  = spring({ frame: Math.max(0, frame - exitFrame), fps, config: SPRINGS.exit, from: 0, to: 1 });

  const y        = interpolate(enter, [0, 1], [150, 0]) + interpolate(exit, [0, 1], [0, -40]);
  const scale    = interpolate(enter, [0, 1], [0.86, 1]) * interpolate(exit, [0, 1], [1, 0.82]);
  const opacity  = interpolate(enter, [0, 0.12, 1], [0, 1, 1]) * interpolate(exit, [0, 0.55, 1], [1, 0, 0]);
  const ls       = interpolate(enter, [0, 1], [18, 0.5]);

  return (
    <CameraMotionBlur shutterAngle={170} samples={11}>
      <div
        style={{
          fontFamily: SERIF,
          fontSize,
          fontWeight: 400,
          color,
          letterSpacing: `${ls}px`,
          lineHeight: 1.0,
          opacity,
          transform: `translateY(${y}px) scale(${scale})`,
          textAlign: "center",
          willChange: "transform, opacity",
          textShadow: color === BRAND.accent
            ? "0 0 40px rgba(245,166,35,0.35), 0 2px 60px rgba(0,0,0,0.5)"
            : "0 0 40px rgba(245,166,35,0.15), 0 2px 60px rgba(0,0,0,0.5)",
        }}
      >
        {text}
      </div>
    </CameraMotionBlur>
  );
};

export const Scene1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const EXIT = 200;

  // ── Small wordmark top-left ──
  const logoEnter = spring({ frame, fps, config: SPRINGS.entrySmooth, from: 0, to: 1 });
  const logoExit  = spring({ frame: Math.max(0, frame - EXIT), fps, config: SPRINGS.exit, from: 0, to: 1 });
  const logoOpacity = interpolate(logoEnter, [0, 0.6, 1], [0, 1, 1]) * interpolate(logoExit, [0, 0.5, 1], [1, 0, 0]);
  const logoY       = interpolate(logoEnter, [0, 1], [14, 0]);

  return (
    <AbsoluteFill style={{ zIndex: 10 }}>
      <CameraLayer sceneDuration={SEQ.s1.dur} exitFrame={EXIT}>
        {/* Wordmark top-left */}
        <div
          style={{
            position: "absolute",
            top: 108,
            left: 60,
            opacity: logoOpacity,
            transform: `translateY(${logoY}px)`,
            display: "flex",
            flexDirection: "column",
            gap: 3,
          }}
        >
          <span style={{ fontFamily: SERIF, fontSize: 22, color: BRAND.cream, letterSpacing: "0.5px", textShadow: "0 0 40px rgba(245,166,35,0.15)" }}>
            verova
          </span>
          <span style={{ fontFamily: SANS, fontSize: 11, color: BRAND.muted, letterSpacing: "0.3px" }}>
            your writing partner
          </span>
        </div>

        {/* Center text block — fills top 60% of frame */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "60%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 16,
            paddingLeft: 60,
            paddingRight: 60,
          }}
        >
          <SlamLine text="Stop writing."  color={BRAND.cream}  delay={8}  exitFrame={EXIT} fontSize={120} />
          <SlamLine text="Start talking." color={BRAND.accent} delay={26} exitFrame={EXIT} fontSize={140} />
        </div>
      </CameraLayer>
    </AbsoluteFill>
  );
};
