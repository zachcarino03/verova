/**
 * Scene 3 — Voice recording in the app shell.
 * Seq: global 520–920. Local frame 0 = global 520.
 *
 * Timeline (local):
 *   0    → AppShell floats up from below (heavy spring) — right panel hidden
 *   15   → "Just talk." text fades in above
 *   20   → Verova bubble #1 springs in
 *   30   → User bubble springs in
 *   40   → Verova bubble #2 springs in
 *   60   → VoicePill springs up from bottom of chat panel
 *   300  → Shell + text fade/scale down (exit; Scene 4 overlaps)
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
import { SERIF } from "../fonts";
import { VerovaAppShell } from "../components/VerovaAppShell";
import { VerovaBubble, UserBubble } from "../components/ChatBubble";
import { VoicePill } from "../components/VoicePill";
import { CameraLayer } from "../components/CameraLayer";

// ── Animated chat content for the left panel ──────────────────────────────────
const ChatContent: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const makeBubbleStyle = (delay: number): React.CSSProperties => {
    const enter = spring({
      frame: Math.max(0, frame - delay),
      fps,
      config: SPRINGS.entry,
      from: 0,
      to: 1,
    });
    return {
      opacity: interpolate(enter, [0, 0.4, 1], [0, 1, 1]),
      transform: `translateY(${interpolate(enter, [0, 1], [20, 0])}px)`,
    };
  };

  const pillEnter = spring({ frame: Math.max(0, frame - 60), fps, config: SPRINGS.bounce, from: 0, to: 1 });
  const pillStyle: React.CSSProperties = {
    opacity: interpolate(pillEnter, [0, 0.4, 1], [0, 1, 1]),
    transform: `translateY(${interpolate(pillEnter, [0, 1], [16, 0])}px)`,
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        height: "100%",
        paddingLeft: 14,
        paddingRight: 12,
        paddingTop: 14,
        paddingBottom: 12,
        gap: 12,
      }}
    >
      <div style={makeBubbleStyle(20)}>
        <VerovaBubble text="so what's the move — you want to go back to the running essay?" />
      </div>
      <div style={makeBubbleStyle(30)}>
        <UserBubble text="Yep." />
      </div>
      <div style={makeBubbleStyle(40)}>
        <VerovaBubble text="cool — so you want to improve that running essay we already worked on." />
      </div>

      {/* VoicePill */}
      <div style={pillStyle}>
        <VoicePill />
      </div>
    </div>
  );
};

// ── Scene 3 ───────────────────────────────────────────────────────────────────
export const Scene3Voice: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const EXIT = 300;

  // ── Shell entry ──
  const shellEnter = spring({ frame, fps, config: SPRINGS.heavy, from: 0, to: 1 });
  const shellExit  = spring({ frame: Math.max(0, frame - EXIT), fps, config: SPRINGS.exit, from: 0, to: 1 });

  const shellY     = interpolate(shellEnter, [0, 1], [160, 0]) + interpolate(shellExit, [0, 1], [0, -60]);
  const shellScale = interpolate(shellEnter, [0, 1], [0.85, 1]) * interpolate(shellExit, [0, 1], [1, 0.9]);
  const shellOp    = interpolate(shellEnter, [0, 0.3, 1], [0, 1, 1]) * interpolate(shellExit, [0, 0.55, 1], [1, 0, 0]);

  // ── "Just talk." text ──
  const textEnter = spring({ frame: Math.max(0, frame - 15), fps, config: SPRINGS.entry, from: 0, to: 1 });
  const textExit  = spring({ frame: Math.max(0, frame - EXIT), fps, config: SPRINGS.exit, from: 0, to: 1 });
  const textOp    = interpolate(textEnter, [0, 0.4, 1], [0, 1, 1]) * interpolate(textExit, [0, 0.5, 1], [1, 0, 0]);
  const textY     = interpolate(textEnter, [0, 1], [24, 0]) + interpolate(textExit, [0, 1], [0, -20]);
  const textLs    = interpolate(textEnter, [0, 1], [12, 0.5]);

  return (
    <AbsoluteFill style={{ zIndex: 10, alignItems: "center", justifyContent: "center" }}>
      <CameraLayer sceneDuration={SEQ.s3.dur} exitFrame={EXIT}>
        {/* "Just talk." — sits above the shell */}
        <div
          style={{
            position: "absolute",
            top: 156,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              fontFamily: SERIF,
              fontSize: 80,
              fontWeight: 400,
              color: BRAND.cream,
              opacity: textOp,
              transform: `translateY(${textY}px)`,
              letterSpacing: `${textLs}px`,
              textShadow: "0 0 40px rgba(245,166,35,0.15), 0 2px 60px rgba(0,0,0,0.5)",
            }}
          >
            Just talk.
          </div>
        </div>

        {/* App shell */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <CameraMotionBlur shutterAngle={80} samples={7}>
            <VerovaAppShell
              showDocument={false}
              chatContent={<ChatContent />}
              outerStyle={{
                transform: `translateY(${shellY}px) scale(${shellScale})`,
                opacity: shellOp,
              }}
            />
          </CameraMotionBlur>
        </div>
      </CameraLayer>
    </AbsoluteFill>
  );
};
