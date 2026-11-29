import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 9, "Crazy automaton": every elementary cellular automaton, 25 at a time in a 5 by 5 grid of
 * panels, each grown row by row from one live cell; a batch grows to the bottom, rests, and gives way to the next 25
 * rules, until rule 250's batch. Ported from the January sketch as written. January took a step each frame it drew;
 * here it steps sixty times a second of play, as at January's sixty frames a second.
 */

const GRID_COLS = 5;
const GRID_ROWS = 5;
const NUM_PANELS = GRID_COLS * GRID_ROWS;
const CELL_SIZE = 5;
const PAUSE_FRAMES = 30;
const END_RULE = 250;
const ROWS_PER_FRAME = 2;

export const STEPS_PER_SECOND = 60;
/** Steps the whole run takes, every batch from rule 0 to rule 250: each grows for forty and rests for thirty. */
export const STEPS = 11 * (40 + PAUSE_FRAMES);
export const SIZE = 2048;

export const SETTINGS: PortSettings = {
  dimensions: [SIZE, SIZE],
  animate: true,
  fps: STEPS_PER_SECOND,
  duration: STEPS / STEPS_PER_SECOND,
  loop: false
};

interface Panel {
  rule: number;
  grid: number[][];
}

export interface Automata {
  panels: Panel[];
  panelCols: number;
  panelRows: number;
  pauseCounter: number;
  isComplete: boolean;
  startRule: number;
  isFinished: boolean;
}

/** A rule's number as its eight outcomes, one per neighbourhood. */
function ruleTable(rule: number): number[] {
  return Array.from({ length: 8 }, (_, i) => (rule >> i) & 1);
}

function resetPanels(state: Automata, rule: number) {
  state.panels = Array.from({ length: NUM_PANELS }, (_, i) => {
    const firstRow = new Array(state.panelCols).fill(0);
    firstRow[Math.floor(state.panelCols / 2)] = 1;
    return { rule: (rule + i) % 256, grid: [firstRow] };
  });
  state.isComplete = false;
  state.pauseCounter = 0;
}

/** The first batch, rules 0 to 24, each panel a single live cell in its middle. */
export function createAutomata(width: number, height: number): Automata {
  const panelCols = Math.floor(Math.floor(width / GRID_COLS) / CELL_SIZE);
  const panelRows = Math.floor(Math.floor(height / GRID_ROWS) / CELL_SIZE);
  const state: Automata = {
    panels: [],
    panelCols,
    panelRows,
    pauseCounter: 0,
    isComplete: false,
    startRule: 0,
    isFinished: false
  };
  resetPanels(state, 0);
  return state;
}

/** One of January's frames: two more rows in every panel, or a frame of rest, or on to the next batch. */
export function stepAutomata(state: Automata): void {
  if (state.isFinished) return;
  if (state.isComplete) {
    state.pauseCounter++;
    if (state.pauseCounter < PAUSE_FRAMES) return;
    if (state.startRule >= END_RULE) {
      state.isFinished = true;
      return;
    }
    state.startRule = Math.min(END_RULE, state.startRule + NUM_PANELS);
    resetPanels(state, state.startRule);
    return;
  }
  const { panelCols, panelRows } = state;
  let allComplete = true;
  for (const panel of state.panels) {
    const table = ruleTable(panel.rule);
    for (let r = 0; r < ROWS_PER_FRAME && panel.grid.length < panelRows; r++) {
      const prev = panel.grid[panel.grid.length - 1];
      panel.grid.push(
        Array.from(
          { length: panelCols },
          (_, i) => table[(prev[(i - 1 + panelCols) % panelCols] << 2) | (prev[i] << 1) | prev[(i + 1) % panelCols]]
        )
      );
    }
    if (panel.grid.length < panelRows) allComplete = false;
  }
  state.isComplete = allComplete;
}

/** The panels as January drew them: black cells on white, grey rules between panels, the batch's first rule faint. */
export function drawAutomata(context: CanvasRenderingContext2D, state: Automata, width: number, height: number): void {
  const panelWidth = Math.floor(width / GRID_COLS);
  const panelHeight = Math.floor(height / GRID_ROWS);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#000000";
  for (let py = 0; py < GRID_ROWS; py++)
    for (let px = 0; px < GRID_COLS; px++) {
      const panel = state.panels[py * GRID_COLS + px];
      if (!panel) continue;
      for (let y = 0; y < panel.grid.length; y++)
        for (let x = 0; x < state.panelCols; x++)
          if (panel.grid[y][x] === 1)
            context.fillRect(px * panelWidth + x * CELL_SIZE, py * panelHeight + y * CELL_SIZE, CELL_SIZE, CELL_SIZE);
    }
  context.strokeStyle = "#bbbbbb";
  context.lineWidth = 4;
  for (let i = 1; i < GRID_COLS; i++) {
    context.beginPath();
    context.moveTo(i * panelWidth, 0);
    context.lineTo(i * panelWidth, height);
    context.stroke();
  }
  for (let i = 1; i < GRID_ROWS; i++) {
    context.beginPath();
    context.moveTo(0, i * panelHeight);
    context.lineTo(width, i * panelHeight);
    context.stroke();
  }
  context.fillStyle = "rgba(0, 0, 0, 0.15)";
  context.font = "bold 64px monospace";
  context.fillText(`${state.startRule}`, 24, 72);
}

/**
 * January's sketch: each frame steps the panels sixty times a second of play since the start, then draws them. Set up
 * at `time`, it runs to that moment first; played over from the start (as at its end), it starts over.
 */
export function sketch(): PortSketch<Port2DProps> {
  return ({ width, height, time }) => {
    let state = createAutomata(width, height);
    let stepped = 0;
    const catchUp = (clock: number) => {
      for (const due = Math.min(STEPS, Math.floor(clock * STEPS_PER_SECOND)); stepped < due; stepped++)
        stepAutomata(state);
    };
    catchUp(time);
    return ({ context, width: w, height: h, time: now }) => {
      if (now === 0 && stepped > 0) {
        state = createAutomata(w, h);
        stepped = 0;
      }
      catchUp(now);
      drawAutomata(context, state, w, h);
    };
  };
}
