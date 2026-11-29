"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useStage } from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Field, Hint } from "@/components/ui/controls";
import {
  AUDIO_SOURCES,
  AudioInput,
  SOURCE_LABELS,
  listenHint,
  sourceSupport,
  type AudioInputState,
  type SourceSupport
} from "@/lib/audio";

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

/** Which sources this browser can capture here; that doesn't change while the page is open. */
function useSourceSupport(): SourceSupport {
  const [support] = useState(sourceSupport);
  return support;
}

/**
 * `listen to: mic · tab audio`, centred in the empty frame until sound starts. A source this browser can't
 * capture, such as tab audio in Firefox, is shown but can't be pressed, and the line below says why.
 */
export function ListenPrompt({ audio }: { audio: AudioInput }) {
  const refocus = useRefocusStage();
  const support = useSourceSupport();
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-4 text-center">
      <div className="flex flex-wrap items-baseline justify-center gap-x-[1ch]">
        <span>listen to:</span>
        <Actions>
          {AUDIO_SOURCES.map((source) => (
            <Action
              key={source}
              disabled={!support[source]}
              onClick={() => {
                refocus();
                void audio.start(source);
              }}>
              {SOURCE_LABELS[source]}
            </Action>
          ))}
        </Actions>
      </div>
      <Hint>{listenHint(support)}</Hint>
    </div>
  );
}

/**
 * `listen  mic · tab audio` as a row of a Sketch's Controls, for a Sketch that draws without sound and listens on
 * request (Hyper Cube); the line below says why a source can't be pressed. Shown while idle; `SourceControls` after.
 */
export function ListenRow({ audio, input }: { audio: AudioInput; input: AudioInputState }) {
  const refocus = useRefocusStage();
  const support = useSourceSupport();
  if (input.phase !== "idle") return null;
  return (
    <>
      <Field label="listen">
        <Actions>
          {AUDIO_SOURCES.map((source) => (
            <Action
              key={source}
              disabled={!support[source]}
              onClick={() => {
                refocus();
                void audio.start(source);
              }}>
              {SOURCE_LABELS[source]}
            </Action>
          ))}
        </Actions>
      </Field>
      <Hint>{listenHint(support)}</Hint>
    </>
  );
}

/** The Controls while sound is starting or live: `source: mic · tab audio` (switching restarts capture) and `stop`. */
export function SourceControls({ audio, input }: { audio: AudioInput; input: AudioInputState }) {
  const refocus = useRefocusStage();
  const support = useSourceSupport();
  if (input.phase === "idle") return null;
  return (
    <ControlGroup>
      <Field label="source">
        <Actions>
          {AUDIO_SOURCES.map((source) => (
            <Action
              key={source}
              aria-pressed={input.source === source}
              disabled={!support[source]}
              onClick={() => void audio.start(source)}>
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
