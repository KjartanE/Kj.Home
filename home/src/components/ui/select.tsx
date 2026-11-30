"use client";

import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";

import { cn } from "@/lib/utils";
import { Field } from "./controls";

/**
 * A plain dropdown: a 1px ink box with the choice and a ▾, opening an ink-bordered list on Paper. The box is
 * drawn on the Paper's rules the same way as Input, and each option in the list is one 24px line.
 */

const Select = SelectPrimitive.Root;

const SelectGroup = SelectPrimitive.Group;

const SelectValue = SelectPrimitive.Value;

const SelectTrigger = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Trigger
    ref={ref}
    className={cn(
      "-mb-px flex h-[calc(1.5rem+1px)] w-[calc(100%+1px)] cursor-pointer items-start justify-between gap-2 border border-ink bg-transparent px-[calc(0.5rem-1px)] pb-px text-left leading-[calc(1.5rem-2px)] whitespace-nowrap data-disabled:cursor-default data-disabled:text-ink-soft data-placeholder:text-ink-soft [&>span]:truncate",
      className
    )}
    {...props}>
    {children}
    <SelectPrimitive.Icon aria-hidden="true">▾</SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>
));
SelectTrigger.displayName = SelectPrimitive.Trigger.displayName;

const SelectScrollUpButton = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.ScrollUpButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollUpButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollUpButton ref={ref} className={cn("flex justify-center", className)} {...props}>
    ▴
  </SelectPrimitive.ScrollUpButton>
));
SelectScrollUpButton.displayName = SelectPrimitive.ScrollUpButton.displayName;

const SelectScrollDownButton = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.ScrollDownButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollDownButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollDownButton ref={ref} className={cn("flex justify-center", className)} {...props}>
    ▾
  </SelectPrimitive.ScrollDownButton>
));
SelectScrollDownButton.displayName = SelectPrimitive.ScrollDownButton.displayName;

const SelectContent = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>
>(({ className, children, position = "popper", ...props }, ref) => (
  <SelectPrimitive.Portal>
    <SelectPrimitive.Content
      ref={ref}
      className={cn(
        // Up to twenty lines, as many as fit on the screen: a list of fifteen opens whole.
        "relative z-50 max-h-[min(30rem,var(--radix-select-content-available-height))] min-w-32 overflow-hidden border border-ink bg-paper font-mono text-chrome text-ink",
        className
      )}
      position={position}
      sideOffset={position === "popper" ? 2 : undefined}
      {...props}>
      <SelectScrollUpButton />
      <SelectPrimitive.Viewport
        className={cn(
          "py-1",
          // Inside the list's 1px border, so the list is at least as wide as the box and both its sides fall on the box's.
          position === "popper" &&
            "h-(--radix-select-trigger-height) w-full min-w-[calc(var(--radix-select-trigger-width)-2px)]"
        )}>
        {children}
      </SelectPrimitive.Viewport>
      <SelectScrollDownButton />
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>
));
SelectContent.displayName = SelectPrimitive.Content.displayName;

const SelectLabel = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Label>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.Label ref={ref} className={cn("px-2 py-1 text-ink-soft", className)} {...props} />
));
SelectLabel.displayName = SelectPrimitive.Label.displayName;

const SelectItem = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Item
    ref={ref}
    className={cn(
      "relative flex w-full cursor-pointer items-center pr-2 pl-[3ch] outline-none select-none data-disabled:cursor-default data-disabled:text-ink-soft",
      className
    )}
    {...props}>
    <span aria-hidden="true" className="absolute left-[1ch]">
      <SelectPrimitive.ItemIndicator>▸</SelectPrimitive.ItemIndicator>
    </span>
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
  </SelectPrimitive.Item>
));
SelectItem.displayName = SelectPrimitive.Item.displayName;

const SelectSeparator = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.Separator ref={ref} className={cn("my-1 h-px bg-ink", className)} {...props} />
));
SelectSeparator.displayName = SelectPrimitive.Separator.displayName;

interface SelectFieldProps<T extends string> {
  /** What it picks: `fills`. Printed in the label column, or with `wide` only read out by screen readers. */
  label: string;
  /**
   * The box takes the whole row and its label isn't printed: for a pick a section is about, such as its presets,
   * standing under the section's title, where names too long for the box beside a label still fit.
   */
  wide?: boolean;
  /** The option in use, or "" when none is: the box then shows `placeholder`, soft. */
  value: T | "";
  options: readonly T[];
  /** How an option reads, in the box and in the list. Defaults to the option as it is. */
  format?: (option: T) => string;
  onChange: (option: T) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * A dropdown whose box always shows the option in use: `fills  [ tone ▾ ]`, the list marking it ▸ when open. When the
 * settings are none of its options (a preset picked, then changed), the box says so with its placeholder.
 */
function SelectField<T extends string>({
  label,
  wide = false,
  value,
  options,
  format = (option) => option,
  onChange,
  placeholder,
  disabled,
  className
}: SelectFieldProps<T>) {
  const id = React.useId();
  const select = (
    // Radix hands back the value of one of the items below, so it is one of `options`.
    <Select value={value} onValueChange={(option) => onChange(option as T)} disabled={disabled}>
      <SelectTrigger id={id} aria-label={wide ? label : undefined}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {format(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  return wide ? (
    <div className={className}>{select}</div>
  ) : (
    <Field label={label} htmlFor={id} className={className}>
      {select}
    </Field>
  );
}

export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
  SelectScrollUpButton,
  SelectScrollDownButton,
  SelectField
};
