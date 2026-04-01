/**
 * CameraLayer — reusable camera push-in / Ken Burns / exit push wrapper.
 *
 * Wraps scene content and applies three camera-motion effects:
 *   1. Entry push-in:  scale 0.92 → 1.0 via spring — "camera moving in"
 *   2. Ken Burns:      slow continuous 1.0 → 1.04 via interpolate — mid-scene energy
 *   3. Exit push:      quick 1.0 → 1.06 via spring — "cut push" feel
 *
 * Usage:
 *   <CameraLayer sceneDuration={SEQ.s1.dur} exitFrame={EXIT}>
 *     {scene content}
 *   </CameraLayer>
 *
 * Uses useCurrentFrame() internally — place inside a <Sequence> for
 * correct local-frame scoping.
 */

import React from "react";
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { SPRINGS } from "../constants";

interface CameraLayerProps {
  /** Total frames this scene's Sequence runs for (for Ken Burns end point). */
  sceneDuration: number;
  /** Local frame at which the exit push begins. */
  exitFrame: number;
  children: React.ReactNode;
}

export const CameraLayer: React.FC<CameraLayerProps> = ({
  sceneDuration,
  exitFrame,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // ── 1. Entry push-in: 0.92 → 1.0 ───────────────────────────────────────────
  const enterSpring = spring({ frame, fps, config: SPRINGS.entry, from: 0, to: 1 });
  const entryScale = interpolate(enterSpring, [0, 1], [0.92, 1.0]);

  // ── 2. Ken Burns: slow 1.0 → 1.04 over the scene ───────────────────────────
  const kenBurns = interpolate(frame, [0, sceneDuration], [1.0, 1.04], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // ── 3. Exit push: 1.0 → 1.06 ────────────────────────────────────────────────
  const exitSpring = spring({
    frame: Math.max(0, frame - exitFrame),
    fps,
    config: SPRINGS.camExit,
    from: 0,
    to: 1,
  });
  const exitScale = interpolate(exitSpring, [0, 1], [1.0, 1.06]);

  const totalScale = entryScale * kenBurns * exitScale;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `scale(${totalScale})`,
        transformOrigin: "center center",
        willChange: "transform",
      }}
    >
      {children}
    </div>
  );
};
