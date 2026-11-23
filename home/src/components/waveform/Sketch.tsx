"use client";

import { ListenPrompt, SourceControls, useAudioInput } from "@/components/audio/listen";
import { SketchControls, SketchStatus } from "@/components/shell/contract";
import WaveformScene from "./WaveformScene";

export default function WaveformSketch() {
  const { audio, input } = useAudioInput();

  return (
    <div className="relative h-full w-full">
      {input.phase === "live" ? <WaveformScene capture={input.capture} /> : <ListenPrompt audio={audio} />}

      {input.phase !== "idle" && (
        <SketchControls>
          <SourceControls audio={audio} input={input} />
        </SketchControls>
      )}

      {input.status && <SketchStatus>{input.status}</SketchStatus>}
    </div>
  );
}
