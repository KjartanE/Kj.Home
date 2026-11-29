import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Hint, Readout } from "@/components/ui/controls";
import { SelectField } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { StepConfig } from "./lib/SceneSteps";

interface ControlsProps {
  steps: StepConfig[];
  /** Index of the step on the Stage. */
  step: number;
  onStep: (index: number) => void;
  /** Whether the construction is drawn over the Paper's ruling. */
  grid: boolean;
  onGrid: (grid: boolean) => void;
}

/** The step on the Stage, ways to move between steps or pick a figure, and the figure's note. */
export function Controls({ steps, step, onStep, grid, onGrid }: ControlsProps) {
  const names = steps.map(({ name }) => name);

  return (
    <>
      <ControlGroup>
        <Readout label="step">
          {step + 1} / {steps.length}
        </Readout>
        <Actions>
          <Action disabled={step === 0} onClick={() => onStep(step - 1)}>
            ← prev
          </Action>
          <Action disabled={step === steps.length - 1} onClick={() => onStep(step + 1)}>
            next →
          </Action>
        </Actions>
        <Switch checked={grid} onCheckedChange={onGrid}>
          grid
        </Switch>
        <Hint>← → or swipe to step</Hint>
      </ControlGroup>
      <ControlGroup title="figure">
        <SelectField
          label="figure"
          wide
          value={names[step]}
          options={names}
          onChange={(name) => onStep(names.indexOf(name))}
        />
      </ControlGroup>
      <ControlGroup title="note">
        <p className="text-ink-soft">{steps[step].note}</p>
      </ControlGroup>
    </>
  );
}
