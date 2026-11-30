"use client";

import { ListenPrompt, SourceControls, useAudioInput } from "@/components/audio/listen";
import { SketchControls, SketchStatus } from "@/components/shell/contract";
import { ControlGroup } from "@/components/ui/controls";
import { Switch } from "@/components/ui/switch";
import { useSavedState } from "@/hooks/useSavedState";
import WaveformScene from "./WaveformScene";

const DEFAULTS = {
  /** On, the waveform is drawn over the Paper's ruling; off, on the plain Paper. */
  grid: true
};

export default function WaveformSketch() {
  const [settings, setSettings] = useSavedState("waveform", DEFAULTS, 1);
  const { audio, input } = useAudioInput();
  // Until a source is chosen nothing is drawn, so the Status line says `waiting` rather than `running`.
  const status = input.status ?? (input.phase === "idle" ? "waiting" : null);

  return (
    <div className="relative h-full w-full">
      {input.phase === "live" ? (
        <WaveformScene capture={input.capture} grid={settings.grid} />
      ) : (
        <ListenPrompt audio={audio} />
      )}

      {input.phase !== "idle" && (
        <SketchControls>
          <SourceControls audio={audio} input={input} />
          <ControlGroup>
            <Switch
              checked={settings.grid}
              onCheckedChange={(grid) => setSettings((current) => ({ ...current, grid }))}>
              grid
            </Switch>
          </ControlGroup>
        </SketchControls>
      )}

      {status && <SketchStatus>{status}</SketchStatus>}
    </div>
  );
}
