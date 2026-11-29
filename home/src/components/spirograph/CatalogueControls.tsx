"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Action, Actions } from "@/components/ui/action";
import { Field, Hint } from "@/components/ui/controls";
import { Input } from "@/components/ui/input";
import {
  defaultName,
  entriesToJson,
  loadCatalogue,
  NAME_LENGTH,
  parseEntries,
  storeCatalogue,
  type Entry
} from "./catalogue";
import { formatSymmetry, symmetry } from "./harmonics";
import { patternOf, type SpirographParams } from "./types";

const NOT_PATTERNS = "that isn't a pattern or a list of them";

export interface Catalogue {
  entries: Entry[];
  /** The entry last opened or saved, which `delete` removes; null when there is none. */
  selected: number | null;
  /** Keeps the current pattern as a new entry, named `name` or else after its speeds. */
  save: (name?: string) => void;
  /** Opens an entry: its shape replaces the current one; the line, Paper, plotter and motion stay. */
  open: (index: number) => void;
  remove: () => void;
  /** Adds entries pasted in; one is opened too. */
  add: (entries: Entry[]) => void;
}

/** The visitor's catalogue of patterns (Presets), kept in their browser as it changes. */
export function useCatalogue(
  params: SpirographParams,
  apply: (settings: Partial<SpirographParams>) => void,
  say: (message: string | null) => void
): Catalogue {
  const [entries, setEntries] = useState<Entry[]>(() => loadCatalogue());
  const [selected, setSelected] = useState<number | null>(null);

  const keep = (next: Entry[]) => {
    setEntries(next);
    storeCatalogue(next);
  };

  const save = (name = "") => {
    const pattern = patternOf(params);
    const entry: Entry = { name: name.trim().slice(0, NAME_LENGTH) || defaultName(pattern), ...pattern };
    keep([...entries, entry]);
    setSelected(entries.length);
    say(`saved ${entry.name}`);
  };

  const open = (index: number) => {
    const entry = entries[index];
    if (!entry) return;
    apply(patternOf(entry));
    setSelected(index);
    say(null);
  };

  const remove = () => {
    if (selected === null || !entries[selected]) return;
    const gone = entries[selected];
    keep(entries.filter((_, index) => index !== selected));
    setSelected(null);
    say(`deleted ${gone.name}`);
  };

  const add = (pasted: Entry[]) => {
    keep([...entries, ...pasted]);
    if (pasted.length === 1) {
      apply(patternOf(pasted[0]));
      setSelected(entries.length);
      say(`added ${pasted[0].name}`);
    } else {
      setSelected(null);
      say(`added ${pasted.length} patterns`);
    }
  };

  return { entries, selected, save, open, remove, add };
}

/** The JSON being pasted in, or shown to copy by hand when the clipboard refuses. */
type JsonBox = { mode: "paste"; text: string } | { mode: "copy"; text: string } | null;

interface CatalogueControlsProps {
  catalogue: Catalogue;
  /** Opens an entry picked from the list. */
  onOpen: (index: number) => void;
  params: SpirographParams;
  /** Whether the Stage shows every entry. */
  showingAll: boolean;
  onShowAll: () => void;
  say: (message: string | null) => void;
}

/**
 * The catalogue in the Rail: entries numbered in the order saved, each with its symmetry; pick one to open it.
 * Then saving, deleting and showing them all, and the list as JSON to take elsewhere.
 */
export function CatalogueControls({ catalogue, onOpen, params, showingAll, onShowAll, say }: CatalogueControlsProps) {
  const { entries, selected } = catalogue;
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

  const save = (event: FormEvent) => {
    event.preventDefault();
    catalogue.save(name);
    setName("");
  };

  const copy = () => {
    const copyByHand = () => {
      if (!mounted.current) return;
      setJson({ mode: "copy", text: entriesToJson(entries, false) });
      say("couldn't copy: select it below");
    };
    setJson(null);
    if (!navigator.clipboard?.writeText) {
      copyByHand();
      return;
    }
    navigator.clipboard.writeText(entriesToJson(entries)).then(() => {
      if (mounted.current) say(entries.length === 1 ? "copied 1 pattern" : `copied ${entries.length} patterns`);
    }, copyByHand);
  };

  const paste = (event: FormEvent) => {
    event.preventDefault();
    if (json?.mode !== "paste") return;
    const pasted = parseEntries(json.text);
    if (!pasted?.length) {
      say(NOT_PATTERNS);
      return;
    }
    catalogue.add(pasted);
    setJson(null);
  };

  return (
    <>
      {entries.map((entry, index) => (
        <Action
          key={index}
          aria-pressed={index === selected}
          onClick={() => onOpen(index)}
          title={`open ${entry.name}`}
          className="grid w-full grid-cols-[2ch_minmax(0,1fr)_auto] gap-x-[1ch] text-left">
          <span className="text-ink-soft tabular-nums">{String(index + 1).padStart(2, "0")}</span>
          <span className="truncate">{entry.name}</span>
          <span className="text-ink-soft">{formatSymmetry(symmetry(entry))}</span>
        </Action>
      ))}
      {entries.length === 0 && <Hint>none yet</Hint>}

      <form onSubmit={save}>
        <Field label="save as" htmlFor={nameId}>
          <Input
            id={nameId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={defaultName(params)}
            maxLength={NAME_LENGTH}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Actions>
          <Action type="submit">save</Action>
          <Action onClick={catalogue.remove} disabled={selected === null} title="delete the pattern picked above">
            delete
          </Action>
          <Action aria-pressed={showingAll} onClick={onShowAll} disabled={entries.length === 0 && !showingAll}>
            show all
          </Action>
        </Actions>
      </form>

      <Actions>
        <Action onClick={copy} disabled={entries.length === 0}>
          copy json
        </Action>
        <Action
          onClick={() => {
            setJson({ mode: "paste", text: "" });
            say(null);
          }}>
          paste json
        </Action>
      </Actions>

      {json?.mode === "paste" && (
        <form onSubmit={paste}>
          <Input
            aria-label="patterns JSON to paste"
            value={json.text}
            onChange={(event) => setJson({ mode: "paste", text: event.target.value })}
            placeholder="paste patterns JSON"
            autoComplete="off"
            spellCheck={false}
            autoFocus
          />
          <Actions>
            <Action type="submit" disabled={!json.text.trim()}>
              add
            </Action>
            <Action onClick={() => setJson(null)}>cancel</Action>
          </Actions>
        </form>
      )}

      {json?.mode === "copy" && (
        <div>
          <Input
            aria-label="patterns JSON to copy"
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

      <Hint>keys: s save · a show all</Hint>
    </>
  );
}
