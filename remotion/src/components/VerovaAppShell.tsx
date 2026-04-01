/**
 * VerovaAppShell — pixel-accurate replica of the Verova app UI.
 *
 * Layout:
 *   ┌──────────────────────────────────────────────────────────────┐  960px
 *   │  ● ● ●   │        app.verova.co         │                   │  44px chrome
 *   ├──────────┼────────────────────────────────────────────────────┤
 *   │ verova / │  Essay │ Cover Letter │ Resume │ Bio              │  44px tabs
 *   │ your     │─────────────────────────────────────────────────── │
 *   │ writing  │  [optional refine bar]                            │
 *   │ partner  │                                                    │
 *   │ ──────── │  Document content (scrollable clip area)          │
 *   │ 0.75x 1x │                                                    │
 *   │ 1.25x Z↺ │                                                    │
 *   │          │                                                    │
 *   │ [chat]   │                                                    │
 *   │          │─────────────────────────────────────────────────── │
 *   │          │  refine │ copy │ .docx │ .pdf │ .txt │ regenerate │  40px
 *   └──────────┴────────────────────────────────────────────────────┘
 *    384px (40%)   576px (60%)
 *
 * All idle animation (bob, breathe) is handled internally via useCurrentFrame().
 * Parent controls the shell-level entry/exit via the `outerStyle` prop.
 */

import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { BRAND, SHELL } from "../constants";
import { SANS, SERIF } from "../fonts";

interface AppShellProps {
  // Left panel
  chatContent?: React.ReactNode;
  // Right panel
  documentContent?: React.ReactNode;
  showDocument?: boolean;
  activeTab?: string;
  refineText?: string;     // if set, shows the refine input bar
  refineApplied?: boolean; // makes Apply button appear
  // Shell-level transform/opacity (set by parent scene for entry/exit)
  outerStyle?: React.CSSProperties;
}

// ── Micro-components ──────────────────────────────────────────────────────────

const TrafficLights: React.FC = () => (
  <div style={{ display: "flex", gap: 7, flexShrink: 0 }}>
    {(["#ff5f57", "#febc2e", "#28c840"] as const).map((c) => (
      <div
        key={c}
        style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: c }}
      />
    ))}
  </div>
);

const UrlPill: React.FC = () => (
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 6,
      backgroundColor: "rgba(255,255,255,0.06)",
      border: `1px solid rgba(255,255,255,0.08)`,
      borderRadius: 8,
      paddingLeft: 12,
      paddingRight: 12,
      paddingTop: 4,
      paddingBottom: 4,
    }}
  >
    <div
      style={{
        width: 7,
        height: 7,
        borderRadius: "50%",
        backgroundColor: "#28c840",
        opacity: 0.85,
      }}
    />
    <span
      style={{
        fontFamily: SANS,
        fontSize: 12,
        color: "rgba(240,236,228,0.55)",
        letterSpacing: "0.2px",
      }}
    >
      app.verova.co
    </span>
  </div>
);

const SpeedPills: React.FC = () => {
  const speeds = ["0.75×", "1×", "1.25×"] as const;
  return (
    <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
      {speeds.map((s) => {
        const isActive = s === "1×";
        return (
          <div
            key={s}
            style={{
              paddingLeft: 7,
              paddingRight: 7,
              paddingTop: 2,
              paddingBottom: 2,
              borderRadius: 5,
              backgroundColor: isActive ? `${BRAND.accent}22` : "transparent",
              border: `1px solid ${isActive ? `${BRAND.accent}44` : BRAND.cardBorder}`,
            }}
          >
            <span
              style={{
                fontFamily: SANS,
                fontSize: 10,
                fontWeight: isActive ? 600 : 400,
                color: isActive ? BRAND.accent : BRAND.muted,
              }}
            >
              {s}
            </span>
          </div>
        );
      })}
    </div>
  );
};

const ActionButtons: React.FC = () => {
  const buttons = ["refine", "copy", ".docx", ".pdf", ".txt", "regenerate"];
  return (
    <div
      style={{
        height: SHELL.ACTIONS,
        display: "flex",
        alignItems: "center",
        paddingLeft: 14,
        paddingRight: 14,
        gap: 7,
        borderTop: `1px solid ${BRAND.cardBorder}`,
        flexShrink: 0,
      }}
    >
      {buttons.map((btn) => {
        const isPrimary = btn === "refine";
        return (
          <div
            key={btn}
            style={{
              paddingLeft: isPrimary ? 11 : 8,
              paddingRight: isPrimary ? 11 : 8,
              paddingTop: 4,
              paddingBottom: 4,
              borderRadius: 6,
              backgroundColor: isPrimary
                ? `${BRAND.accent}22`
                : "rgba(255,255,255,0.04)",
              border: `1px solid ${isPrimary ? `${BRAND.accent}44` : BRAND.cardBorder}`,
            }}
          >
            <span
              style={{
                fontFamily: SANS,
                fontSize: 10,
                fontWeight: isPrimary ? 600 : 400,
                color: isPrimary ? BRAND.accent : BRAND.muted,
                whiteSpace: "nowrap",
              }}
            >
              {btn}
            </span>
          </div>
        );
      })}
    </div>
  );
};

// ── Main shell ────────────────────────────────────────────────────────────────
export const VerovaAppShell: React.FC<AppShellProps> = ({
  chatContent,
  documentContent,
  showDocument = true,
  activeTab = "Essay",
  refineText,
  refineApplied = false,
  outerStyle,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Gentle idle bob — independent of parent transforms
  const bobY = Math.sin((frame / fps) * Math.PI * 2 * 0.28) * 5;

  const tabs = ["Essay", "Cover Letter", "Resume", "Bio"];

  // Left panel content height (below header + controls row)
  const chatAreaH =
    SHELL.H - SHELL.CHROME - SHELL.HEADER - SHELL.CONTROLS;
  // Right panel document area height
  const docAreaH =
    SHELL.H - SHELL.CHROME - SHELL.TABS -
    (refineText !== undefined ? 44 : 0) -
    SHELL.ACTIONS;

  return (
    <div
      style={{
        width: SHELL.W,
        height: SHELL.H,
        borderRadius: SHELL.RADIUS,
        backgroundColor: BRAND.cardBg,
        border: `1px solid ${BRAND.cardBorder}`,
        boxShadow: `
          0 0 0 1px rgba(255,255,255,0.04) inset,
          0 8px 40px rgba(0,0,0,0.7),
          0 32px 100px rgba(0,0,0,0.55),
          0 64px 160px rgba(0,0,0,0.35),
          0 0 60px rgba(245,166,35,0.08)
        `,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        transform: `translateY(${bobY}px)`,
        ...outerStyle,
      }}
    >
      {/* ── Chrome bar ─────────────────────────────────────────────────── */}
      <div
        style={{
          height: SHELL.CHROME,
          backgroundColor: BRAND.chromeBg,
          borderBottom: `1px solid ${BRAND.cardBorder}`,
          display: "flex",
          alignItems: "center",
          paddingLeft: 16,
          paddingRight: 16,
          gap: 12,
          flexShrink: 0,
        }}
      >
        <TrafficLights />
        <div style={{ flex: 1, display: "flex", justifyContent: "center" }}>
          <UrlPill />
        </div>
        {/* Spacer to balance the traffic lights */}
        <div style={{ width: 72 }} />
      </div>

      {/* ── Two-panel body ─────────────────────────────────────────────── */}
      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* ── LEFT panel ──────────────────────────────────────────────── */}
        <div
          style={{
            width: SHELL.LEFT_W,
            borderRight: `1px solid ${BRAND.cardBorder}`,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            flexShrink: 0,
          }}
        >
          {/* Header */}
          <div
            style={{
              height: SHELL.HEADER,
              display: "flex",
              alignItems: "center",
              paddingLeft: 16,
              paddingRight: 14,
              borderBottom: `1px solid ${BRAND.cardBorder}`,
              flexShrink: 0,
              gap: 0,
            }}
          >
            <span
              style={{
                fontFamily: SERIF,
                fontSize: 14,
                fontWeight: 400,
                color: BRAND.cream,
                letterSpacing: "0.3px",
              }}
            >
              verova
            </span>
            <span
              style={{
                fontFamily: SANS,
                fontSize: 11,
                color: BRAND.muted,
                marginLeft: 6,
              }}
            >
              / your writing partner
            </span>
          </div>

          {/* Playback controls row */}
          <div
            style={{
              height: SHELL.CONTROLS,
              display: "flex",
              alignItems: "center",
              paddingLeft: 14,
              paddingRight: 12,
              borderBottom: `1px solid ${BRAND.cardBorder}`,
              flexShrink: 0,
              gap: 8,
            }}
          >
            <SpeedPills />
            <div style={{ flex: 1 }} />
            {/* Profile avatar */}
            <div
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                backgroundColor: `${BRAND.accent}30`,
                border: `1px solid ${BRAND.accent}55`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <span
                style={{
                  fontFamily: SANS,
                  fontSize: 9,
                  fontWeight: 700,
                  color: BRAND.accent,
                }}
              >
                Z
              </span>
            </div>
            {/* Reset */}
            <div
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                backgroundColor: "rgba(255,255,255,0.04)",
                border: `1px solid ${BRAND.cardBorder}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <span style={{ fontSize: 10, color: BRAND.muted, lineHeight: 1 }}>
                ↺
              </span>
            </div>
          </div>

          {/* Chat content area */}
          <div
            style={{
              flex: 1,
              overflow: "hidden",
              position: "relative",
              height: chatAreaH,
            }}
          >
            {chatContent}
          </div>
        </div>

        {/* ── RIGHT panel ─────────────────────────────────────────────── */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            opacity: showDocument ? 1 : 0,
            transition: "none",
          }}
        >
          {/* Tab bar */}
          <div
            style={{
              height: SHELL.TABS,
              display: "flex",
              alignItems: "center",
              paddingLeft: 14,
              paddingRight: 14,
              gap: 5,
              borderBottom: `1px solid ${BRAND.cardBorder}`,
              flexShrink: 0,
            }}
          >
            {tabs.map((tab) => {
              const active = tab === activeTab;
              return (
                <div
                  key={tab}
                  style={{
                    paddingLeft: 10,
                    paddingRight: 10,
                    paddingTop: 4,
                    paddingBottom: 4,
                    borderRadius: 7,
                    backgroundColor: active ? BRAND.accent : "transparent",
                    border: `1px solid ${active ? "transparent" : BRAND.cardBorder}`,
                  }}
                >
                  <span
                    style={{
                      fontFamily: SANS,
                      fontSize: 11,
                      fontWeight: active ? 600 : 400,
                      color: active ? BRAND.bg : BRAND.muted,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {tab}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Refine bar (optional) */}
          {refineText !== undefined && (
            <div
              style={{
                height: 44,
                display: "flex",
                alignItems: "center",
                paddingLeft: 14,
                paddingRight: 14,
                gap: 10,
                borderBottom: `1px solid ${BRAND.cardBorder}`,
                backgroundColor: "rgba(255,255,255,0.015)",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  flex: 1,
                  height: 27,
                  borderRadius: 7,
                  backgroundColor: "rgba(255,255,255,0.04)",
                  border: `1px solid ${BRAND.accent}40`,
                  display: "flex",
                  alignItems: "center",
                  paddingLeft: 10,
                  paddingRight: 10,
                  gap: 6,
                }}
              >
                <span
                  style={{
                    fontFamily: SANS,
                    fontSize: 11,
                    color: BRAND.accent,
                    opacity: 0.7,
                    flexShrink: 0,
                  }}
                >
                  ✦
                </span>
                <span
                  style={{
                    fontFamily: SANS,
                    fontSize: 11,
                    color: BRAND.cream,
                    flex: 1,
                  }}
                >
                  {refineText}
                  {/* blinking cursor */}
                  <span
                    style={{
                      borderRight: `1.5px solid ${BRAND.accent}`,
                      marginLeft: 1,
                    }}
                  />
                </span>
              </div>
              {/* Apply button */}
              {refineApplied && (
                <div
                  style={{
                    paddingLeft: 12,
                    paddingRight: 12,
                    paddingTop: 5,
                    paddingBottom: 5,
                    borderRadius: 7,
                    backgroundColor: BRAND.accent,
                    boxShadow: `0 2px 12px ${BRAND.accent}55`,
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      fontFamily: SANS,
                      fontSize: 10,
                      fontWeight: 700,
                      color: BRAND.bg,
                    }}
                  >
                    Apply
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Document content area */}
          <div
            style={{
              height: docAreaH,
              overflow: "hidden",
              position: "relative",
            }}
          >
            {documentContent}
          </div>

          <ActionButtons />
        </div>
      </div>
    </div>
  );
};
