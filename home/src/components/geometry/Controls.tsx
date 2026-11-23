import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Hint, Readout } from "@/components/ui/controls";
import type { StepConfig } from "./lib/SceneSteps";

interface ControlsProps {
  steps: StepConfig[];
  /** Index of the step on the Stage. */
  step: number;
  onStep: (index: number) => void;
}

/** The step on the Stage, ways to move between steps, and every step to jump to. */
export function Controls({ steps, step, onStep }: ControlsProps) {
  return (
    <>
      <ControlGroup>
        <Readout label="step">
          {step + 1} / {steps.length}
        </Readout>
        <Readout label="figure">{steps[step].name.toLowerCase()}</Readout>
        <Actions>
          <Action disabled={step === 0} onClick={() => onStep(step - 1)}>
            ← prev
          </Action>
          <Action disabled={step === steps.length - 1} onClick={() => onStep(step + 1)}>
            next →
          </Action>
        </Actions>
        <Hint>keys: ← → or swipe to step</Hint>
      </ControlGroup>
      <ControlGroup title="steps">
        <ol>
          {steps.map(({ name, parentCategory }, index) => (
            <li key={name}>
              <Action aria-pressed={index === step} onClick={() => onStep(index)} className="text-left">
                <span className="inline-block w-[2ch] text-right tabular-nums">{index + 1}</span>{" "}
                <span className={parentCategory ? "pl-[2ch]" : undefined}>{name.toLowerCase()}</span>
              </Action>
            </li>
          ))}
        </ol>
      </ControlGroup>
    </>
  );
}
