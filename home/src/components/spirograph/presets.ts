import type { Pattern } from "./types";

/**
 * The shapes a new catalogue starts with. Anything left out takes its default when an entry is made of it. The
 * old animation presets are gone: catalogue entries are shapes, and theirs repeated simpler ones.
 */
export const EXAMPLES: ReadonlyArray<{ name: string; pattern: Partial<Pattern> }> = [
  {
    name: "classic spirograph",
    pattern: {
      arm1Radius: 280,
      arm1Speed: 1,
      arm1Phase: 0,
      arm2Radius: 180,
      arm2Speed: -3,
      arm2Phase: 0,
      arm3Enabled: false,
      arm4Enabled: false,
      radialOffset: 0,
      phaseOffset: 0,
      scaleOffset: 0,
      rotations: 1
    }
  },
  {
    name: "spiral rose",
    pattern: {
      arm1Radius: 250,
      arm1Speed: 1,
      arm1Phase: 0,
      arm2Radius: 150,
      arm2Speed: 6,
      arm2Phase: 0,
      arm3Enabled: false,
      arm4Enabled: false,
      radialOffset: 3,
      phaseOffset: 2,
      scaleOffset: 0,
      rotations: 30
    }
  },
  {
    name: "concentric waves",
    pattern: {
      arm1Radius: 200,
      arm1Speed: 1,
      arm1Phase: 0,
      arm2Radius: 80,
      arm2Speed: -7,
      arm2Phase: 0,
      arm3Radius: 40,
      arm3Speed: 17,
      arm3Phase: 0,
      arm3Enabled: true,
      arm4Enabled: false,
      radialOffset: 5,
      phaseOffset: 0,
      scaleOffset: 0,
      rotations: 40
    }
  },
  {
    name: "growing flower",
    pattern: {
      arm1Radius: 150,
      arm1Speed: 1,
      arm1Phase: 0,
      arm2Radius: 100,
      arm2Speed: 5,
      arm2Phase: 0,
      arm3Enabled: false,
      arm4Enabled: false,
      radialOffset: 0,
      phaseOffset: 0,
      scaleOffset: 0.02,
      rotations: 25
    }
  },
  {
    name: "hypnotic spiral",
    pattern: {
      arm1Radius: 200,
      arm1Speed: 1,
      arm1Phase: 0,
      arm2Radius: 100,
      arm2Speed: -8,
      arm2Phase: 0,
      arm3Radius: 50,
      arm3Speed: 15,
      arm3Phase: 0,
      arm3Enabled: true,
      arm4Enabled: false,
      radialOffset: 2,
      phaseOffset: 5,
      scaleOffset: 0.005,
      rotations: 50
    }
  }
];
