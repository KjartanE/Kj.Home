import { PLOTTER, type Plotter } from "@/lib/gcode";
import type { Complexity } from "./grammar";
import { FIRST_NUMBER, FROM_NUMBER, type FormName, type LookName, type SymmetryName } from "./stave";

/** The Stave Book's settings: what its Controls change and what its Saved state keeps. */
export interface StaveBookSettings {
  /** The stave's number, which seeds whatever the rest leave free. */
  number: number;
  form: FormName | typeof FROM_NUMBER;
  symmetry: SymmetryName | typeof FROM_NUMBER;
  complexity: Complexity;
  /** Bands of the stave's made-up script, where the manuscripts write runes. */
  writing: boolean;
  look: LookName;
  /** Four staves ruled into cells, as Huld's pages set them. */
  page: boolean;
  /** The Note shown, from 0. */
  note: number;
  /** The plotter the G-code is for. */
  plotter: Plotter;
}

export const DEFAULTS: StaveBookSettings = {
  number: FIRST_NUMBER,
  form: FROM_NUMBER,
  symmetry: FROM_NUMBER,
  complexity: 3,
  writing: true,
  look: "drafted",
  page: false,
  note: 0,
  plotter: PLOTTER
};
