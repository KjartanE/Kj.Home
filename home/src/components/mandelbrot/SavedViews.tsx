"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { useStageKeydown } from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Field, Hint } from "@/components/ui/controls";
import { Input } from "@/components/ui/input";
import { formatZoom } from "./coordinates";
import type { Explorer } from "./explorer";
import { NAME_LENGTH, type SavedView, loadViews, parseViews, storeViews, viewsToJson } from "./views";

const NOT_VIEWS = "that isn't a view or a list of views";

/** The JSON being pasted in, or shown to copy by hand when the clipboard refuses. */
type JsonBox = { mode: "paste"; text: string } | { mode: "copy"; text: string } | null;

interface SavedViewsProps {
  explorer: RefObject<Explorer | null>;
  say: (message: string | null) => void;
}

/**
 * The visitor's saved views (Presets, kept in their browser), in the order they saved them: pick
 * one to go back to it. The list copies out as JSON and pastes back in, here or in another browser.
 */
export function SavedViews({ explorer, say }: SavedViewsProps) {
  const [views, setViews] = useState<SavedView[]>(loadViews);
  const [selected, setSelected] = useState<number | null>(null);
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

  const keep = (next: SavedView[]) => {
    setViews(next);
    storeViews(next);
  };
  const defaultName = (offset = 0) => `view ${views.length + offset + 1}`;

  const save = () => {
    const view = explorer.current?.getView();
    if (!view) return;
    const entry = { name: name.trim().slice(0, NAME_LENGTH) || defaultName(), ...view };
    keep([...views, entry]);
    setSelected(views.length);
    setName("");
    say(`saved ${entry.name}`);
  };

  const go = (index: number) => {
    explorer.current?.goTo(views[index]);
    setSelected(index);
    say(null);
  };

  const remove = () => {
    if (selected === null || !views[selected]) return;
    const gone = views[selected];
    keep(views.filter((_, index) => index !== selected));
    setSelected(null);
    say(`deleted ${gone.name}`);
  };

  const copy = () => {
    const copyByHand = () => {
      if (!mounted.current) return;
      setJson({ mode: "copy", text: viewsToJson(views, false) });
      say("couldn't copy: select it below");
    };
    setJson(null);
    if (!navigator.clipboard?.writeText) {
      copyByHand();
      return;
    }
    navigator.clipboard.writeText(viewsToJson(views)).then(() => {
      if (mounted.current) say(views.length === 1 ? "copied 1 view" : `copied ${views.length} views`);
    }, copyByHand);
  };

  const paste = (event: FormEvent) => {
    event.preventDefault();
    if (json?.mode !== "paste") return;
    const pasted = parseViews(json.text, defaultName);
    if (!pasted?.length) {
      say(NOT_VIEWS);
      return;
    }
    keep([...views, ...pasted]);
    setJson(null);
    if (pasted.length === 1) {
      // One view pasted: go there too.
      explorer.current?.goTo(pasted[0]);
      setSelected(views.length);
      say(`added ${pasted[0].name}`);
    } else {
      setSelected(null);
      say(`added ${pasted.length} views`);
    }
  };

  useStageKeydown((event) => {
    if ((event.key === "s" || event.key === "S") && !event.repeat) {
      save();
      event.preventDefault();
    }
  });

  return (
    <ControlGroup title="saved views">
      {views.map((view, index) => (
        <Action
          key={index}
          aria-pressed={index === selected}
          onClick={() => go(index)}
          title={`go to ${view.name}`}
          className="grid w-full grid-cols-[2ch_minmax(0,1fr)_auto] gap-x-[1ch] text-left">
          <span className="text-ink-soft">{String(index + 1).padStart(2, "0")}</span>
          <span className="truncate">{view.name}</span>
          <span className="text-ink-soft tabular-nums">{formatZoom(view.zoomLog2)}</span>
        </Action>
      ))}
      {views.length === 0 && <Hint>none yet</Hint>}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}>
        <Field label="save as" htmlFor={nameId}>
          <Input
            id={nameId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={defaultName()}
            maxLength={NAME_LENGTH}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Actions>
          <Action type="submit">save</Action>
          <Action onClick={remove} disabled={selected === null} title="delete the saved view picked above">
            delete
          </Action>
        </Actions>
      </form>

      <Actions>
        <Action onClick={copy} disabled={views.length === 0}>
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
            aria-label="saved views JSON to paste"
            value={json.text}
            onChange={(event) => setJson({ mode: "paste", text: event.target.value })}
            placeholder="paste views JSON"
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
            aria-label="saved views JSON to copy"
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
    </ControlGroup>
  );
}
