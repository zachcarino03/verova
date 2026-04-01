/**
 * Scene 5 — Verova's Take scrolls into view.
 * Seq: global 1120–1520. Local frame 0 = global 1120.
 *
 * Timeline (local):
 *   0    → AppShell enters at 50% opacity (background)
 *   12   → "It thinks like an editor." text springs in
 *   30   → Document scrolls up — reveals VEROVA'S TAKE
 *   50   → Big "7/10" score overlay springs in at 200px — #f5a623
 *   60   → Score counts from 0 → 7
 *   300  → Shell + text fade (exit; Scene 6 overlaps)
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
import { VerovaAppShell } from "../components/VerovaAppShell";
import { VerovaBubble, UserBubble } from "../components/ChatBubble";
import { DocumentPanel } from "../components/DocumentPanel";
import { CameraLayer } from "../components/CameraLayer";

const StaticChat: React.FC = () => (
  <div
    style={{
      display: "flex",
      flexDirection: "column",
      justifyContent: "flex-end",
      height: "100%",
      paddingLeft: 14,
      paddingRight: 12,
      paddingTop: 14,
      paddingBottom: 14,
      gap: 12,
    }}
  >
    <VerovaBubble text="improving that running essay we already worked on." />
    <VerovaBubble text="here's your updated draft + my feedback on it." />
    <UserBubble text="show me the take" />
  </div>
);

export const Scene5VerovasTake: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const EXIT = 300;

  // ── Shell entry (dimmed — sits behind overlay) ──
  const shellEnter = spring({ frame, fps, config: SPRINGS.entrySmooth, from: 0, to: 1 });
  const shellExit  = spring({ frame: Math.max(0, frame - EXIT), fps, config: SPRINGS.exit, from: 0, to: 1 });

  const shellY     = interpolate(shellEnter, [0, 1], [40, 0]) + interpolate(shellExit, [0, 1], [0, -40]);
  const shellOp    = interpolate(shellEnter, [0, 0.3, 1], [0, 0.45, 0.45]) * interpolate(shellExit, [0, 0.5, 1], [1, 0, 0]);

  // ── "It thinks like an editor." text ──
  const textEnter = spring({ frame: Math.max(0, frame - 12), fps, config: SPRINGS.entry, from: 0, to: 1 });
  const textExit  = spring({ frame: Math.max(0, frame - EXIT), fps, config: SPRINGS.exit, from: 0, to: 1 });
  const textOp    = interpolate(textEnter, [0, 0.4, 1], [0, 1, 1]) * interpolate(textExit, [0, 0.5, 1], [1, 0, 0]);
  const textY     = interpolate(textEnter, [0, 1], [22, 0]);
  const textLs    = interpolate(textEnter, [0, 1], [12, 0.5]);

  // ── Document scroll ──
  const scrollSpring = spring({
    frame: Math.max(0, frame - 30),
    fps,
    config: SPRINGS.wipe,
    from: 0,
    to: 1,
  });
  const scrollY = interpolate(scrollSpring, [0, 1], [0, 270]);

  // ── Big score overlay ──
  const scoreOverlayEnter = spring({
    frame: Math.max(0, frame - 50),
    fps,
    config: SPRINGS.slam,
    from: 0,
    to: 1,
  });
  const scoreOverlayOp    = interpolate(scoreOverlayEnter, [0, 0.3, 1], [0, 1, 1]) * interpolate(shellExit, [0, 0.5, 1], [1, 0, 0]);
  const scoreOverlayY     = interpolate(scoreOverlayEnter, [0, 1], [60, 0]);
  const scoreOverlayScale = interpolate(scoreOverlayEnter, [0, 1], [0.8, 1]);

  // ── Score count-up ──
  const scoreSpring = spring({
    frame: Math.max(0, frame - 60),
    fps,
    config: SPRINGS.heavy,
    from: 0,
    to: 1,
  });
  const score = Math.round(interpolate(scoreSpring, [0, 1], [0, 7]));

  // ── Bullet reveals (for DocumentPanel background) ──
  const workingCount = Math.min(3, Math.floor(Math.max(0, frame - 80) / 14) + 1);
  const strengthenCount = Math.min(3, Math.floor(Math.max(0, frame - 120) / 14) + 1);

  return (
    <AbsoluteFill style={{ zIndex: 10, alignItems: "center", justifyContent: "center" }}>
      <CameraLayer sceneDuration={SEQ.s5.dur} exitFrame={EXIT}>
        {/* AppShell — dimmed in background */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <VerovaAppShell
            showDocument
            activeTab="Essay"
            chatContent={<StaticChat />}
            documentContent={
              <DocumentPanel
                typingFrame={-1}
                scrollY={scrollY}
                showFeedback
                score={score}
                workingCount={workingCount}
                strengthenCount={strengthenCount}
              />
            }
            outerStyle={{
              transform: `translateY(${shellY}px)`,
              opacity: shellOp,
            }}
          />
        </div>

        {/* "It thinks like an editor." — top label */}
        <div
          style={{
            position: "absolute",
            top: 156,
            left: 60,
            opacity: textOp,
            transform: `translateY(${textY}px)`,
          }}
        >
          <div
            style={{
              fontFamily: SERIF,
              fontSize: 80,
              fontWeight: 400,
              color: BRAND.cream,
              letterSpacing: `${textLs}px`,
              lineHeight: 1.05,
              textShadow: "0 0 40px rgba(245,166,35,0.15), 0 2px 60px rgba(0,0,0,0.5)",
            }}
          >
            It thinks like
            <br />
            an editor.
          </div>
        </div>

        {/* Big standalone score overlay */}
        <CameraMotionBlur shutterAngle={130} samples={9}>
          <div
            style={{
              position: "absolute",
              bottom: 340,
              left: 0,
              right: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              opacity: scoreOverlayOp,
              transform: `translateY(${scoreOverlayY}px) scale(${scoreOverlayScale})`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: 8,
              }}
            >
              <span
                style={{
                  fontFamily: SERIF,
                  fontSize: 200,
                  fontWeight: 400,
                  color: BRAND.accent,
                  lineHeight: 1,
                  textShadow: "0 0 80px rgba(245,166,35,0.4), 0 0 160px rgba(245,166,35,0.15)",
                }}
              >
                {score}
              </span>
              <span
                style={{
                  fontFamily: SANS,
                  fontSize: 48,
                  fontWeight: 400,
                  color: BRAND.muted,
                  paddingBottom: 24,
                }}
              >
                / 10
              </span>
            </div>
            <span
              style={{
                fontFamily: SANS,
                fontSize: 18,
                fontWeight: 600,
                color: BRAND.accent,
                letterSpacing: "4px",
                textTransform: "uppercase",
                opacity: 0.7,
                marginTop: -8,
              }}
            >
              Verova's Take
            </span>
          </div>
        </CameraMotionBlur>
      </CameraLayer>
    </AbsoluteFill>
  );
};
