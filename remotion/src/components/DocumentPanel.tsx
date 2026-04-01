/**
 * DocumentPanel — the right-panel document content area.
 *
 * Handles three display states:
 *   1. Essay text typing in, line by line (controlled by typingFrame)
 *   2. Full essay visible with VEROVA'S TAKE scrolled into view (scrollY)
 *   3. All text static (typingFrame = -1)
 *
 * The score counts up via the `score` prop (0–7).
 * Bullet points stagger in via `workingCount` / `strengthenCount`.
 *
 * This component is a pure display component — all animation values
 * are computed by the parent scene and passed in as props.
 */

import React from "react";
import { BRAND } from "../constants";
import { SANS, SERIF } from "../fonts";

// ── Essay lines (realistic running essay content) ─────────────────────────────
const ESSAY_LINES = [
  { text: "Running changed everything for me.", bold: false },
  { text: "", bold: false }, // spacer
  { text: "It started as a way to clear my head — twenty", bold: false },
  { text: "minutes on a Tuesday, just to get out of the", bold: false },
  { text: "apartment. I didn't have a plan. I just ran.", bold: false },
  { text: "", bold: false },
  { text: "But something shifted around week three. I started", bold: false },
  { text: "looking forward to it. Not the endorphin rush", bold: false },
  { text: "people always talk about, but a different kind of", bold: false },
  { text: "quiet that came after — a clarity I couldn't find", bold: false },
  { text: "anywhere else.", bold: false },
  { text: "", bold: false },
  { text: "The best runs aren't the fast ones. They're the", bold: false },
  { text: "ones where your body finds its own rhythm and", bold: false },
  { text: "your mind finally goes still. That's the thing", bold: false },
  { text: "nobody tells you about running. It's not about", bold: false },
  { text: "the miles.", bold: false },
];

const WORKING_BULLETS = [
  "Strong opening line — immediate and direct",
  "Authentic personal voice throughout",
  "\"week three\" detail grounds it in real experience",
];

const STRENGTHEN_BULLETS = [
  "Middle section loses momentum after para 1",
  "End with a callback to your opening image",
  "Push sensory details further in para 2",
];

// ── Separator line ────────────────────────────────────────────────────────────
const HRule: React.FC = () => (
  <div
    style={{
      height: 1,
      backgroundColor: BRAND.cardBorder,
      marginTop: 18,
      marginBottom: 18,
    }}
  />
);

// ── Document panel ────────────────────────────────────────────────────────────
interface DocumentPanelProps {
  // typing: lines appear one by one. Pass the local frame offset from
  // which the first line should start appearing. -1 = all visible instantly.
  typingFrame?: number;
  framesPerLine?: number;

  // scroll offset — positive number scrolls content UP (reveals VEROVA'S TAKE)
  scrollY?: number;

  // VEROVA'S TAKE section
  showFeedback?: boolean;
  score?: number;           // displayed integer 0–7
  workingCount?: number;    // how many "working" bullets are visible
  strengthenCount?: number; // how many "strengthen" bullets are visible

  // highlight flash (briefly flash cream when "regenerating")
  flashOpacity?: number;
}

export const DocumentPanel: React.FC<DocumentPanelProps> = ({
  typingFrame = -1,
  framesPerLine = 4,
  scrollY = 0,
  showFeedback = false,
  score = 7,
  workingCount = 3,
  strengthenCount = 3,
  flashOpacity = 0,
}) => {
  const lineOpacity = (i: number): number => {
    if (typingFrame < 0) return 1;
    const delta = typingFrame - i * framesPerLine;
    if (delta <= 0) return 0;
    if (delta >= 8) return 1;
    return delta / 8;
  };

  return (
    <div
      style={{
        padding: "20px 22px 20px 22px",
        transform: `translateY(${-scrollY}px)`,
        willChange: "transform",
      }}
    >
      {/* Essay title */}
      <div
        style={{
          fontFamily: SERIF,
          fontSize: 18,
          fontWeight: 400,
          color: BRAND.cream,
          marginBottom: 16,
          letterSpacing: "0.2px",
          opacity: lineOpacity(0),
        }}
      >
        My Running Essay
      </div>

      {/* Essay lines */}
      <div style={{ position: "relative" }}>
        {/* Regeneration flash overlay */}
        {flashOpacity > 0 && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundColor: `${BRAND.cream}`,
              opacity: flashOpacity * 0.04,
              pointerEvents: "none",
              borderRadius: 4,
            }}
          />
        )}
        {ESSAY_LINES.map((line, i) =>
          line.text === "" ? (
            <div key={i} style={{ height: 10 }} />
          ) : (
            <p
              key={i}
              style={{
                fontFamily: SANS,
                fontSize: 15,
                fontWeight: 400,
                color: BRAND.cream,
                lineHeight: 1.7,
                margin: 0,
                marginBottom: 1,
                opacity: lineOpacity(i + 1),
              }}
            >
              {line.text}
            </p>
          )
        )}
      </div>

      {/* VEROVA'S TAKE section */}
      {showFeedback && (
        <>
          <HRule />

          {/* Header */}
          <div
            style={{
              fontFamily: SANS,
              fontSize: 10,
              fontWeight: 700,
              color: BRAND.accent,
              letterSpacing: "2px",
              textTransform: "uppercase",
              marginBottom: 12,
            }}
          >
            Verova's Take
          </div>

          {/* Score */}
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 4,
              marginBottom: 18,
            }}
          >
            <span
              style={{
                fontFamily: SERIF,
                fontSize: 48,
                fontWeight: 400,
                color: BRAND.cream,
                lineHeight: 1,
              }}
            >
              {score}
            </span>
            <span
              style={{
                fontFamily: SANS,
                fontSize: 16,
                fontWeight: 400,
                color: BRAND.muted,
              }}
            >
              / 10
            </span>
          </div>

          <HRule />

          {/* WHAT'S WORKING */}
          <div
            style={{
              fontFamily: SANS,
              fontSize: 9,
              fontWeight: 700,
              color: BRAND.green,
              letterSpacing: "2px",
              textTransform: "uppercase",
              marginBottom: 10,
            }}
          >
            What's Working
          </div>
          {WORKING_BULLETS.slice(0, workingCount).map((b, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "flex-start",
                marginBottom: 7,
              }}
            >
              <span
                style={{
                  fontFamily: SANS,
                  fontSize: 12,
                  fontWeight: 700,
                  color: BRAND.green,
                  lineHeight: 1.6,
                  flexShrink: 0,
                }}
              >
                +
              </span>
              <span
                style={{
                  fontFamily: SANS,
                  fontSize: 12,
                  color: `rgba(240,236,228,0.75)`,
                  lineHeight: 1.6,
                }}
              >
                {b}
              </span>
            </div>
          ))}

          {/* WHAT TO STRENGTHEN */}
          <div
            style={{
              fontFamily: SANS,
              fontSize: 9,
              fontWeight: 700,
              color: BRAND.muted,
              letterSpacing: "2px",
              textTransform: "uppercase",
              marginTop: 14,
              marginBottom: 10,
            }}
          >
            What to Strengthen
          </div>
          {STRENGTHEN_BULLETS.slice(0, strengthenCount).map((b, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "flex-start",
                marginBottom: 7,
              }}
            >
              <span
                style={{
                  fontFamily: SANS,
                  fontSize: 12,
                  fontWeight: 600,
                  color: BRAND.accent,
                  lineHeight: 1.6,
                  flexShrink: 0,
                  opacity: 0.8,
                }}
              >
                →
              </span>
              <span
                style={{
                  fontFamily: SANS,
                  fontSize: 12,
                  color: BRAND.muted,
                  lineHeight: 1.6,
                }}
              >
                {b}
              </span>
            </div>
          ))}
        </>
      )}
    </div>
  );
};
