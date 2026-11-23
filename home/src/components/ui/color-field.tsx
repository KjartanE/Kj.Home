"use client";

import { useId, useState } from "react";
import { Field } from "./controls";
import { Input } from "./input";

/** `ff6b6b`, `#FF6B6B` and `#f6b` all read as `#ff6b6b`-style hex; anything else is null. */
export function toHexColor(text: string): string | null {
  let hex = text.trim().toLowerCase();
  if (!hex.startsWith("#")) hex = `#${hex}`;
  if (/^#[0-9a-f]{3}$/.test(hex)) hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  return /^#[0-9a-f]{6}$/.test(hex) ? hex : null;
}

/**
 * A Sketch colour written as hex: `bob  [#4ecdc4]`. The Chrome stays ink-only, so there is no
 * swatch; the Sketch itself shows the colour. It applies as soon as what's typed reads as a colour,
 * and leaving the field puts back the colour in use. While not being edited it always shows `value`,
 * so a colour changed elsewhere (a preset, a reset) shows up here too.
 */
export function ColorField({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <Field label={label} htmlFor={id}>
      <Input
        id={id}
        value={draft ?? value}
        maxLength={7}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => {
          setDraft(event.target.value);
          const hex = toHexColor(event.target.value);
          if (hex) onChange(hex);
        }}
        onBlur={() => setDraft(null)}
      />
    </Field>
  );
}
