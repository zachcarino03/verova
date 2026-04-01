/**
 * Two chat bubble variants matching the real Verova UI.
 *
 * VerovaBubble — no background, 2px left border in accent at 30% opacity,
 *               left-side orange dot, DM Sans 13px, cream at 80% opacity.
 *
 * UserBubble   — #1e1e2e bg, rounded-2xl, right-aligned, DM Sans 13px cream.
 */

import React from "react";
import { BRAND } from "../constants";
import { SANS } from "../fonts";

interface BubbleProps {
  text: string;
  style?: React.CSSProperties;
}

export const VerovaBubble: React.FC<BubbleProps> = ({ text, style }) => (
  <div
    style={{
      display: "flex",
      alignItems: "flex-start",
      gap: 8,
      paddingRight: 12,
      ...style,
    }}
  >
    {/* Orange left-dot indicator */}
    <div
      style={{
        width: 6,
        height: 6,
        borderRadius: "50%",
        backgroundColor: BRAND.accent,
        marginTop: 5,
        opacity: 0.7,
        flexShrink: 0,
      }}
    />
    <div
      style={{
        borderLeft: `2px solid rgba(245,166,35,0.3)`,
        paddingLeft: 10,
        paddingTop: 2,
        paddingBottom: 2,
      }}
    >
      <p
        style={{
          fontFamily: SANS,
          fontSize: 13,
          fontWeight: 400,
          color: `rgba(240,236,228,0.8)`,
          lineHeight: 1.55,
          margin: 0,
        }}
      >
        {text}
      </p>
    </div>
  </div>
);

export const UserBubble: React.FC<BubbleProps> = ({ text, style }) => (
  <div
    style={{
      display: "flex",
      justifyContent: "flex-end",
      paddingLeft: 24,
      ...style,
    }}
  >
    <div
      style={{
        backgroundColor: BRAND.bubbleBg,
        borderRadius: 14,
        paddingLeft: 13,
        paddingRight: 13,
        paddingTop: 8,
        paddingBottom: 8,
        maxWidth: "62%",
        border: `1px solid rgba(255,255,255,0.06)`,
      }}
    >
      <p
        style={{
          fontFamily: SANS,
          fontSize: 13,
          fontWeight: 400,
          color: BRAND.cream,
          lineHeight: 1.5,
          margin: 0,
        }}
      >
        {text}
      </p>
    </div>
  </div>
);
