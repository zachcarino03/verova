/**
 * VerovaAd — root composition.
 *
 * All scenes are pure React/CSS — no video file needed.
 * Background is always #0a0a0f. Scenes overlap by 40–60 frames
 * and each handles its own enter/exit, so there are zero hard cuts.
 *
 * Subtle ambient background layer drifts at 0.3× speed throughout,
 * adding depth independent of scene content (parallax feel).
 */

import React from "react";
import {
  AbsoluteFill,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { BRAND, SEQ } from "./constants";
import { Scene1Hook } from "./scenes/Scene1Hook";
import { Scene2Dashboard } from "./scenes/Scene2Dashboard";
import { Scene3Voice } from "./scenes/Scene3Voice";
import { Scene4Document } from "./scenes/Scene4Document";
import { Scene5VerovasTake } from "./scenes/Scene5VerovasTake";
import { Scene6Refine } from "./scenes/Scene6Refine";
import { Scene7Outro } from "./scenes/Scene7Outro";

const AmbientBg: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const driftX = Math.sin((frame / fps) * Math.PI * 2 * 0.022) * 120;
  const driftY = Math.cos((frame / fps) * Math.PI * 2 * 0.016) * 160;

  return (
    <div
      style={{
        position: "absolute",
        inset: -300,
        transform: `translate(${driftX * 0.3}px, ${driftY * 0.3}px)`,
        pointerEvents: "none",
        zIndex: 0,
      }}
    >
      {/* Amber glow — drifts upper area */}
      <div
        style={{
          position: "absolute",
          width: 1000,
          height: 1000,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${BRAND.accent}0c 0%, transparent 60%)`,
          top: "5%",
          left: "12%",
        }}
      />
      {/* Cream glow — drifts lower area */}
      <div
        style={{
          position: "absolute",
          width: 800,
          height: 800,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${BRAND.cream}08 0%, transparent 60%)`,
          bottom: "8%",
          right: "5%",
        }}
      />
      {/* Accent orb — center-left mid area */}
      <div
        style={{
          position: "absolute",
          width: 600,
          height: 600,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${BRAND.accent}07 0%, transparent 65%)`,
          top: "40%",
          left: "-10%",
        }}
      />
    </div>
  );
};

export const VerovaAd: React.FC = () => {
  return (
    <AbsoluteFill
      style={{ backgroundColor: BRAND.bg, overflow: "hidden" }}
    >
      <AmbientBg />

      <Sequence from={SEQ.s1.from} durationInFrames={SEQ.s1.dur}>
        <Scene1Hook />
      </Sequence>

      <Sequence from={SEQ.s2.from} durationInFrames={SEQ.s2.dur}>
        <Scene2Dashboard />
      </Sequence>

      <Sequence from={SEQ.s3.from} durationInFrames={SEQ.s3.dur}>
        <Scene3Voice />
      </Sequence>

      <Sequence from={SEQ.s4.from} durationInFrames={SEQ.s4.dur}>
        <Scene4Document />
      </Sequence>

      <Sequence from={SEQ.s5.from} durationInFrames={SEQ.s5.dur}>
        <Scene5VerovasTake />
      </Sequence>

      <Sequence from={SEQ.s6.from} durationInFrames={SEQ.s6.dur}>
        <Scene6Refine />
      </Sequence>

      <Sequence from={SEQ.s7.from} durationInFrames={SEQ.s7.dur}>
        <Scene7Outro />
      </Sequence>
    </AbsoluteFill>
  );
};
