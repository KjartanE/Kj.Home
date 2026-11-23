"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { SketchControls, SketchStatus, useStage, useStageKeydown } from "@/components/shell/session";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Field, Hint, Readout } from "@/components/ui/controls";
import { Switch } from "@/components/ui/switch";
import { useSavedState } from "@/hooks/useSavedState";
import { AUDIO_SOURCES, AudioInput, SOURCE_LABELS, TAB_AUDIO_HINT } from "@/lib/three/audio";
import ButterchurnScene from "./ButterchurnScene";
import { DEFAULT_PRESET, isPreset, randomPreset, stepPreset } from "./presets";

const DEFAULTS = { preset: DEFAULT_PRESET, cycle: false };

const NO_WEBGL2 = "Butterchurn needs WebGL2, which this browser doesn't have";

export default function ButterchurnSketch() {
  const [settings, setSettings] = useSavedState("butterchurn", DEFAULTS, 1);
  // A Preset saved from an older pack may be gone.
  const preset = isPreset(settings.preset) ? settings.preset : DEFAULT_PRESET;
  const [audio] = useState(() => new AudioInput());
  const input = useSyncExternalStore(audio.subscribe, audio.getState, audio.getState);
  useEffect(() => () => audio.dispose(), [audio]);
  const stage = useStage();
  // Checked without making a context; actually getting one is checked when the sound starts.
  const canRender = typeof WebGL2RenderingContext !== "undefined";

  // Starting from the start text, or stopping, removes the action just pressed: keep the keyboard on the Stage.
  const refocus = () => stage?.focus({ preventScroll: true });
  const choose = (name: string) => setSettings((current) => ({ ...current, preset: name }));
  const previous = () => choose(stepPreset(preset, -1));
  const next = () => choose(stepPreset(preset, 1));
  const random = () => choose(randomPreset(preset));

  useStageKeydown((event) => {
    // Only with the Stage itself focused, so Enter and Space still press the start text's actions.
    if (input.phase !== "live" || event.target !== event.currentTarget) return;
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft") previous();
    else if (event.key === "ArrowRight") next();
    else if (event.key === " ") random();
    else return;
    event.preventDefault();
  });

  const status = canRender ? input.status : NO_WEBGL2;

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
        canRender && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-4 text-center">
            <div className="flex flex-wrap items-baseline justify-center gap-x-[1ch]">
              <span>listen to:</span>
              <Actions>
                {AUDIO_SOURCES.map((source) => (
                  <Action
                    key={source}
                    onClick={() => {
                      refocus();
                      void audio.start(source);
                    }}>
                    {SOURCE_LABELS[source]}
                  </Action>
                ))}
              </Actions>
            </div>
            <Hint>{TAB_AUDIO_HINT}</Hint>
          </div>
        )
      )}

      {input.phase !== "idle" && (
        <SketchControls>
          <ControlGroup>
            <Field label="source">
              <Actions>
                {AUDIO_SOURCES.map((source) => (
                  <Action key={source} aria-pressed={input.source === source} onClick={() => void audio.start(source)}>
                    {SOURCE_LABELS[source]}
                  </Action>
                ))}
              </Actions>
            </Field>
            <Actions>
              <Action
                onClick={() => {
                  refocus();
                  audio.stop();
                }}>
                stop
              </Action>
            </Actions>
          </ControlGroup>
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
