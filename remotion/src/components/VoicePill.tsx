/**
 * VoicePill — bottom of the chat panel when Verova is listening.
 * ".... listening..." with 4 staggered pulsing dots + a stop button.
 *
 * Uses useCurrentFrame() internally for the dot pulse animation.
 */

import React from "react";
import { useCurrentFrame, useVideoConfig, interpolate } from "remotion";
import { BRAND } from "../constants";
import { SANS } from "../fonts";

export const VoicePill: React.FC<{ style?: React.CSSProperties }> = ({
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Four dots, each with a staggered sin phase — creates a "wave" effect
  const dotOpacities = [0, 0.45, 0.9, 1.35].map((phase) =>
    interpolate(
      Math.sin((frame / fps) * Math.PI * 2 * 2.5 + phase),
      [-1, 1],
      [0.12, 1]
    )
  );

  // Breathing scale on the whole pill
  const breathe =
    1 + Math.sin((frame / fps) * Math.PI * 2 * 1.1) * 0.018;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        backgroundColor: `${BRAND.cardBg}`,
        border: `1px solid rgba(245,166,35,0.35)`,
        borderRadius: 28,
        paddingLeft: 18,
        paddingRight: 14,
        paddingTop: 11,
        paddingBottom: 11,
        transform: `scale(${breathe})`,
        transformOrigin: "left center",
        boxShadow: `0 0 32px rgba(245,166,35,0.22), 0 0 8px rgba(245,166,35,0.1)`,
        ...style,
      }}
    >
      {/* Animated dots */}
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        {dotOpacities.map((op, i) => (
          <div
            key={i}
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              backgroundColor: BRAND.accent,
              opacity: op,
            }}
          />
        ))}
      </div>

      {/* Label */}
      <span
        style={{
          fontFamily: SANS,
          fontSize: 12,
          fontWeight: 500,
          color: BRAND.accent,
          letterSpacing: "0.2px",
          flex: 1,
        }}
      >
        listening...
      </span>

      {/* Stop button — filled circle */}
      <div
        style={{
          width: 22,
          height: 22,
          borderRadius: "50%",
          backgroundColor: BRAND.accent,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 2px 8px ${BRAND.accent}55`,
        }}
      >
        {/* Stop square icon */}
        <div
          style={{
            width: 8,
            height: 8,
            borderRadius: 2,
            backgroundColor: BRAND.bg,
          }}
        />
      </div>
    </div>
  );
};
