"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Action, Actions } from "@/components/ui/action";
import { Field } from "@/components/ui/controls";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { BUILT_IN_PRESETS } from "./presets";
import { fitParams, getSaveable, loadSavedPresets, saveSavedPresets, type SavedPresets } from "./storage";
import type { SpirographParams } from "./types";

// Select values: built-in and saved presets may share a name.
const BUILT_IN = "built-in:";
const SAVED = "saved:";
const BUILT_IN_NAMES = Object.keys(BUILT_IN_PRESETS);

const INVALID_JSON = "that isn't valid settings JSON";

/** The settings as JSON, being pasted in, or shown to copy by hand when the clipboard refuses. */
type JsonBox = { mode: "paste"; text: string } | { mode: "copy"; text: string } | null;

interface PresetControlsProps {
  params: SpirographParams;
  apply: (settings: Partial<SpirographParams>) => void;
  say: (message: string | null) => void;
}

/** Named presets (built-in, and the visitor's own in `spirograph-presets-v2`), and settings as JSON. */
export function PresetControls({ params, apply, say }: PresetControlsProps) {
  const [saved, setSaved] = useState<SavedPresets>(loadSavedPresets);
  const [choice, setChoice] = useState("");
  const [name, setName] = useState("");
  const [json, setJson] = useState<JsonBox>(null);
  const nameId = useId();

  // The clipboard answers after a while; by then this may have closed.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const chosenSaved = choice.startsWith(SAVED) ? choice.slice(SAVED.length) : null;
  const canDelete = chosenSaved !== null && Object.hasOwn(saved, chosenSaved);

  const keep = (next: SavedPresets) => {
    setSaved(next);
    saveSavedPresets(next);
  };

  const choose = (value: string) => {
    const preset = value.startsWith(SAVED)
      ? saved[value.slice(SAVED.length)]
      : BUILT_IN_PRESETS[value.slice(BUILT_IN.length)];
    setChoice(value);
    if (preset) apply(fitParams(preset));
    say(null);
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    keep({ ...saved, [trimmed]: getSaveable(params) });
    setChoice(SAVED + trimmed);
    setName("");
    say(`${Object.hasOwn(saved, trimmed) ? "replaced" : "saved"} ${trimmed}`);
  };

  const remove = () => {
    if (chosenSaved === null || !canDelete) return;
    const next = { ...saved };
    delete next[chosenSaved];
    keep(next);
    setChoice("");
    say(`deleted ${chosenSaved}`);
  };

  const copy = () => {
    const settings = getSaveable(params);
    const copyByHand = () => {
      if (!mounted.current) return;
      setJson({ mode: "copy", text: JSON.stringify(settings) });
      say("couldn't copy: select it below");
    };
    setJson(null);
    if (!navigator.clipboard?.writeText) {
      copyByHand();
      return;
    }
    navigator.clipboard.writeText(JSON.stringify(settings, null, 2)).then(() => {
      if (mounted.current) say("copied settings");
    }, copyByHand);
  };

  const paste = (event: FormEvent) => {
    event.preventDefault();
    if (json?.mode !== "paste") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(json.text);
    } catch {
      say(INVALID_JSON);
      return;
    }
    const settings = fitParams(parsed);
    if (Object.keys(settings).length === 0) {
      say(INVALID_JSON);
      return;
    }
    apply(settings);
    setChoice("");
    setJson(null);
    say("applied settings");
  };

  const savedNames = Object.keys(saved);

  return (
    <>
      <Select value={choice} onValueChange={choose}>
        <SelectTrigger aria-label="preset">
          <SelectValue placeholder="load a preset" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {BUILT_IN_NAMES.map((preset) => (
              <SelectItem key={preset} value={BUILT_IN + preset}>
                {preset.toLowerCase()}
              </SelectItem>
            ))}
          </SelectGroup>
          {savedNames.length > 0 && (
            <>
              <SelectSeparator />
              <SelectGroup>
                <SelectLabel>saved</SelectLabel>
                {savedNames.map((preset) => (
                  <SelectItem key={preset} value={SAVED + preset}>
                    {preset}
                  </SelectItem>
                ))}
              </SelectGroup>
            </>
          )}
        </SelectContent>
      </Select>

      <form onSubmit={save} className="space-y-1.5">
        <Field label="save as" htmlFor={nameId}>
          <Input
            id={nameId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="name"
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Actions>
          <Action type="submit" disabled={!name.trim()}>
            save
          </Action>
          <Action onClick={remove} disabled={!canDelete} title="delete the saved preset picked above">
            delete
          </Action>
        </Actions>
      </form>

      <Actions>
        <Action onClick={copy}>copy json</Action>
        <Action
          onClick={() => {
            setJson({ mode: "paste", text: "" });
            say(null);
          }}>
          paste json
        </Action>
      </Actions>

      {json?.mode === "paste" && (
        <form onSubmit={paste} className="space-y-1.5">
          <Input
            aria-label="settings JSON to paste"
            value={json.text}
            onChange={(event) => setJson({ mode: "paste", text: event.target.value })}
            placeholder="paste settings JSON"
            autoComplete="off"
            spellCheck={false}
            autoFocus
          />
          <Actions>
            <Action type="submit" disabled={!json.text.trim()}>
              apply
            </Action>
            <Action onClick={() => setJson(null)}>cancel</Action>
          </Actions>
        </form>
      )}

      {json?.mode === "copy" && (
        <div className="space-y-1.5">
          <Input
            aria-label="settings JSON to copy"
            value={json.text}
            readOnly
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
          />
          <Actions>
            <Action onClick={() => setJson(null)}>done</Action>
          </Actions>
        </div>
      )}
    </>
  );
}
