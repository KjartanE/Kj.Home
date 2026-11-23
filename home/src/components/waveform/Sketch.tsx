"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { SketchControls, SketchStatus, useStage } from "@/components/shell/session";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Field, Hint } from "@/components/ui/controls";
import { useSavedState } from "@/hooks/useSavedState";
import { AUDIO_SOURCES, AudioInput, SOURCE_LABELS, TAB_AUDIO_HINT, type AudioSource } from "@/lib/three/audio";
import WaveformScene from "./WaveformScene";

/** Only remembers the visitor's last choice: capture always waits for a click. */
const DEFAULTS: { source: AudioSource } = { source: "mic" };

export default function WaveformSketch() {
  const [, setSettings] = useSavedState("waveform", DEFAULTS, 1);
  const [audio] = useState(() => new AudioInput());
  const input = useSyncExternalStore(audio.subscribe, audio.getState, audio.getState);
  useEffect(() => () => audio.dispose(), [audio]);
  const stage = useStage();

  const listen = (source: AudioSource) => {
    setSettings({ source });
    void audio.start(source);
  };
  // Starting from the start text, or stopping, removes the action just pressed: keep the keyboard on the Stage.
  const refocus = () => stage?.focus({ preventScroll: true });

  return (
    <div className="relative h-full w-full">
      {input.phase === "live" ? (
        <WaveformScene capture={input.capture} />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-4 text-center">
          <div className="flex flex-wrap items-baseline justify-center gap-x-[1ch]">
            <span>listen to:</span>
            <Actions>
              {AUDIO_SOURCES.map((source) => (
                <Action
                  key={source}
                  onClick={() => {
                    refocus();
                    listen(source);
                  }}>
                  {SOURCE_LABELS[source]}
                </Action>
              ))}
            </Actions>
          </div>
          <Hint>{TAB_AUDIO_HINT}</Hint>
        </div>
      )}

      {input.phase !== "idle" && (
        <SketchControls>
          <ControlGroup>
            <Field label="source">
              <Actions>
                {AUDIO_SOURCES.map((source) => (
                  <Action key={source} aria-pressed={input.source === source} onClick={() => listen(source)}>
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
        </SketchControls>
      )}

      {input.status && <SketchStatus>{input.status}</SketchStatus>}
    </div>
  );
}
