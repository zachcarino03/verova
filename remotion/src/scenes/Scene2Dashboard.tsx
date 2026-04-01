/**
 * Scene 2 — Dashboard / project cards.
 * Seq: global 260–620. Local frame 0 = global 260.
 *
 * Timeline (local):
 *   0   → "Your projects." slams in from below — 85px Instrument Serif
 *   18  → Primary project card springs up (bounce) — 880px wide
 *   36  → Secondary card springs up from behind, offset right + slightly scaled down
 *   240 → All elements fade + scale down (exit; Scene 3 overlaps)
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
import { SERIF } from "../fonts";
import { ProjectCard } from "../components/ProjectCard";
import { CameraLayer } from "../components/CameraLayer";

export const Scene2Dashboard: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const EXIT = 242;

  // ── "Your projects." text ──
  const textEnter = spring({ frame, fps, config: SPRINGS.slam, from: 0, to: 1 });
  const textExit  = spring({ frame: Math.max(0, frame - EXIT), fps, config: SPRINGS.exit, from: 0, to: 1 });
  const textY       = interpolate(textEnter, [0, 1], [90, 0]) + interpolate(textExit, [0, 1], [0, -40]);
  const textOpacity = interpolate(textEnter, [0, 0.14, 1], [0, 1, 1]) * interpolate(textExit, [0, 0.5, 1], [1, 0, 0]);
  const textLs      = interpolate(textEnter, [0, 1], [14, 0.5]);

  // ── Primary card ──
  const card1Enter = spring({ frame: Math.max(0, frame - 18), fps, config: SPRINGS.bounce, from: 0, to: 1 });
  const card1Exit  = spring({ frame: Math.max(0, frame - EXIT), fps, config: SPRINGS.exit, from: 0, to: 1 });
  const card1Y     = interpolate(card1Enter, [0, 1], [110, 0]) + interpolate(card1Exit, [0, 1], [0, -50]);
  const card1Scale = interpolate(card1Enter, [0, 1], [0.88, 1]) * interpolate(card1Exit, [0, 1], [1, 0.88]);
  const card1Op    = interpolate(card1Enter, [0, 0.3, 1], [0, 1, 1]) * interpolate(card1Exit, [0, 0.55, 1], [1, 0, 0]);
  const card1Bob   = Math.sin((frame / fps) * Math.PI * 2 * 0.38) * 6;

  // ── Secondary card (behind, slightly right) ──
  const card2Enter = spring({ frame: Math.max(0, frame - 36), fps, config: SPRINGS.bounce, from: 0, to: 1 });
  const card2Exit  = spring({ frame: Math.max(0, frame - EXIT - 6), fps, config: SPRINGS.exit, from: 0, to: 1 });
  const card2Y     = interpolate(card2Enter, [0, 1], [130, 0]) + interpolate(card2Exit, [0, 1], [0, -60]);
  const card2Scale = interpolate(card2Enter, [0, 1], [0.82, 0.93]) * interpolate(card2Exit, [0, 1], [1, 0.85]);
  const card2Op    = interpolate(card2Enter, [0, 0.3, 1], [0, 0.55, 0.55]) * interpolate(card2Exit, [0, 0.55, 1], [1, 0, 0]);
  const card2Bob   = Math.sin((frame / fps) * Math.PI * 2 * 0.38 + 1.2) * 5;

  return (
    <AbsoluteFill style={{ zIndex: 10 }}>
      <CameraLayer sceneDuration={SEQ.s2.dur} exitFrame={EXIT}>
        {/* "Your projects." */}
        <div
          style={{
            position: "absolute",
            top: 200,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            paddingLeft: 60,
            paddingRight: 60,
          }}
        >
          <CameraMotionBlur shutterAngle={155} samples={10}>
            <div
              style={{
                fontFamily: SERIF,
                fontSize: 85,
                fontWeight: 400,
                color: BRAND.cream,
                textAlign: "center",
                letterSpacing: `${textLs}px`,
                lineHeight: 1.05,
                opacity: textOpacity,
                transform: `translateY(${textY}px)`,
                textShadow: "0 0 40px rgba(245,166,35,0.15), 0 2px 60px rgba(0,0,0,0.5)",
              }}
            >
              Your projects.
            </div>
          </CameraMotionBlur>
        </div>

        {/* Card stack — centered, slightly below middle */}
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -35%)",
            width: 920,
          }}
        >
          {/* Secondary card — behind + right */}
          <div
            style={{
              position: "absolute",
              top: 22,
              left: 40,
              transform: `translateY(${card2Y + card2Bob}px) scale(${card2Scale})`,
              opacity: card2Op,
              zIndex: 1,
            }}
          >
            <ProjectCard
              title="senior engineering role — zach"
              preview="I am writing to express my interest in the Senior Engineer position. Throughout my career I have..."
              docType="Cover Letter"
              timeAgo="2d ago"
              width={880}
            />
          </div>

          {/* Primary card — front */}
          <CameraMotionBlur shutterAngle={80} samples={7}>
            <div
              style={{
                transform: `translateY(${card1Y + card1Bob}px) scale(${card1Scale})`,
                opacity: card1Op,
                zIndex: 2,
                position: "relative",
              }}
            >
              <ProjectCard
                title="my first essay — zach"
                preview="Running changed everything for me. It started as a way to clear my head — twenty minutes on a Tuesday..."
                docType="Essay"
                timeAgo="1d ago"
                width={880}
              />
            </div>
          </CameraMotionBlur>
        </div>
      </CameraLayer>
    </AbsoluteFill>
  );
};
