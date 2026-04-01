/**
 * Scene 6 — Refine prompt types into a large standalone bar.
 * Seq: global 1420–1680. Local frame 0 = global 1420.
 *
 * Timeline (local):
 *   0    → AppShell enters at reduced opacity (background)
 *   12   → "One prompt. Refined." text springs in
 *   20   → Large standalone refine bar springs in (756px = 70% of 1080)
 *   20→80→ Characters type in one by one
 *   85   → Apply button springs in
 *   100  → Brief document flash
 *   200  → All fade (exit; Scene 7 overlaps)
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

const REFINE_FULL = "make it sound more confident";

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
    <VerovaBubble text="here's your updated draft. 7/10 — solid start." />
    <UserBubble text="can you refine it?" />
    <VerovaBubble text="sure — use the refine bar to tell me how." />
  </div>
);

export const Scene6Refine: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const EXIT = 200;

  // ── Shell entry (dimmed background) ──
  const shellEnter = spring({ frame, fps, config: SPRINGS.entrySmooth, from: 0, to: 1 });
  const shellExit  = spring({ frame: Math.max(0, frame - EXIT), fps, config: SPRINGS.exit, from: 0, to: 1 });

  const shellY  = interpolate(shellEnter, [0, 1], [30, 0]) + interpolate(shellExit, [0, 1], [0, -40]);
  const shellOp = interpolate(shellEnter, [0, 0.3, 1], [0, 0.35, 0.35]) * interpolate(shellExit, [0, 0.5, 1], [1, 0, 0]);

  // ── "One prompt. Refined." text ──
  const textEnter = spring({ frame: Math.max(0, frame - 12), fps, config: SPRINGS.entry, from: 0, to: 1 });
  const textExit  = spring({ frame: Math.max(0, frame - EXIT), fps, config: SPRINGS.exit, from: 0, to: 1 });
  const textOp    = interpolate(textEnter, [0, 0.4, 1], [0, 1, 1]) * interpolate(textExit, [0, 0.5, 1], [1, 0, 0]);
  const textY     = interpolate(textEnter, [0, 1], [22, 0]);
  const textLs    = interpolate(textEnter, [0, 1], [12, 0.5]);

  // ── Big standalone refine bar entry ──
  const barEnter = spring({ frame: Math.max(0, frame - 20), fps, config: SPRINGS.bounce, from: 0, to: 1 });
  const barExit  = spring({ frame: Math.max(0, frame - EXIT), fps, config: SPRINGS.exit, from: 0, to: 1 });
  const barOp    = interpolate(barEnter, [0, 0.4, 1], [0, 1, 1]) * interpolate(barExit, [0, 0.5, 1], [1, 0, 0]);
  const barY     = interpolate(barEnter, [0, 1], [40, 0]) + interpolate(barExit, [0, 1], [0, -20]);
  const barScale = interpolate(barEnter, [0, 1], [0.9, 1]) * interpolate(barExit, [0, 1], [1, 0.95]);

  // ── Typing: 20→80 frames ──
  const charCount = Math.floor(
    interpolate(frame, [20, 80], [0, REFINE_FULL.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );
  const typedText = REFINE_FULL.substring(0, charCount);

  // ── Apply button appears at frame 85 ──
  const applyEnter = spring({ frame: Math.max(0, frame - 85), fps, config: SPRINGS.bounce, from: 0, to: 1 });
  const applyOp    = interpolate(applyEnter, [0, 0.4, 1], [0, 1, 1]) * interpolate(barExit, [0, 0.5, 1], [1, 0, 0]);
  const applyScale = interpolate(applyEnter, [0, 1], [0.7, 1]);

  // ── Document flash ──
  const flashOpacity = interpolate(frame, [100, 116, 130, 145], [0, 0.9, 0.9, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ zIndex: 10, alignItems: "center", justifyContent: "center" }}>
      <CameraLayer sceneDuration={SEQ.s6.dur} exitFrame={EXIT}>
        {/* AppShell — dimmed background */}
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
                flashOpacity={flashOpacity}
              />
            }
            outerStyle={{
              transform: `translateY(${shellY}px)`,
              opacity: shellOp,
            }}
          />
        </div>

        {/* "One prompt. Refined." */}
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
            One prompt.
            <br />
            <span style={{ color: BRAND.accent, textShadow: "0 0 40px rgba(245,166,35,0.35)" }}>Refined.</span>
          </div>
        </div>

        {/* Large standalone refine bar — 756px (70% of 1080) */}
        <CameraMotionBlur shutterAngle={100} samples={8}>
          <div
            style={{
              position: "absolute",
              bottom: 380,
              left: "50%",
              transform: `translateX(-50%) translateY(${barY}px) scale(${barScale})`,
              opacity: barOp,
              width: 756,
            }}
          >
            <div
              style={{
                width: "100%",
                height: 68,
                borderRadius: 16,
                backgroundColor: "rgba(17,17,24,0.95)",
                border: `1.5px solid ${BRAND.accent}55`,
                boxShadow: `0 0 40px rgba(245,166,35,0.15), 0 8px 32px rgba(0,0,0,0.6)`,
                display: "flex",
                alignItems: "center",
                paddingLeft: 20,
                paddingRight: 20,
                gap: 14,
              }}
            >
              {/* Sparkle */}
              <span
                style={{
                  fontFamily: SANS,
                  fontSize: 22,
                  color: BRAND.accent,
                  opacity: 0.8,
                  flexShrink: 0,
                }}
              >
                ✦
              </span>

              {/* Typed text */}
              <span
                style={{
                  fontFamily: SANS,
                  fontSize: 20,
                  fontWeight: 400,
                  color: BRAND.cream,
                  flex: 1,
                  letterSpacing: "0.1px",
                }}
              >
                {typedText}
                <span
                  style={{
                    borderRight: `2px solid ${BRAND.accent}`,
                    marginLeft: 2,
                    opacity: charCount < REFINE_FULL.length ? 1 : 0,
                  }}
                />
              </span>

              {/* Apply button */}
              <div
                style={{
                  flexShrink: 0,
                  opacity: applyOp,
                  transform: `scale(${applyScale})`,
                }}
              >
                <div
                  style={{
                    paddingLeft: 20,
                    paddingRight: 20,
                    paddingTop: 10,
                    paddingBottom: 10,
                    borderRadius: 10,
                    backgroundColor: BRAND.accent,
                    boxShadow: `0 2px 16px ${BRAND.accent}66`,
                  }}
                >
                  <span
                    style={{
                      fontFamily: SANS,
                      fontSize: 15,
                      fontWeight: 700,
                      color: BRAND.bg,
                    }}
                  >
                    Apply
                  </span>
                </div>
              </div>
            </div>
          </div>
        </CameraMotionBlur>
      </CameraLayer>
    </AbsoluteFill>
  );
};
