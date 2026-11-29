/*
 * The seventeen wallpaper groups, from January's `my-sketches/lib/wallpaper-groups.js`, ported as written: each group's
 * lattice, the symmetry transforms that tile its cell, and its fundamental domain, with renderers for a pattern and
 * for its lattice. Used by Genuary 2026, day 17.
 */

export interface Transform {
  tx: number;
  ty: number;
  rotation: number;
  reflectX: boolean;
  reflectY: boolean;
}

interface Vector {
  x: number;
  y: number;
}

export interface WallpaperGroup {
  name: string;
  orbifold: string;
  lattice: string;
  description: string;
  getLatticeVectors: (cellW: number, cellH: number, angle?: number) => { a: Vector; b: Vector };
  getTransforms: () => Transform[];
  getFundamentalDomain: (cellW: number, cellH: number) => { width: number; height: number };
}

interface PatternOptions {
  group: string;
  cellSize: number;
  width: number;
  height: number;
  drawMotif: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
}

interface GridOptions {
  group: string;
  cellSize: number;
  width: number;
  height: number;
  gridColor?: string;
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Create a transformation object
 * @param {number} tx - Translation X (relative to cell)
 * @param {number} ty - Translation Y (relative to cell)
 * @param {number} rotation - Rotation angle in radians
 * @param {boolean} reflectX - Reflect across X axis
 * @param {boolean} reflectY - Reflect across Y axis
 */
function transform(tx = 0, ty = 0, rotation = 0, reflectX = false, reflectY = false): Transform {
  return { tx, ty, rotation, reflectX, reflectY };
}

/**
 * Apply a transformation to the canvas context
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} t - Transformation object
 * @param {number} cellW - Cell width
 * @param {number} cellH - Cell height
 */
export function applyTransform(ctx: CanvasRenderingContext2D, t: Transform, cellW: number, cellH: number): void {
  ctx.translate(t.tx * cellW, t.ty * cellH);
  if (t.rotation !== 0) {
    ctx.rotate(t.rotation);
  }
  if (t.reflectX) {
    ctx.scale(-1, 1);
  }
  if (t.reflectY) {
    ctx.scale(1, -1);
  }
}

// ============================================================================
// OBLIQUE LATTICE GROUPS (p1, p2)
// ============================================================================

/**
 * Group p1 (o) - Translations only
 * The simplest wallpaper group with no rotations, reflections, or glide reflections.
 */
const p1: WallpaperGroup = {
  name: "p1",
  orbifold: "o",
  lattice: "oblique",
  description: "Translations only",

  // Lattice can be any parallelogram
  getLatticeVectors: (cellW, cellH, angle = Math.PI / 6) => ({
    a: { x: cellW, y: 0 },
    b: { x: cellH * Math.cos(angle), y: cellH * Math.sin(angle) }
  }),

  // Single identity transform - just draw the motif once per cell
  getTransforms: () => [transform(0, 0, 0, false, false)],

  // Fundamental domain is the entire cell
  getFundamentalDomain: (cellW, cellH) => ({
    width: cellW,
    height: cellH
  })
};

/**
 * Group p2 (2222) - Four 180° rotation centers
 * Has 2-fold rotational symmetry at four distinct points.
 */
const p2: WallpaperGroup = {
  name: "p2",
  orbifold: "2222",
  lattice: "oblique",
  description: "Four 180° rotation centers",

  getLatticeVectors: (cellW, cellH) => ({
    a: { x: cellW, y: 0 },
    b: { x: 0, y: cellH }
  }),

  getTransforms: () => [transform(0, 0, 0, false, false), transform(0.5, 0.5, Math.PI, false, false)],

  getFundamentalDomain: (cellW, cellH) => ({
    width: cellW / 2,
    height: cellH
  })
};

// ============================================================================
// RECTANGULAR LATTICE GROUPS (pm, pg, pmm, pmg, pgg)
// ============================================================================

/**
 * Group pm (**) - Parallel mirror lines
 * Has reflection axes, all parallel. No rotations.
 */
const pm: WallpaperGroup = {
  name: "pm",
  orbifold: "**",
  lattice: "rectangular",
  description: "Parallel mirror lines",

  getLatticeVectors: (cellW, cellH) => ({
    a: { x: cellW, y: 0 },
    b: { x: 0, y: cellH }
  }),

  getTransforms: () => [
    transform(0, 0, 0, false, false),
    transform(1, 0, 0, true, false) // Reflect across vertical axis
  ],

  getFundamentalDomain: (cellW, cellH) => ({
    width: cellW / 2,
    height: cellH
  })
};

/**
 * Group pg (××) - Parallel glide reflections
 * Has glide reflection axes, all parallel. No rotations or pure reflections.
 */
const pg: WallpaperGroup = {
  name: "pg",
  orbifold: "××",
  lattice: "rectangular",
  description: "Parallel glide reflections",

  getLatticeVectors: (cellW, cellH) => ({
    a: { x: cellW, y: 0 },
    b: { x: 0, y: cellH }
  }),

  getTransforms: () => [
    transform(0, 0, 0, false, false),
    transform(0.5, 0, 0, true, false) // Glide: reflect + translate
  ],

  getFundamentalDomain: (cellW, cellH) => ({
    width: cellW / 2,
    height: cellH
  })
};

/**
 * Group pmm (*2222) - Perpendicular mirrors, four 180° rotations
 * Has reflection axes in two perpendicular directions.
 */
const pmm: WallpaperGroup = {
  name: "pmm",
  orbifold: "*2222",
  lattice: "rectangular",
  description: "Perpendicular mirrors",

  getLatticeVectors: (cellW, cellH) => ({
    a: { x: cellW, y: 0 },
    b: { x: 0, y: cellH }
  }),

  getTransforms: () => [
    transform(0, 0, 0, false, false),
    transform(1, 0, 0, true, false), // Reflect X
    transform(0, 1, 0, false, true), // Reflect Y
    transform(1, 1, 0, true, true) // Reflect both
  ],

  getFundamentalDomain: (cellW, cellH) => ({
    width: cellW / 2,
    height: cellH / 2
  })
};

/**
 * Group pmg (22*) - One mirror direction, glide perpendicular, two 180° rotations
 */
const pmg: WallpaperGroup = {
  name: "pmg",
  orbifold: "22*",
  lattice: "rectangular",
  description: "Mirror + perpendicular glide",

  getLatticeVectors: (cellW, cellH) => ({
    a: { x: cellW, y: 0 },
    b: { x: 0, y: cellH }
  }),

  getTransforms: () => [
    transform(0, 0, 0, false, false),
    transform(1, 0, 0, true, false), // Reflect X
    transform(0.5, 0.5, Math.PI, false, false), // 180° rotation
    transform(0.5, 0.5, Math.PI, true, false) // 180° rotation + reflect
  ],

  getFundamentalDomain: (cellW, cellH) => ({
    width: cellW / 2,
    height: cellH / 2
  })
};

/**
 * Group pgg (22×) - Perpendicular glide reflections, two 180° rotations
 * No pure reflections.
 */
const pgg: WallpaperGroup = {
  name: "pgg",
  orbifold: "22×",
  lattice: "rectangular",
  description: "Perpendicular glides",

  getLatticeVectors: (cellW, cellH) => ({
    a: { x: cellW, y: 0 },
    b: { x: 0, y: cellH }
  }),

  getTransforms: () => [
    transform(0, 0, 0, false, false),
    transform(0.5, 0.5, Math.PI, false, false), // 180° rotation at center
    transform(0.5, 0, 0, true, false), // Glide X
    transform(0, 0.5, 0, false, true) // Glide Y
  ],

  getFundamentalDomain: (cellW, cellH) => ({
    width: cellW / 2,
    height: cellH / 2
  })
};

// ============================================================================
// RHOMBIC LATTICE GROUPS (cm, cmm)
// ============================================================================

/**
 * Group cm (*×) - Mirrors and glide reflections
 * Staggered rows with vertical mirror symmetry.
 */
const cm: WallpaperGroup = {
  name: "cm",
  orbifold: "*×",
  lattice: "rhombic",
  description: "Mirrors + glide reflections",

  getLatticeVectors: (cellW, cellH) => ({
    a: { x: cellW, y: 0 },
    b: { x: cellW / 2, y: cellH } // Staggered
  }),

  getTransforms: () => [
    transform(0, 0, 0, false, false),
    transform(0, 0, 0, true, false) // Reflect across vertical
  ],

  getFundamentalDomain: (cellW, cellH) => ({
    width: cellW / 2,
    height: cellH
  })
};

/**
 * Group cmm (2*22) - Perpendicular mirrors, 180° rotations (centered cell)
 * Like pmm but with a rhombic lattice.
 */
const cmm: WallpaperGroup = {
  name: "cmm",
  orbifold: "2*22",
  lattice: "rhombic",
  description: "Centered rectangular symmetry",

  getLatticeVectors: (cellW, cellH) => ({
    a: { x: cellW, y: 0 },
    b: { x: cellW / 2, y: cellH } // Staggered
  }),

  getTransforms: () => [
    transform(0, 0, 0, false, false),
    transform(0, 0, 0, true, false), // Reflect X
    transform(0, 0, 0, false, true), // Reflect Y
    transform(0, 0, Math.PI, false, false) // 180° rotation
  ],

  getFundamentalDomain: (cellW, cellH) => ({
    width: cellW / 2,
    height: cellH / 2
  })
};

// ============================================================================
// SQUARE LATTICE GROUPS (p4, p4m, p4g)
// ============================================================================

/**
 * Group p4 (442) - 90° and 180° rotations
 * No reflections.
 */
const p4: WallpaperGroup = {
  name: "p4",
  orbifold: "442",
  lattice: "square",
  description: "90° and 180° rotations",

  getLatticeVectors: (cellW) => ({
    a: { x: cellW, y: 0 },
    b: { x: 0, y: cellW } // Square: use cellW for both
  }),

  getTransforms: () => [
    transform(0.5, 0.5, 0, false, false),
    transform(0.5, 0.5, Math.PI / 2, false, false),
    transform(0.5, 0.5, Math.PI, false, false),
    transform(0.5, 0.5, (3 * Math.PI) / 2, false, false)
  ],

  getFundamentalDomain: (cellW) => ({
    width: cellW / 2,
    height: cellW / 2
  })
};

/**
 * Group p4m (*442) - 90° rotations with 4 mirror directions
 * Full square symmetry.
 */
const p4m: WallpaperGroup = {
  name: "p4m",
  orbifold: "*442",
  lattice: "square",
  description: "90° rotations + 4 mirrors",

  getLatticeVectors: (cellW) => ({
    a: { x: cellW, y: 0 },
    b: { x: 0, y: cellW }
  }),

  getTransforms: () => [
    // Four rotations
    transform(0.5, 0.5, 0, false, false),
    transform(0.5, 0.5, Math.PI / 2, false, false),
    transform(0.5, 0.5, Math.PI, false, false),
    transform(0.5, 0.5, (3 * Math.PI) / 2, false, false),
    // Four reflections (diagonal mirror)
    transform(0.5, 0.5, 0, true, false),
    transform(0.5, 0.5, Math.PI / 2, true, false),
    transform(0.5, 0.5, Math.PI, true, false),
    transform(0.5, 0.5, (3 * Math.PI) / 2, true, false)
  ],

  getFundamentalDomain: (cellW) => ({
    width: cellW / 2,
    height: cellW / 4
  })
};

/**
 * Group p4g (4*2) - 90° rotations with 2 mirror directions
 * Checkerboard of rotated squares.
 */
const p4g: WallpaperGroup = {
  name: "p4g",
  orbifold: "4*2",
  lattice: "square",
  description: "90° rotations + 2 mirrors",

  getLatticeVectors: (cellW) => ({
    a: { x: cellW, y: 0 },
    b: { x: 0, y: cellW }
  }),

  getTransforms: () => [
    // Four rotations at corner
    transform(0, 0, 0, false, false),
    transform(0, 0, Math.PI / 2, false, false),
    transform(0, 0, Math.PI, false, false),
    transform(0, 0, (3 * Math.PI) / 2, false, false),
    // Reflected versions
    transform(0, 0, 0, true, false),
    transform(0, 0, Math.PI / 2, true, false),
    transform(0, 0, Math.PI, true, false),
    transform(0, 0, (3 * Math.PI) / 2, true, false)
  ],

  getFundamentalDomain: (cellW) => ({
    width: cellW / 2,
    height: cellW / 4
  })
};

// ============================================================================
// HEXAGONAL LATTICE GROUPS (p3, p3m1, p31m, p6, p6m)
// ============================================================================

const HEX_ANGLE = Math.PI / 3; // 60 degrees

/**
 * Group p3 (333) - Three 120° rotation centers
 * No reflections.
 */
const p3: WallpaperGroup = {
  name: "p3",
  orbifold: "333",
  lattice: "hexagonal",
  description: "Three 120° rotations",

  getLatticeVectors: (cellW) => ({
    a: { x: cellW, y: 0 },
    b: { x: cellW * Math.cos(HEX_ANGLE), y: cellW * Math.sin(HEX_ANGLE) }
  }),

  getTransforms: () => [
    transform(0, 0, 0, false, false),
    transform(0, 0, (2 * Math.PI) / 3, false, false),
    transform(0, 0, (4 * Math.PI) / 3, false, false)
  ],

  getFundamentalDomain: (cellW) => ({
    width: cellW,
    height: (cellW * Math.sin(HEX_ANGLE)) / 3
  })
};

/**
 * Group p3m1 (*333) - 120° rotations with 3 mirrors through rotation centers
 */
const p3m1: WallpaperGroup = {
  name: "p3m1",
  orbifold: "*333",
  lattice: "hexagonal",
  description: "120° rotations + 3 mirrors (through centers)",

  getLatticeVectors: (cellW) => ({
    a: { x: cellW, y: 0 },
    b: { x: cellW * Math.cos(HEX_ANGLE), y: cellW * Math.sin(HEX_ANGLE) }
  }),

  getTransforms: () => [
    // Three rotations
    transform(0, 0, 0, false, false),
    transform(0, 0, (2 * Math.PI) / 3, false, false),
    transform(0, 0, (4 * Math.PI) / 3, false, false),
    // Three reflections
    transform(0, 0, 0, true, false),
    transform(0, 0, (2 * Math.PI) / 3, true, false),
    transform(0, 0, (4 * Math.PI) / 3, true, false)
  ],

  getFundamentalDomain: (cellW) => ({
    width: cellW / 2,
    height: (cellW * Math.sin(HEX_ANGLE)) / 3
  })
};

/**
 * Group p31m (3*3) - 120° rotations with 3 mirrors between rotation centers
 */
const p31m: WallpaperGroup = {
  name: "p31m",
  orbifold: "3*3",
  lattice: "hexagonal",
  description: "120° rotations + 3 mirrors (between centers)",

  getLatticeVectors: (cellW) => ({
    a: { x: cellW, y: 0 },
    b: { x: cellW * Math.cos(HEX_ANGLE), y: cellW * Math.sin(HEX_ANGLE) }
  }),

  getTransforms: () => [
    // Three rotations
    transform(0, 0, 0, false, false),
    transform(0, 0, (2 * Math.PI) / 3, false, false),
    transform(0, 0, (4 * Math.PI) / 3, false, false),
    // Three reflections (offset angle)
    transform(0, 0, Math.PI / 3, true, false),
    transform(0, 0, Math.PI, true, false),
    transform(0, 0, (5 * Math.PI) / 3, true, false)
  ],

  getFundamentalDomain: (cellW) => ({
    width: cellW / 2,
    height: (cellW * Math.sin(HEX_ANGLE)) / 3
  })
};

/**
 * Group p6 (632) - 60°, 120°, and 180° rotations
 * No reflections.
 */
const p6: WallpaperGroup = {
  name: "p6",
  orbifold: "632",
  lattice: "hexagonal",
  description: "60°, 120°, 180° rotations",

  getLatticeVectors: (cellW) => ({
    a: { x: cellW, y: 0 },
    b: { x: cellW * Math.cos(HEX_ANGLE), y: cellW * Math.sin(HEX_ANGLE) }
  }),

  getTransforms: () => [
    transform(0, 0, 0, false, false),
    transform(0, 0, Math.PI / 3, false, false),
    transform(0, 0, (2 * Math.PI) / 3, false, false),
    transform(0, 0, Math.PI, false, false),
    transform(0, 0, (4 * Math.PI) / 3, false, false),
    transform(0, 0, (5 * Math.PI) / 3, false, false)
  ],

  getFundamentalDomain: (cellW) => ({
    width: cellW,
    height: (cellW * Math.sin(HEX_ANGLE)) / 6
  })
};

/**
 * Group p6m (*632) - 60° rotations with 6 mirror directions
 * Maximum symmetry for the plane.
 */
const p6m: WallpaperGroup = {
  name: "p6m",
  orbifold: "*632",
  lattice: "hexagonal",
  description: "60° rotations + 6 mirrors",

  getLatticeVectors: (cellW) => ({
    a: { x: cellW, y: 0 },
    b: { x: cellW * Math.cos(HEX_ANGLE), y: cellW * Math.sin(HEX_ANGLE) }
  }),

  getTransforms: () => [
    // Six rotations
    transform(0, 0, 0, false, false),
    transform(0, 0, Math.PI / 3, false, false),
    transform(0, 0, (2 * Math.PI) / 3, false, false),
    transform(0, 0, Math.PI, false, false),
    transform(0, 0, (4 * Math.PI) / 3, false, false),
    transform(0, 0, (5 * Math.PI) / 3, false, false),
    // Six reflections
    transform(0, 0, 0, true, false),
    transform(0, 0, Math.PI / 3, true, false),
    transform(0, 0, (2 * Math.PI) / 3, true, false),
    transform(0, 0, Math.PI, true, false),
    transform(0, 0, (4 * Math.PI) / 3, true, false),
    transform(0, 0, (5 * Math.PI) / 3, true, false)
  ],

  getFundamentalDomain: (cellW) => ({
    width: cellW / 2,
    height: (cellW * Math.sin(HEX_ANGLE)) / 6
  })
};

// ============================================================================
// GROUP COLLECTION AND UTILITIES
// ============================================================================

/**
 * All 17 wallpaper groups, organized by lattice type
 */
export const GROUPS: Record<string, WallpaperGroup> = {
  // Oblique lattice
  p1,
  p2,
  // Rectangular lattice
  pm,
  pg,
  pmm,
  pmg,
  pgg,
  // Rhombic lattice
  cm,
  cmm,
  // Square lattice
  p4,
  p4m,
  p4g,
  // Hexagonal lattice
  p3,
  p3m1,
  p31m,
  p6,
  p6m
};

/**
 * Get array of all group names
 */
export const GROUP_NAMES = Object.keys(GROUPS);

/**
 * Get group by name
 * @param {string} name - Group name (e.g., 'p4m')
 * @returns {Object} Group definition
 */
export function getGroup(name: string): WallpaperGroup {
  return GROUPS[name] || GROUPS.p1;
}

/**
 * Render a tiled pattern using the specified wallpaper group
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {Object} options - Rendering options
 * @param {string} options.group - Group name
 * @param {number} options.cellSize - Size of each cell
 * @param {number} options.width - Canvas width
 * @param {number} options.height - Canvas height
 * @param {Function} options.drawMotif - Function to draw the motif
 */
export function renderPattern(ctx: CanvasRenderingContext2D, options: PatternOptions): void {
  const { group: groupName, cellSize, width, height, drawMotif } = options;

  const group = getGroup(groupName);
  const lattice = group.getLatticeVectors(cellSize, cellSize);
  const transforms = group.getTransforms();
  const domain = group.getFundamentalDomain(cellSize, cellSize);

  // For non-rectangular lattices, we need to calculate proper bounds
  // The lattice vector b may have an x-component that shifts rows
  const bxRatio = lattice.b.x / cellSize; // How much b shifts horizontally per row

  // Calculate how many rows we need based on the y-component of b
  const effectiveRowHeight = Math.abs(lattice.b.y) || cellSize;
  const rows = Math.ceil(height / effectiveRowHeight) + 4;

  // Calculate columns needed, accounting for the horizontal shift of b
  const cols = Math.ceil(width / cellSize) + 4;

  // Extra columns needed to cover corners when b has x-component
  const extraCols = Math.ceil(Math.abs(bxRatio) * rows) + 2;

  // Draw each cell with expanded bounds
  for (let i = -cols - extraCols; i <= cols + extraCols; i++) {
    for (let j = -rows; j <= rows; j++) {
      // Calculate cell origin using lattice vectors
      const cellX = i * lattice.a.x + j * lattice.b.x;
      const cellY = i * lattice.a.y + j * lattice.b.y;

      // Skip cells that are completely outside the visible area (with margin)
      const margin = cellSize * 2;
      if (cellX < -margin || cellX > width + margin || cellY < -margin || cellY > height + margin) {
        continue;
      }

      // Apply each symmetry transform
      for (const t of transforms) {
        ctx.save();
        ctx.translate(cellX, cellY);
        applyTransform(ctx, t, cellSize, cellSize);
        drawMotif(ctx, domain.width, domain.height);
        ctx.restore();
      }
    }
  }
}

/**
 * Draw a grid overlay showing the lattice structure
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} options
 */
export function renderGrid(ctx: CanvasRenderingContext2D, options: GridOptions): void {
  const { group: groupName, cellSize, width, height, gridColor = "rgba(255, 255, 255, 0.2)" } = options;

  const group = getGroup(groupName);
  const lattice = group.getLatticeVectors(cellSize, cellSize);

  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 1;

  // Calculate proper bounds for all lattice types
  const bxRatio = lattice.b.x / cellSize;
  const effectiveRowHeight = Math.abs(lattice.b.y) || cellSize;
  const rows = Math.ceil(height / effectiveRowHeight) + 4;
  const cols = Math.ceil(width / cellSize) + 4;
  const extraCols = Math.ceil(Math.abs(bxRatio) * rows) + 2;

  // Draw lattice lines
  ctx.beginPath();

  // Lines along the 'a' direction
  for (let i = -cols - extraCols; i <= cols + extraCols; i++) {
    const x1 = i * lattice.a.x - rows * lattice.b.x;
    const y1 = i * lattice.a.y - rows * lattice.b.y;
    const x2 = i * lattice.a.x + rows * lattice.b.x;
    const y2 = i * lattice.a.y + rows * lattice.b.y;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }

  // Lines along the 'b' direction
  for (let j = -rows; j <= rows; j++) {
    const x1 = -(cols + extraCols) * lattice.a.x + j * lattice.b.x;
    const y1 = -(cols + extraCols) * lattice.a.y + j * lattice.b.y;
    const x2 = (cols + extraCols) * lattice.a.x + j * lattice.b.x;
    const y2 = (cols + extraCols) * lattice.a.y + j * lattice.b.y;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
}
