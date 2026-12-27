import {
  Cell,
  GameMode,
  GRID_COLS,
  GRID_ROWS,
  LevelDef,
  MAZE_QUOTA,
} from './types';

export interface DifficultyRow {
  readonly level: number;
  readonly wrapMs: number;
  readonly mazeMs: number;
  readonly multiplier: number;
}

/**
 * Exact tuned constants from SKILL.md §5 (verified against difficulty-curve.csv).
 */
export const DIFFICULTY_CURVE: readonly DifficultyRow[] = [
  { level: 1, wrapMs: 185, mazeMs: 195, multiplier: 1 },
  { level: 2, wrapMs: 165, mazeMs: 175, multiplier: 2 },
  { level: 3, wrapMs: 150, mazeMs: 158, multiplier: 3 },
  { level: 4, wrapMs: 136, mazeMs: 143, multiplier: 4 },
  { level: 5, wrapMs: 124, mazeMs: 130, multiplier: 5 },
  { level: 6, wrapMs: 112, mazeMs: 118, multiplier: 6 },
  { level: 7, wrapMs: 102, mazeMs: 107, multiplier: 7 },
  { level: 8, wrapMs: 92, mazeMs: 96, multiplier: 8 },
  { level: 9, wrapMs: 82, mazeMs: 86, multiplier: 9 },
];

export const MAX_LEVEL = 9;

function addRect(set: Set<string>, cells: Cell[], x0: number, y0: number, x1: number, y1: number) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const key = `${x},${y}`;
      if (!set.has(key)) {
        set.add(key);
        cells.push({ x, y });
      }
    }
  }
}

/**
 * Builds deterministic, fair maze walls for Daily Maze levels 1–9.
 * Safe spawn lane around y = 7, x = 6..14 is always kept clear so the player
 * never spawns onto or immediately facing an unavoidable wall.
 */
function buildMazeWalls(level: number, dailySeed: number): Cell[] {
  const set = new Set<string>();
  const walls: Cell[] = [];
  const variant = Math.abs(dailySeed + level * 17) % 3;

  // Add subtle corner border pillars on all maze levels except level 1 outer frame
  if (level >= 1) {
    // Classic solid border with wrap disabled
    addRect(set, walls, 0, 0, GRID_COLS - 1, 0);
    addRect(set, walls, 0, GRID_ROWS - 1, GRID_COLS - 1, GRID_ROWS - 1);
    addRect(set, walls, 0, 0, 0, GRID_ROWS - 1);
    addRect(set, walls, GRID_COLS - 1, 0, GRID_COLS - 1, GRID_ROWS - 1);
  }

  // Interior obstacles scale cleanly by level and rotate by DailySeed
  if (level >= 2) {
    // Twin horizontal bars
    const yOff = variant === 0 ? 4 : variant === 1 ? 3 : 4;
    addRect(set, walls, 4, yOff, 8, yOff);
    addRect(set, walls, 11, GRID_ROWS - 1 - yOff, 15, GRID_ROWS - 1 - yOff);
  }

  if (level >= 3) {
    // Symmetrical pillars
    const yTop = variant === 2 ? 3 : 4;
    addRect(set, walls, 15, yTop, 15, yTop + 2);
    addRect(set, walls, 4, GRID_ROWS - 1 - yTop - 2, 4, GRID_ROWS - 1 - yTop);
  }

  if (level >= 4) {
    // Center split gate (keeps spawn row y=7 wide open horizontally from x=4..15)
    addRect(set, walls, 9, 2, 10, 2);
    addRect(set, walls, 9, 12, 10, 12);
    if (variant !== 1) {
      addRect(set, walls, 6, 10, 6, 11);
      addRect(set, walls, 13, 3, 13, 4);
    } else {
      addRect(set, walls, 7, 3, 7, 4);
      addRect(set, walls, 12, 10, 12, 11);
    }
  }

  if (level >= 6) {
    // Corner brackets
    addRect(set, walls, 2, 2, 3, 2);
    addRect(set, walls, 2, 3, 2, 3);
    addRect(set, walls, GRID_COLS - 3, GRID_ROWS - 3, GRID_COLS - 4, GRID_ROWS - 3);
    addRect(set, walls, GRID_COLS - 3, GRID_ROWS - 4, GRID_COLS - 3, GRID_ROWS - 4);
  }

  if (level >= 8) {
    // Tighter inner rails on mastery tiers
    addRect(set, walls, 8, 5, 11, 5);
    addRect(set, walls, 8, 9, 11, 9);
  }

  // Guarantee safe spawn corridor (head at x=10,y=7 moving RIGHT; body at x=8,9,10)
  return walls.filter((w) => {
    if (w.y === 7 && w.x >= 5 && w.x <= 15) return false;
    return true;
  });
}

export function getLevelDef(mode: GameMode, level: number, seed: number): LevelDef {
  const clamped = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  const row = DIFFICULTY_CURVE[clamped - 1];
  const isMaze = mode === 'MAZE';

  return {
    level: clamped,
    mode,
    cols: GRID_COLS,
    rows: GRID_ROWS,
    tickMs: isMaze ? row.mazeMs : row.wrapMs,
    multiplier: row.multiplier,
    quota: isMaze ? MAZE_QUOTA : null,
    wrapEdges: !isMaze,
    walls: isMaze ? buildMazeWalls(clamped, seed) : [],
  };
}
