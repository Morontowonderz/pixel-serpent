import { PlayerStats } from './types';

export type BadgeIconId =
  | 'cherry'
  | 'gem'
  | 'compass'
  | 'flame'
  | 'trophy'
  | 'shield'
  | 'crown'
  | 'sparkles'
  | 'ruler'
  | 'gamepad';

export type BadgeRarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Mythic';

export interface AchievementContext {
  readonly stats: PlayerStats;
  readonly bestLength: number;
}

export interface AchievementDef {
  readonly id: string;
  readonly title: string;
  readonly rarity: BadgeRarity;
  readonly modeLabel: string;
  readonly description: string;
  readonly caption: string;
  readonly icon: BadgeIconId;
  readonly target: number;
  readonly progress: (ctx: AchievementContext) => number;
  readonly isUnlocked: (ctx: AchievementContext) => boolean;
}

export const DEFAULT_STATS: PlayerStats = {
  totalFoods: 0,
  totalBonuses: 0,
  totalRuns: 0,
  bestScore: 0,
  bestBaseScore: 0,
  bestMazeBaseScore: 0,
  bestWrapCount: 0,
  bestRunDiamonds: 0,
  dailyMazeDays: [],
  boardFilledCount: 0,
  maxMazeLevelCleared: 0,
};

/**
 * Canonical 10-Badge Catalog (ShadowSpark Labs release).
 * Purity rule: all score-based badges evaluate against pure Base Score,
 * never streak-multiplied ranked totals.
 */
export const ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: 'first-bite',
    title: 'First Bite',
    rarity: 'Common',
    modeLabel: 'Any',
    description: 'Eat your first pellet.',
    caption: 'Signal acquired.',
    icon: 'cherry',
    target: 1,
    progress: ({ stats }) => Math.min(1, stats.totalFoods),
    isUnlocked: ({ stats }) => stats.totalFoods >= 1,
  },
  {
    id: 'wrap-runner',
    title: 'Wrap Runner',
    rarity: 'Common',
    modeLabel: 'Classic Wrap',
    description: 'Wrap through an edge 5 times in one run.',
    caption: 'Edges are doors, not walls.',
    icon: 'compass',
    target: 5,
    progress: ({ stats }) => Math.min(5, stats.bestWrapCount),
    isUnlocked: ({ stats }) => stats.bestWrapCount >= 5,
  },
  {
    id: 'wall-walker',
    title: 'Wall Walker',
    rarity: 'Common',
    modeLabel: 'Daily Maze',
    description: 'Score 100+ Base in Daily Maze.',
    caption: 'Navigate the fixed grid.',
    icon: 'shield',
    target: 100,
    progress: ({ stats }) => Math.min(100, stats.bestMazeBaseScore),
    isUnlocked: ({ stats }) => stats.bestMazeBaseScore >= 100,
  },
  {
    id: 'diamond-runner',
    title: 'Diamond Runner',
    rarity: 'Uncommon',
    modeLabel: 'Any',
    description: 'Collect 5 bonus diamonds in one run.',
    caption: 'Five for five under pressure.',
    icon: 'gem',
    target: 5,
    progress: ({ stats }) => Math.min(5, stats.bestRunDiamonds),
    isUnlocked: ({ stats }) => stats.bestRunDiamonds >= 5,
  },
  {
    id: 'steady-hand',
    title: 'Steady Hand',
    rarity: 'Uncommon',
    modeLabel: 'Any',
    description: 'Reach Length 20 in a single run.',
    caption: 'Clean lines, zero panic.',
    icon: 'ruler',
    target: 20,
    progress: ({ bestLength }) => Math.min(20, bestLength),
    isUnlocked: ({ bestLength }) => bestLength >= 20,
  },
  {
    id: 'century-club',
    title: 'Century Club',
    rarity: 'Uncommon',
    modeLabel: 'Any',
    description: 'Reach 100+ Base Score in a single run.',
    caption: 'Triple digits, unmultiplied.',
    icon: 'flame',
    target: 100,
    progress: ({ stats }) => Math.min(100, stats.bestBaseScore),
    isUnlocked: ({ stats }) => stats.bestBaseScore >= 100,
  },
  {
    id: 'half-k',
    title: 'Half-K',
    rarity: 'Rare',
    modeLabel: 'Any',
    description: 'Reach 500+ Base Score in a single run.',
    caption: 'Speed meets discipline.',
    icon: 'trophy',
    target: 500,
    progress: ({ stats }) => Math.min(500, stats.bestBaseScore),
    isUnlocked: ({ stats }) => stats.bestBaseScore >= 500,
  },
  {
    id: 'daily-clear',
    title: 'Daily Clear',
    rarity: 'Rare',
    modeLabel: 'Daily Maze',
    description: 'Finish Daily Maze on 3 distinct calendar days.',
    caption: 'Consistency over luck.',
    icon: 'gamepad',
    target: 3,
    progress: ({ stats }) => Math.min(3, stats.dailyMazeDays.length),
    isUnlocked: ({ stats }) => stats.dailyMazeDays.length >= 3,
  },
  {
    id: 'apex-serpent',
    title: 'Apex Serpent',
    rarity: 'Epic',
    modeLabel: 'Any',
    description: 'Reach 1,000+ Base Score in a single run.',
    caption: 'Built for peak tick speed.',
    icon: 'sparkles',
    target: 1000,
    progress: ({ stats }) => Math.min(1000, stats.bestBaseScore),
    isUnlocked: ({ stats }) => stats.bestBaseScore >= 1000,
  },
  {
    id: 'grand-master',
    title: 'Grand Master',
    rarity: 'Mythic',
    modeLabel: 'Any',
    description: 'Reach 1,500+ Base Score or fill 100% of the board.',
    caption: 'Deterministic perfection.',
    icon: 'crown',
    target: 1500,
    progress: ({ stats }) => (stats.boardFilledCount >= 1 ? 1500 : Math.min(1500, stats.bestBaseScore)),
    isUnlocked: ({ stats }) => stats.bestBaseScore >= 1500 || stats.boardFilledCount >= 1,
  },
];

export function getAchievementById(id: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}

/**
 * Evaluates all canonical achievements against current stats & best length.
 * Returns any newly unlocked AchievementDefs plus the merged unlockedBadges map.
 */
export function evaluateNewBadges(
  stats: PlayerStats,
  bestLength: number,
  unlockedBadges: Readonly<Record<string, string>>,
  nowIso: string = new Date().toISOString(),
): { newlyUnlocked: AchievementDef[]; nextUnlockedBadges: Record<string, string> } {
  const ctx: AchievementContext = { stats, bestLength };
  const newlyUnlocked: AchievementDef[] = [];
  let changed = false;
  const nextUnlockedBadges: Record<string, string> = { ...unlockedBadges };

  for (const def of ACHIEVEMENTS) {
    if (!nextUnlockedBadges[def.id] && def.isUnlocked(ctx)) {
      nextUnlockedBadges[def.id] = nowIso;
      newlyUnlocked.push(def);
      changed = true;
    }
  }

  return {
    newlyUnlocked,
    nextUnlockedBadges: changed ? nextUnlockedBadges : (unlockedBadges as Record<string, string>),
  };
}
