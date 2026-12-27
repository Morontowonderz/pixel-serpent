import {
  AchievementDef,
  DEFAULT_STATS,
  evaluateNewBadges,
} from '../core/achievements';
import { DEFAULT_STREAK, recordDailyCheckIn, StreakReward } from '../core/streak';
import {
  Direction,
  DpadPosition,
  GameMode,
  HapticIntensity,
  PlayerStats,
  ReducedMotionMode,
  ReplayTurn,
  RunReplay,
  SaveFile,
  SCHEMA_VERSION,
  ScoreEntry,
  Settings,
  SkinId,
  StreakState,
} from '../core/types';

const STORAGE_KEY = 'pixel-serpent:save:v1';
const STORAGE_PROBE_KEY = 'pixel-serpent:probe';
const BOARD_LIMIT = 10;
const MAX_REPLAY_TURNS = 1000;

export function isStorageAvailable(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    window.localStorage.setItem(STORAGE_PROBE_KEY, '1');
    window.localStorage.removeItem(STORAGE_PROBE_KEY);
    return true;
  } catch {
    return false;
  }
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  sfxVolume: 100,
  music: false,
  vibration: true,
  hapticIntensity: 'standard',
  skin: 'classic',
  showDpad: false,
  dpadPosition: 'right',
  swipeDeadZone: 24,
  crtScanlines: true,
  reducedMotion: 'auto',
  debugHud: false,
};

export function createDefaultSave(): SaveFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    scores: [],
    bestLength: 3,
    settings: { ...DEFAULT_SETTINGS },
    stats: { ...DEFAULT_STATS },
    unlockedBadges: {},
    replays: {},
    streak: { ...DEFAULT_STREAK },
  };
}

function isValidSkin(value: unknown): value is SkinId {
  return value === 'lcd' || value === 'classic' || value === 'neon';
}

function isValidMode(value: unknown): value is GameMode {
  return value === 'WRAP' || value === 'MAZE';
}

function isValidHapticIntensity(value: unknown): value is HapticIntensity {
  return value === 'subtle' || value === 'standard' || value === 'strong';
}

function isValidDpadPosition(value: unknown): value is DpadPosition {
  return value === 'left' || value === 'center' || value === 'right';
}

function clampSwipeDeadZone(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_SETTINGS.swipeDeadZone;
  return Math.max(16, Math.min(48, Math.round(value)));
}

function clampSfxVolume(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_SETTINGS.sfxVolume;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function isValidReducedMotion(value: unknown): value is ReducedMotionMode {
  return value === 'auto' || value === 'on' || value === 'off';
}

function isValidDirection(value: unknown): value is Direction {
  return value === 'UP' || value === 'DOWN' || value === 'LEFT' || value === 'RIGHT';
}

function isValidScoreEntry(item: unknown): item is ScoreEntry {
  if (!item || typeof item !== 'object') return false;
  const o = item as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    isValidMode(o.mode) &&
    typeof o.level === 'number' &&
    Number.isFinite(o.level) &&
    typeof o.score === 'number' &&
    Number.isFinite(o.score) &&
    typeof o.length === 'number' &&
    Number.isFinite(o.length) &&
    typeof o.seed === 'number' &&
    typeof o.dateIso === 'string'
  );
}

function isValidTurn(item: unknown): item is ReplayTurn {
  if (!item || typeof item !== 'object') return false;
  const o = item as Record<string, unknown>;
  return (
    typeof o.t === 'number' &&
    Number.isInteger(o.t) &&
    o.t >= 0 &&
    isValidDirection(o.d)
  );
}

function parseReplays(raw: unknown, validIds: Set<string>): Record<string, RunReplay> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, RunReplay> = {};
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!validIds.has(id) || !val || typeof val !== 'object') continue;
    const r = val as Record<string, unknown>;
    if (
      r.version === 1 &&
      isValidMode(r.mode) &&
      typeof r.level === 'number' &&
      typeof r.seed === 'number' &&
      typeof r.totalTicks === 'number' &&
      typeof r.score === 'number' &&
      typeof r.length === 'number' &&
      (r.outcome === 'GAME_OVER' || r.outcome === 'LEVEL_CLEARED') &&
      Array.isArray(r.turns) &&
      r.turns.length <= MAX_REPLAY_TURNS &&
      r.turns.every(isValidTurn)
    ) {
      const mult =
        typeof r.streakBonusMultiplier === 'number' &&
        Number.isFinite(r.streakBonusMultiplier) &&
        r.streakBonusMultiplier >= 1 &&
        r.streakBonusMultiplier <= 4
          ? r.streakBonusMultiplier
          : undefined;
      result[id] = {
        version: 1,
        mode: r.mode,
        level: r.level,
        seed: r.seed,
        totalTicks: r.totalTicks,
        score: r.score,
        length: r.length,
        outcome: r.outcome,
        turns: r.turns,
        ...(mult && mult > 1 ? { streakBonusMultiplier: mult } : {}),
      };
    }
  }
  return result;
}

function isValidSeed(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 20000101 && value <= 29991231;
}

function parseStreak(raw: unknown): StreakState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_STREAK };
  }
  const s = raw as Record<string, unknown>;
  const currentStreak = nonNegInt(s.currentStreak, 0);
  const bestStreak = Math.max(currentStreak, nonNegInt(s.bestStreak, 0));
  const lastCheckInSeed = isValidSeed(s.lastCheckInSeed) ? s.lastCheckInSeed : null;
  const rawHistory = Array.isArray(s.history) ? s.history.filter(isValidSeed) : [];
  const historySet = new Set<number>(rawHistory);
  if (lastCheckInSeed !== null) historySet.add(lastCheckInSeed);
  const history = Array.from(historySet)
    .sort((a, b) => a - b)
    .slice(-14);
  return {
    currentStreak,
    bestStreak,
    lastCheckInSeed,
    history,
  };
}

function nonNegInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function parseUnlockedBadges(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof key === 'string' && typeof val === 'string') {
      result[key] = val;
    }
  }
  return result;
}

/**
 * Safe SaveRecovery decoder with v1/v2 → v3 migration:
 * Returns defaults on blank, malformed JSON, or future/incompatible schema versions.
 */
export function decodeSave(raw: string | null | undefined): SaveFile {
  if (!raw || raw.trim() === '') {
    return createDefaultSave();
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return createDefaultSave();
    }
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion > SCHEMA_VERSION || obj.schemaVersion < 1) {
      return createDefaultSave();
    }

    const rawSettings = (obj.settings ?? {}) as Record<string, unknown>;
    const settings: Settings = {
      sound: typeof rawSettings.sound === 'boolean' ? rawSettings.sound : DEFAULT_SETTINGS.sound,
      sfxVolume: clampSfxVolume(rawSettings.sfxVolume),
      music: typeof rawSettings.music === 'boolean' ? rawSettings.music : DEFAULT_SETTINGS.music,
      vibration: typeof rawSettings.vibration === 'boolean' ? rawSettings.vibration : DEFAULT_SETTINGS.vibration,
      hapticIntensity: isValidHapticIntensity(rawSettings.hapticIntensity)
        ? rawSettings.hapticIntensity
        : DEFAULT_SETTINGS.hapticIntensity,
      skin: isValidSkin(rawSettings.skin) ? rawSettings.skin : DEFAULT_SETTINGS.skin,
      showDpad: typeof rawSettings.showDpad === 'boolean' ? rawSettings.showDpad : DEFAULT_SETTINGS.showDpad,
      dpadPosition: isValidDpadPosition(rawSettings.dpadPosition)
        ? rawSettings.dpadPosition
        : DEFAULT_SETTINGS.dpadPosition,
      swipeDeadZone: clampSwipeDeadZone(rawSettings.swipeDeadZone),
      crtScanlines:
        typeof rawSettings.crtScanlines === 'boolean'
          ? rawSettings.crtScanlines
          : DEFAULT_SETTINGS.crtScanlines,
      reducedMotion: isValidReducedMotion(rawSettings.reducedMotion)
        ? rawSettings.reducedMotion
        : DEFAULT_SETTINGS.reducedMotion,
      debugHud: typeof rawSettings.debugHud === 'boolean' ? rawSettings.debugHud : DEFAULT_SETTINGS.debugHud,
    };

    const scores = Array.isArray(obj.scores) ? obj.scores.filter(isValidScoreEntry) : [];
    const bestLength =
      typeof obj.bestLength === 'number' && Number.isFinite(obj.bestLength) && obj.bestLength >= 3
        ? Math.floor(obj.bestLength)
        : 3;

    const maxScoreFromHistory = scores.reduce((max, s) => Math.max(max, s.score), 0);
    const maxBaseFromHistory = scores.reduce((max, s) => Math.max(max, s.baseScore ?? s.score), 0);
    const maxMazeBaseFromHistory = scores
      .filter((s) => s.mode === 'MAZE')
      .reduce((max, s) => Math.max(max, s.baseScore ?? s.score), 0);
    const maxDiamondsFromHistory = scores.reduce((max, s) => Math.max(max, s.diamonds ?? 0), 0);
    const rawStats = (obj.stats ?? {}) as Record<string, unknown>;
    const rawMazeDays = Array.isArray(rawStats.dailyMazeDays)
      ? Array.from(new Set(rawStats.dailyMazeDays.filter(isValidSeed))).sort((a, b) => a - b)
      : [];
    const stats: PlayerStats = {
      totalFoods: nonNegInt(rawStats.totalFoods, 0),
      totalBonuses: nonNegInt(rawStats.totalBonuses, 0),
      totalRuns: nonNegInt(rawStats.totalRuns, scores.length),
      bestScore: Math.max(nonNegInt(rawStats.bestScore, 0), maxScoreFromHistory),
      bestBaseScore: Math.max(nonNegInt(rawStats.bestBaseScore, 0), maxBaseFromHistory),
      bestMazeBaseScore: Math.max(nonNegInt(rawStats.bestMazeBaseScore, 0), maxMazeBaseFromHistory),
      bestWrapCount: nonNegInt(rawStats.bestWrapCount, 0),
      bestRunDiamonds: Math.max(nonNegInt(rawStats.bestRunDiamonds, 0), maxDiamondsFromHistory),
      dailyMazeDays: rawMazeDays,
      boardFilledCount: nonNegInt(rawStats.boardFilledCount, 0),
      maxMazeLevelCleared: nonNegInt(rawStats.maxMazeLevelCleared, 0),
    };

    const rawBadges = parseUnlockedBadges(obj.unlockedBadges);
    const { nextUnlockedBadges } = evaluateNewBadges(stats, bestLength, rawBadges);
    const validIds = new Set(scores.map((s) => s.id));
    const replays = parseReplays(obj.replays, validIds);
    const streak = parseStreak(obj.streak);

    return {
      schemaVersion: SCHEMA_VERSION,
      scores,
      bestLength,
      settings,
      stats,
      unlockedBadges: nextUnlockedBadges,
      replays,
      streak,
    };
  } catch {
    return createDefaultSave();
  }
}

export function loadSave(): SaveFile {
  if (typeof window === 'undefined') return createDefaultSave();
  try {
    return decodeSave(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(save: SaveFile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Quota or storage blocked; silently ignore so gameplay stays uninterrupted
  }
}

export function getBoard(save: SaveFile, mode: GameMode, level: number): ScoreEntry[] {
  return save.scores
    .filter((entry) => entry.mode === mode && entry.level === level)
    .sort((a, b) => b.score - a.score || b.length - a.length)
    .slice(0, BOARD_LIMIT);
}

export function getBestScore(save: SaveFile, mode: GameMode, level: number): number {
  const board = getBoard(save, mode, level);
  return board.length > 0 ? board[0].score : 0;
}

export function applyProgressAndBadges(
  save: SaveFile,
  delta: {
    foods?: number;
    bonuses?: number;
    runs?: number;
    score?: number;
    baseScore?: number;
    mazeBaseScore?: number;
    wraps?: number;
    runDiamonds?: number;
    dailyMazeDaySeed?: number;
    boardFilled?: boolean;
    length?: number;
    mazeLevelCleared?: number;
  },
): { nextSave: SaveFile; newlyUnlocked: AchievementDef[] } {
  const nextDailyDays =
    delta.dailyMazeDaySeed !== undefined &&
    !save.stats.dailyMazeDays.includes(delta.dailyMazeDaySeed)
      ? [...save.stats.dailyMazeDays, delta.dailyMazeDaySeed].sort((a, b) => a - b)
      : save.stats.dailyMazeDays;

  const nextStats: PlayerStats = {
    totalFoods: save.stats.totalFoods + (delta.foods ?? 0),
    totalBonuses: save.stats.totalBonuses + (delta.bonuses ?? 0),
    totalRuns: save.stats.totalRuns + (delta.runs ?? 0),
    bestScore: Math.max(save.stats.bestScore, delta.score ?? 0),
    bestBaseScore: Math.max(save.stats.bestBaseScore, delta.baseScore ?? 0),
    bestMazeBaseScore: Math.max(save.stats.bestMazeBaseScore, delta.mazeBaseScore ?? 0),
    bestWrapCount: Math.max(save.stats.bestWrapCount, delta.wraps ?? 0),
    bestRunDiamonds: Math.max(save.stats.bestRunDiamonds, delta.runDiamonds ?? 0),
    dailyMazeDays: nextDailyDays,
    boardFilledCount: save.stats.boardFilledCount + (delta.boardFilled ? 1 : 0),
    maxMazeLevelCleared: Math.max(save.stats.maxMazeLevelCleared, delta.mazeLevelCleared ?? 0),
  };
  const nextBestLength = Math.max(save.bestLength, delta.length ?? 3);

  const { newlyUnlocked, nextUnlockedBadges } = evaluateNewBadges(
    nextStats,
    nextBestLength,
    save.unlockedBadges,
  );

  const nextSave: SaveFile = {
    ...save,
    bestLength: nextBestLength,
    stats: nextStats,
    unlockedBadges: nextUnlockedBadges,
  };
  persistSave(nextSave);
  return { nextSave, newlyUnlocked };
}

export function submitScore(
  save: SaveFile,
  entry: Omit<ScoreEntry, 'id' | 'dateIso'>,
  options?: {
    mazeLevelCleared?: number;
    replay?: RunReplay;
    wraps?: number;
    dailyMazeDaySeed?: number;
    boardFilled?: boolean;
  },
): {
  nextSave: SaveFile;
  isNewBest: boolean;
  savedEntry: ScoreEntry;
  newlyUnlocked: AchievementDef[];
} {
  const previousBest = getBestScore(save, entry.mode, entry.level);
  const isNewBest = entry.score > 0 && entry.score > previousBest;

  const savedEntry: ScoreEntry = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dateIso: new Date().toISOString(),
  };

  let scores = save.scores;
  let replays: Record<string, RunReplay> = { ...save.replays };

  if (entry.score > 0) {
    const sameBucket = [...getBoard(save, entry.mode, entry.level), savedEntry]
      .sort((a, b) => b.score - a.score || b.length - a.length)
      .slice(0, BOARD_LIMIT);
    const others = save.scores.filter((s) => !(s.mode === entry.mode && s.level === entry.level));
    scores = [...others, ...sameBucket];

    const keptIds = new Set(scores.map((s) => s.id));
    if (options?.replay && keptIds.has(savedEntry.id) && options.replay.turns.length <= MAX_REPLAY_TURNS) {
      replays[savedEntry.id] = options.replay;
    }
    // Prune replays dropped from top-10 boards
    const pruned: Record<string, RunReplay> = {};
    for (const [id, r] of Object.entries(replays)) {
      if (keptIds.has(id)) {
        pruned[id] = r;
      }
    }
    replays = pruned;
  }

  const withScores: SaveFile = {
    ...save,
    scores,
    replays,
  };

  const pureBase = entry.baseScore ?? entry.score;
  const { nextSave, newlyUnlocked } = applyProgressAndBadges(withScores, {
    runs: 1,
    score: entry.score,
    baseScore: pureBase,
    mazeBaseScore: entry.mode === 'MAZE' ? pureBase : 0,
    wraps: options?.wraps ?? 0,
    runDiamonds: entry.diamonds ?? 0,
    dailyMazeDaySeed: entry.mode === 'MAZE' ? options?.dailyMazeDaySeed : undefined,
    boardFilled: options?.boardFilled,
    length: entry.length,
    mazeLevelCleared: options?.mazeLevelCleared,
  });

  return { nextSave, isNewBest, savedEntry, newlyUnlocked };
}

export function updateSettings(save: SaveFile, patch: Partial<Settings>): SaveFile {
  const nextSave: SaveFile = {
    ...save,
    settings: {
      ...save.settings,
      ...patch,
    },
  };
  persistSave(nextSave);
  return nextSave;
}

export function clearScores(save: SaveFile): SaveFile {
  const nextSave: SaveFile = {
    ...save,
    scores: [],
    bestLength: 3,
    replays: {},
  };
  persistSave(nextSave);
  return nextSave;
}

export function clearBadges(save: SaveFile): SaveFile {
  const nextSave: SaveFile = {
    ...save,
    stats: { ...DEFAULT_STATS },
    unlockedBadges: {},
  };
  persistSave(nextSave);
  return nextSave;
}

export function checkInDaily(
  save: SaveFile,
  todaySeed?: number,
): {
  nextSave: SaveFile;
  checkedInNow: boolean;
  upgradedTier: boolean;
  reward: StreakReward;
} {
  const result = recordDailyCheckIn(save.streak, todaySeed);
  if (!result.checkedInNow) {
    return {
      nextSave: save,
      checkedInNow: false,
      upgradedTier: false,
      reward: result.reward,
    };
  }
  const nextSave: SaveFile = {
    ...save,
    streak: result.nextStreak,
  };
  persistSave(nextSave);
  return {
    nextSave,
    checkedInNow: true,
    upgradedTier: result.upgradedTier,
    reward: result.reward,
  };
}
