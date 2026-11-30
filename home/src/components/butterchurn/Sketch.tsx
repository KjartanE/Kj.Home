"use client";

import { ListenPrompt, SourceControls, useAudioInput } from "@/components/audio/listen";
import { NO_WEBGL2, SketchControls, SketchStatus, useStageKeydown } from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Hint, Readout } from "@/components/ui/controls";
import { Switch } from "@/components/ui/switch";
import { useSavedState } from "@/hooks/useSavedState";
import ButterchurnScene from "./ButterchurnScene";
import { DEFAULT_PRESET, isPreset, randomPreset, stepPreset } from "./presets";

const DEFAULTS = { preset: DEFAULT_PRESET, cycle: false };

export default function ButterchurnSketch() {
  const [settings, setSettings] = useSavedState("butterchurn", DEFAULTS, 1);
  // A Preset saved from an older pack may be gone.
  const preset = isPreset(settings.preset) ? settings.preset : DEFAULT_PRESET;
  const { audio, input } = useAudioInput();
  // Checked without making a context; actually getting one is checked when the sound starts.
  const canRender = typeof WebGL2RenderingContext !== "undefined";

  const choose = (name: string) => setSettings((current) => ({ ...current, preset: name }));
  const previous = () => choose(stepPreset(preset, -1));
  const next = () => choose(stepPreset(preset, 1));
  const random = () => choose(randomPreset(preset));

  useStageKeydown((event) => {
    // Only with the Stage itself focused, so Enter and Space still press the start text's actions.
    if (input.phase !== "live" || event.target !== event.currentTarget) return;
    if (event.repeat) return;
    if (event.key === "ArrowLeft") previous();
    else if (event.key === "ArrowRight") next();
    else if (event.key === " ") random();
    else return;
    event.preventDefault();
  });

  // Until a source is chosen nothing is drawn, so the Status line says `waiting` rather than `running`.
  const status = canRender ? (input.status ?? (input.phase === "idle" ? "waiting" : null)) : NO_WEBGL2;

  return (
    <div className="relative h-full w-full">
      {input.phase === "live" ? (
        <ButterchurnScene
          capture={input.capture}
          preset={preset}
          cycle={settings.cycle}
          onCycle={choose}
          onFail={(reason) => audio.stop(reason)}
        />
      ) : (
        canRender && <ListenPrompt audio={audio} />
      )}

      {input.phase !== "idle" && (
        <SketchControls>
          <SourceControls audio={audio} input={input} />
          <ControlGroup>
            <Readout label="preset">{preset}</Readout>
            <Actions>
              <Action onClick={previous}>prev</Action>
              <Action onClick={random}>random</Action>
              <Action onClick={next}>next</Action>
            </Actions>
            <Switch
              checked={settings.cycle}
              onCheckedChange={(cycle) => setSettings((current) => ({ ...current, cycle }))}>
              cycle presets
            </Switch>
            <Hint>keys: ← prev · → next · space random</Hint>
          </ControlGroup>
        </SketchControls>
      )}

      {status && <SketchStatus>{status}</SketchStatus>}
    </div>
  );
}
