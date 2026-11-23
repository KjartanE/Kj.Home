"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useStage } from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Field, Hint } from "@/components/ui/controls";
import { AUDIO_SOURCES, AudioInput, SOURCE_LABELS, TAB_AUDIO_HINT, type AudioInputState } from "@/lib/audio";

/** What the audio Sketches (Waveform, Butterchurn) share: one sound input, its start text and its Controls. */

/** The Sketch's sound input and what it is doing; capture stops when the Sketch closes. */
export function useAudioInput(): { audio: AudioInput; input: AudioInputState } {
  const [audio] = useState(() => new AudioInput());
  const input = useSyncExternalStore(audio.subscribe, audio.getState, audio.getState);
  useEffect(() => () => audio.dispose(), [audio]);
  return { audio, input };
}

/** Pressing one of these removes it from the page: hand the keyboard back to the Stage instead of the body. */
function useRefocusStage(): () => void {
  const stage = useStage();
  return () => stage?.focus({ preventScroll: true });
}

/** `listen to: mic · tab audio`, centred in the empty frame until sound starts. */
export function ListenPrompt({ audio }: { audio: AudioInput }) {
  const refocus = useRefocusStage();
  return (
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
  );
}

/** The Controls while sound is starting or live: `source: mic · tab audio` (switching restarts capture) and `stop`. */
export function SourceControls({ audio, input }: { audio: AudioInput; input: AudioInputState }) {
  const refocus = useRefocusStage();
  if (input.phase === "idle") return null;
  return (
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
  );
}
