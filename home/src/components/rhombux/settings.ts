import { LOOK_NAMES, type LookName } from "./draw";
import { GAME_NAMES, PUZZLE_NAMES, levelNumber, type GameName, type PuzzleName } from "./games";

/** Where the Stage looks at a game: a pan in CSS pixels, and a zoom on the size that fits its board. */
export interface RhombuxView {
  panX: number;
  panY: number;
  zoom: number;
}

/** The Rhombux Sketch's settings: what its Controls change and what its Saved state keeps. Never the moves. */
export interface RhombuxSettings {
  game: GameName;
  look: LookName;
  /** On, the board is drawn over the Paper's ruling; off, on the look's own ground. */
  grid: boolean;
  /** Each puzzle's level. */
  levels: Record<PuzzleName, number>;
  /** Each game's view, kept while another is showing. */
  views: Record<GameName, RhombuxView>;
}

export const START_VIEW: RhombuxView = { panX: 0, panY: 0, zoom: 1 };

/** It opens on Roll, shaded in ink, every puzzle at its first level. */
export const DEFAULTS: RhombuxSettings = {
  game: "roll",
  look: "shaded",
  grid: true,
  levels: { goal: 1, block: 1, fill: 1 },
  views: { roll: START_VIEW, goal: START_VIEW, block: START_VIEW, fill: START_VIEW }
};

export const ZOOM = { min: 0.25, max: 4 };

const viewOf = (view: RhombuxView): RhombuxView =>
  Number.isFinite(view.panX) && Number.isFinite(view.panY) && Number.isFinite(view.zoom)
    ? { ...view, zoom: Math.min(ZOOM.max, Math.max(ZOOM.min, view.zoom)) }
    : START_VIEW;

/**
 * Saved settings as the Sketch can use them. A save is fitted to the defaults' types already, but a string can name a
 * game or look this Sketch doesn't have, a level can be out of range, a view can have lost its numbers.
 */
export function usable(settings: RhombuxSettings): RhombuxSettings {
  return {
    game: GAME_NAMES.includes(settings.game) ? settings.game : DEFAULTS.game,
    look: LOOK_NAMES.includes(settings.look) ? settings.look : DEFAULTS.look,
    grid: settings.grid,
    levels: Object.fromEntries(PUZZLE_NAMES.map((name) => [name, levelNumber(settings.levels[name])])) as Record<
      PuzzleName,
      number
    >,
    views: Object.fromEntries(GAME_NAMES.map((name) => [name, viewOf(settings.views[name])])) as Record<
      GameName,
      RhombuxView
    >
  };
}
