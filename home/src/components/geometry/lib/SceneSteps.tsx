import * as THREE from "three";
import { Geometry } from "./Geometry";

/** One step of the construction: its figure, and what the Rail says about it. */
export interface StepConfig {
  /** How the step is listed: `vesica piscis`. */
  name: string;
  /** Where the figure comes from, at most 90 characters, naming its source where that's a text. */
  note: string;
  setupGeometry: (geometry: Geometry) => void;
}

/**
 * The construction's steps, shown one at a time: going to a step clears the previous one's shapes
 * and draws that step's shapes from scratch.
 */
export class SceneSteps {
  private scene: THREE.Scene;
  private steps: StepConfig[];
  private currentStepIndex: number = -1;
  private currentGeometry: Geometry | null = null;

  constructor(scene: THREE.Scene, steps: StepConfig[]) {
    this.scene = scene;
    this.steps = steps;
  }

  /**
   * Go to a specific step by index and return the new Geometry instance
   */
  goToStep(stepIndex: number): Geometry | null {
    if (stepIndex < 0 || stepIndex >= this.steps.length) {
      return null;
    }

    // Clean up current geometry if it exists
    this.currentGeometry?.clear();

    // Create a new geometry for this step and set it up from the step's configuration
    const geometry = new Geometry(this.scene);
    this.steps[stepIndex].setupGeometry(geometry);

    this.currentStepIndex = stepIndex;
    this.currentGeometry = geometry;

    return geometry;
  }

  /**
   * Get the current step index, or -1 before the first step
   */
  getCurrentStepIndex(): number {
    return this.currentStepIndex;
  }

  /**
   * Advances the current step's drawing by `seconds`. Returns whether anything changed.
   */
  update(seconds: number): boolean {
    return this.currentGeometry?.update(seconds) ?? false;
  }

  /**
   * Clear all geometry and reset the state
   */
  clear(): void {
    this.currentGeometry?.clear();
    this.currentGeometry = null;
    this.currentStepIndex = -1;
  }
}
