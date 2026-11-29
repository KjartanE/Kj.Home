"use client";

import { useId, useState } from "react";
import { toHexColor } from "@/lib/hex-color";
import { Field } from "./controls";
import { Input } from "./input";

/**
 * A Sketch colour written as hex: `bob  [#4ecdc4]`. The Chrome stays ink-only, so there is no
 * swatch; the Sketch itself shows the colour. It applies as soon as what's typed reads as a colour,
 * and leaving the field puts back the colour in use. While not being edited it always shows `value`,
 * so a colour changed elsewhere (a preset, a reset) shows up here too.
 */
export function ColorField({
  label,
  value,
  onChange,
  disabled
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  /** For a colour that doesn't show at the moment, such as a background under the Paper's ruling. */
  disabled?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <Field label={label} htmlFor={id}>
      <Input
        id={id}
        disabled={disabled}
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
