/**
 * ProjectCard — dashboard card replicating the real Verova project list.
 *
 * Structure:
 *   - Title: DM Sans semibold, cream
 *   - "in progress" badge: #f5a623 bg, dark text
 *   - Preview text: 2 lines, muted
 *   - Footer: type tag + "Xd ago", muted small
 */

import React from "react";
import { BRAND } from "../constants";
import { SANS } from "../fonts";

interface ProjectCardProps {
  title: string;
  preview: string;
  docType: string;
  timeAgo: string;
  style?: React.CSSProperties;
  width?: number;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({
  title,
  preview,
  docType,
  timeAgo,
  style,
  width = 880,
}) => (
  <div
    style={{
      width,
      borderRadius: 16,
      backgroundColor: BRAND.cardBg,
      border: `1px solid ${BRAND.cardBorder}`,
      boxShadow: `
        0 0 0 1px rgba(255,255,255,0.04) inset,
        0 4px 24px rgba(0,0,0,0.55),
        0 16px 60px rgba(0,0,0,0.4),
        0 0 40px rgba(245,166,35,0.05)
      `,
      padding: "28px 32px",
      display: "flex",
      flexDirection: "column",
      gap: 14,
      ...style,
    }}
  >
    {/* Header row */}
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 12,
      }}
    >
      <span
        style={{
          fontFamily: SANS,
          fontSize: 20,
          fontWeight: 600,
          color: BRAND.cream,
          lineHeight: 1.3,
          flex: 1,
          textShadow: "0 0 40px rgba(245,166,35,0.15)",
        }}
      >
        {title}
      </span>

      {/* "in progress" badge */}
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          backgroundColor: BRAND.accent,
          borderRadius: 100,
          paddingLeft: 10,
          paddingRight: 10,
          paddingTop: 3,
          paddingBottom: 3,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: 5,
            height: 5,
            borderRadius: "50%",
            backgroundColor: BRAND.bg,
            opacity: 0.7,
          }}
        />
        <span
          style={{
            fontFamily: SANS,
            fontSize: 11,
            fontWeight: 600,
            color: BRAND.bg,
            letterSpacing: "0.3px",
          }}
        >
          in progress
        </span>
      </div>
    </div>

    {/* Preview text */}
    <p
      style={{
        fontFamily: SANS,
        fontSize: 15,
        fontWeight: 400,
        color: BRAND.muted,
        lineHeight: 1.6,
        margin: 0,
        display: "-webkit-box",
        WebkitLineClamp: 2,
        WebkitBoxOrient: "vertical",
        overflow: "hidden",
      }}
    >
      {preview}
    </p>

    {/* Footer */}
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        paddingTop: 8,
        borderTop: `1px solid ${BRAND.cardBorder}`,
      }}
    >
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          backgroundColor: "rgba(255,255,255,0.05)",
          border: `1px solid ${BRAND.cardBorder}`,
          borderRadius: 6,
          paddingLeft: 8,
          paddingRight: 8,
          paddingTop: 3,
          paddingBottom: 3,
        }}
      >
        <span
          style={{
            fontFamily: SANS,
            fontSize: 11,
            fontWeight: 500,
            color: BRAND.muted,
          }}
        >
          {docType}
        </span>
      </div>

      <span
        style={{
          fontFamily: SANS,
          fontSize: 12,
          color: BRAND.muted,
          opacity: 0.7,
        }}
      >
        {timeAgo}
      </span>
    </div>
  </div>
);
