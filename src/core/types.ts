export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type GameMode = 'WRAP' | 'MAZE';

export type SkinId = 'lcd' | 'classic' | 'neon';

export type GamePhase = 'START' | 'PLAYING' | 'PAUSED' | 'RESUMING' | 'DYING' | 'GAME_OVER' | 'LEVEL_CLEARED';

export type DpadPosition = 'left' | 'center' | 'right';

export interface Cell {
  readonly x: number;
  readonly y: number;
}

export interface BonusFood {
  readonly cell: Cell;
  readonly ticksLeft: number;
  readonly maxTicks: number;
}

export interface LevelDef {
  readonly level: number;
  readonly mode: GameMode;
  readonly cols: number;
  readonly rows: number;
  readonly tickMs: number;
  readonly multiplier: number;
  readonly quota: number | null;
  readonly wrapEdges: boolean;
  readonly walls: readonly Cell[];
}

export type PowerUpType = 'SPEED' | 'MULTIPLIER' | 'GHOST';

export interface PowerUpPellet {
  readonly type: PowerUpType;
  readonly cell: Cell;
  readonly ticksLeft: number;
  readonly maxTicks: number;
}

export interface ActiveEffect {
  readonly type: PowerUpType;
  readonly ticksLeft: number;
  readonly maxTicks: number;
}

export type GameEvent =
  | { readonly type: 'Moved' }
  | { readonly type: 'AteFood'; readonly score: number; readonly length: number; readonly points: number }
  | { readonly type: 'AteBonus'; readonly points: number; readonly score: number }
  | { readonly type: 'BonusSpawned'; readonly cell: Cell; readonly ticks: number }
  | { readonly type: 'BonusExpired' }
  | { readonly type: 'PowerUpSpawned'; readonly powerUp: PowerUpType; readonly cell: Cell; readonly ticks: number }
  | { readonly type: 'AtePowerUp'; readonly powerUp: PowerUpType; readonly points: number; readonly score: number; readonly durationTicks: number }
  | { readonly type: 'PowerUpExpired'; readonly powerUp: PowerUpType }
  | { readonly type: 'EffectEnded'; readonly powerUp: PowerUpType }
  | { readonly type: 'DiedSelf' }
  | { readonly type: 'DiedWall' }
  | { readonly type: 'LevelCleared'; readonly score: number }
  | { readonly type: 'BoardFilled'; readonly score: number };

export interface ScoreEntry {
  readonly id: string;
  readonly mode: GameMode;
  readonly level: number;
  readonly score: number;
  readonly baseScore?: number;
  readonly streakMultiplier?: number;
  readonly diamonds?: number;
  readonly length: number;
  readonly seed: number;
  readonly dateIso: string;
  readonly label?: string;
}

export type HapticIntensity = 'subtle' | 'standard' | 'strong';
export type ReducedMotionMode = 'auto' | 'on' | 'off';

export interface Settings {
  readonly sound: boolean;
  readonly sfxVolume: number;
  readonly music: boolean;
  readonly vibration: boolean;
  readonly hapticIntensity: HapticIntensity;
  readonly skin: SkinId;
  readonly showDpad: boolean;
  readonly dpadPosition: DpadPosition;
  readonly swipeDeadZone: number;
  readonly crtScanlines: boolean;
  readonly reducedMotion: ReducedMotionMode;
  readonly debugHud: boolean;
}

export interface PlayerStats {
  readonly totalFoods: number;
  readonly totalBonuses: number;
  readonly totalRuns: number;
  readonly bestScore: number;
  readonly bestBaseScore: number;
  readonly bestMazeBaseScore: number;
  readonly bestWrapCount: number;
  readonly bestRunDiamonds: number;
  readonly dailyMazeDays: readonly number[];
  readonly boardFilledCount: number;
  readonly maxMazeLevelCleared: number;
}

export type StreakFlareId = 'none' | 'spark' | 'phosphor' | 'prism' | 'nova';

export interface StreakState {
  readonly currentStreak: number;
  readonly bestStreak: number;
  readonly lastCheckInSeed: number | null;
  readonly history: readonly number[];
}

export interface ReplayTurn {
  readonly t: number;
  readonly d: Direction;
}

export interface RunReplay {
  readonly version: 1;
  readonly mode: GameMode;
  readonly level: number;
  readonly seed: number;
  readonly totalTicks: number;
  readonly score: number;
  readonly length: number;
  readonly outcome: 'GAME_OVER' | 'LEVEL_CLEARED';
  readonly turns: readonly ReplayTurn[];
  readonly streakBonusMultiplier?: number;
}

export interface SaveFile {
  readonly schemaVersion: number;
  readonly scores: readonly ScoreEntry[];
  readonly bestLength: number;
  readonly settings: Settings;
  readonly stats: PlayerStats;
  readonly unlockedBadges: Readonly<Record<string, string>>;
  readonly replays: Readonly<Record<string, RunReplay>>;
  readonly streak: StreakState;
}

export const GRID_COLS = 20;
export const GRID_ROWS = 15;
export const QUEUE_MAX = 2;
export const BONUS_EVERY = 5;
export const BONUS_TICKS = 40;
export const MAZE_QUOTA = 8;
export const POWERUP_LIFETIME_TICKS = 45;
export const POWERUP_PICKUP_POINTS = 25;
export const POWERUP_DURATIONS: Readonly<Record<PowerUpType, number>> = {
  SPEED: 35,
  MULTIPLIER: 50,
  GHOST: 45,
};
export const SCHEMA_VERSION = 3;
