/**
 * Scene 4 — Document generates in the right panel.
 * Seq: global 820–1220. Local frame 0 = global 820.
 *
 * Timeline (local):
 *   0    → Full AppShell enters — both panels visible
 *   15   → "Verova writes." text springs in
 *   35   → Document lines begin typing in — 4 frames per line
 *   300  → Shell + text fade (exit; Scene 5 overlaps)
 */

import React from "react";
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  spring,
  interpolate,
} from "remotion";
import { BRAND, SPRINGS, SEQ } from "../constants";
import { SERIF } from "../fonts";
import { VerovaAppShell } from "../components/VerovaAppShell";
import { VerovaBubble, UserBubble } from "../components/ChatBubble";
import { DocumentPanel } from "../components/DocumentPanel";
import { CameraLayer } from "../components/CameraLayer";

// Static chat history shown in left panel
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
    <VerovaBubble text="so what's the move — you want to go back to the running essay?" />
    <UserBubble text="Yep." />
    <VerovaBubble text="cool — so you want to improve that running essay we already worked on." />
    <VerovaBubble text="generating your essay now..." />
  </div>
);

export const Scene4Document: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const EXIT = 300;

  // ── Shell enter ──
  const shellEnter = spring({ frame, fps, config: SPRINGS.heavy, from: 0, to: 1 });
  const shellExit  = spring({ frame: Math.max(0, frame - EXIT), fps, config: SPRINGS.exit, from: 0, to: 1 });

  const shellY     = interpolate(shellEnter, [0, 1], [60, 0]) + interpolate(shellExit, [0, 1], [0, -50]);
  const shellScale = interpolate(shellEnter, [0, 1], [0.92, 1]) * interpolate(shellExit, [0, 1], [1, 0.9]);
  const shellOp    = interpolate(shellEnter, [0, 0.3, 1], [0, 1, 1]) * interpolate(shellExit, [0, 0.55, 1], [1, 0, 0]);

  // ── "Verova writes." text ──
  const textEnter = spring({ frame: Math.max(0, frame - 15), fps, config: SPRINGS.entry, from: 0, to: 1 });
  const textExit  = spring({ frame: Math.max(0, frame - EXIT), fps, config: SPRINGS.exit, from: 0, to: 1 });
  const textOp    = interpolate(textEnter, [0, 0.4, 1], [0, 1, 1]) * interpolate(textExit, [0, 0.5, 1], [1, 0, 0]);
  const textY     = interpolate(textEnter, [0, 1], [22, 0]);
  const textLs    = interpolate(textEnter, [0, 1], [12, 0.5]);

  // ── Typing frame ──
  const typingFrame = frame - 35;

  return (
    <AbsoluteFill style={{ zIndex: 10, alignItems: "center", justifyContent: "center" }}>
      <CameraLayer sceneDuration={SEQ.s4.dur} exitFrame={EXIT}>
        {/* "Verova writes." */}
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
              lineHeight: 1,
              textShadow: "0 0 40px rgba(245,166,35,0.15), 0 2px 60px rgba(0,0,0,0.5)",
            }}
          >
            Verova writes.
          </div>
        </div>

        {/* AppShell */}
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
                typingFrame={typingFrame}
                framesPerLine={4}
              />
            }
            outerStyle={{
              transform: `translateY(${shellY}px) scale(${shellScale})`,
              opacity: shellOp,
            }}
          />
        </div>
      </CameraLayer>
    </AbsoluteFill>
  );
};
