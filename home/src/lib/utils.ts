import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge, told the theme's own type sizes. Not knowing them, it takes `text-chrome` and `text-label` for
 * colours, and drops the size from a class list that also sets one, such as `text-chrome text-ink`.
 */
const twMerge = extendTailwindMerge({
  extend: { classGroups: { "font-size": [{ text: ["chrome", "label"] }] } }
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
