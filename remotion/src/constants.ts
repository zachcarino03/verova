export const BRAND = {
  bg: "#0a0a0f",
  accent: "#f5a623",
  cream: "#f0ece4",
  muted: "rgba(240,236,228,0.5)",
  cardBg: "#111118",
  cardBorder: "rgba(255,255,255,0.10)",
  chromeBg: "#1a1a24",
  bubbleBg: "#1e1e2e",
  green: "#3ecf8e",
} as const;

export const FPS = 60;
export const DURATION = 1800; // 30s
export const WIDTH = 1080;
export const HEIGHT = 1920;

// App shell pixel dimensions — used across components
export const SHELL = {
  W: 1020,
  H: 600,
  CHROME: 44,
  LEFT_W: 408,    // 40% of 1020
  RIGHT_W: 612,   // 60% of 1020
  HEADER: 52,
  CONTROLS: 40,
  TABS: 44,
  ACTIONS: 40,
  RADIUS: 20,
} as const;

// Sequence windows — scenes overlap by ~30–40 frames for seamless bleed
export const SEQ = {
  s1: { from: 0,    dur: 360  },
  s2: { from: 260,  dur: 360  },
  s3: { from: 520,  dur: 400  },
  s4: { from: 820,  dur: 400  },
  s5: { from: 1120, dur: 400  },
  s6: { from: 1420, dur: 260  },
  s7: { from: 1580, dur: 220  },
} as const;

export const SPRINGS = {
  // Fast snap with sharp overshoot — text "lands"
  slam:        { damping: 10,  stiffness: 240, mass: 0.7  },
  // Standard entry — snappy, slight bounce
  entry:       { damping: 12,  stiffness: 200, mass: 0.8  },
  // Smooth entry — large panels, no overshoot
  entrySmooth: { damping: 20,  stiffness: 160, mass: 1.0  },
  // Fast clean exit
  exit:        { damping: 24,  stiffness: 220, mass: 0.8  },
  // Bouncy — pills and badges
  bounce:      { damping: 8,   stiffness: 120, mass: 0.8  },
  // Slow wipe — SVG underline, bar fills
  wipe:        { damping: 26,  stiffness: 80,  mass: 1.2  },
  // Heavy settle — large cards and app shell
  heavy:       { damping: 15,  stiffness: 100, mass: 1.4  },
  // Camera push — exit scale-up
  camExit:     { damping: 18,  stiffness: 200, mass: 0.7  },
} as const;
