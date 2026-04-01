import React from "react";
import { Composition } from "remotion";
import { VerovaAd } from "./VerovaAd";
import { FPS, DURATION, WIDTH, HEIGHT } from "./constants";

export const Root: React.FC = () => (
  <Composition
    id="VerovaAd"
    component={VerovaAd}
    durationInFrames={DURATION}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
  />
);
