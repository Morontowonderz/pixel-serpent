import { DailySeed } from './dailySeed';
import { StreakFlareId, StreakState } from './types';

export interface StreakReward {
  readonly tier: number;
  readonly name: string;
  readonly flare: StreakFlareId;
  readonly startingMultiplier: number;
  readonly minDays: number;
  readonly description: string;
}

export const STREAK_TIERS: readonly StreakReward[] = [
  {
    tier: 1,
    name: 'Spark',
    flare: 'spark',
    startingMultiplier: 1,
    minDays: 1,
    description: 'Corner spark flare on unlocked badges',
  },
  {
    tier: 2,
    name: 'Phosphor',
    flare: 'phosphor',
    startingMultiplier: 1.25,
    minDays: 3,
    description: '+0.25x starting score multiplier & phosphor badge halo',
  },
  {
    tier: 3,
    name: 'Prism',
    flare: 'prism',
    startingMultiplier: 1.5,
    minDays: 7,
    description: '+0.5x starting score multiplier & retro shimmer flare',
  },
  {
    tier: 4,
    name: 'Nova',
    flare: 'nova',
    startingMultiplier: 2,
    minDays: 14,
    description: '2x starting score multiplier & animated dual-ring flare',
  },
];

const NO_STREAK_REWARD: StreakReward = {
  tier: 0,
  name: 'None',
  flare: 'none',
  startingMultiplier: 1,
  minDays: 0,
  description: 'Check in daily to unlock badge flares & score multipliers',
};

export const DEFAULT_STREAK: StreakState = {
  currentStreak: 0,
  bestStreak: 0,
  lastCheckInSeed: null,
  history: [],
};

const MAX_HISTORY_DAYS = 14;
const MS_PER_DAY = 86_400_000;

/**
 * Computes exact calendar day delta between two YYYYMMDD DailySeed values using UTC
 * so daylight-saving transitions never break or duplicate streaks.
 */
export function daysBetweenSeeds(fromSeed: number, toSeed: number): number {
  const a = DailySeed.parseParts(fromSeed);
  const b = DailySeed.parseParts(toSeed);
  const utcA = Date.UTC(a.year, Math.max(0, a.month - 1), Math.max(1, a.day));
  const utcB = Date.UTC(b.year, Math.max(0, b.month - 1), Math.max(1, b.day));
  return Math.round((utcB - utcA) / MS_PER_DAY);
}

export function isCheckedInToday(
  streak: StreakState,
  todaySeed: number = DailySeed.todaySeed(),
): boolean {
  return streak.lastCheckInSeed === todaySeed;
}

/**
 * Returns the live streak count for today: keeps the streak alive if checked in today
 * or yesterday; returns 0 if more than 1 calendar day has elapsed.
 */
export function evaluateEffectiveStreak(
  streak: StreakState,
  todaySeed: number = DailySeed.todaySeed(),
): number {
  if (streak.lastCheckInSeed === null || streak.currentStreak <= 0) return 0;
  const gap = daysBetweenSeeds(streak.lastCheckInSeed, todaySeed);
  if (gap === 0 || gap === 1) return streak.currentStreak;
  // Guard against clock rolled backwards: treat negative small delta softly without wiping
  if (gap < 0) return streak.currentStreak;
  return 0;
}

export function getStreakReward(effectiveStreak: number): StreakReward {
  if (effectiveStreak <= 0) return NO_STREAK_REWARD;
  for (let i = STREAK_TIERS.length - 1; i >= 0; i--) {
    if (effectiveStreak >= STREAK_TIERS[i].minDays) {
      return STREAK_TIERS[i];
    }
  }
  return STREAK_TIERS[0];
}

export function getNextStreakTier(
  effectiveStreak: number,
): { reward: StreakReward; daysRemaining: number } | null {
  for (const tier of STREAK_TIERS) {
    if (effectiveStreak < tier.minDays) {
      return {
        reward: tier,
        daysRemaining: tier.minDays - effectiveStreak,
      };
    }
  }
  return null;
}

export function recordDailyCheckIn(
  streak: StreakState,
  todaySeed: number = DailySeed.todaySeed(),
): {
  nextStreak: StreakState;
  checkedInNow: boolean;
  upgradedTier: boolean;
  reward: StreakReward;
} {
  if (streak.lastCheckInSeed === todaySeed) {
    const reward = getStreakReward(streak.currentStreak);
    return {
      nextStreak: streak,
      checkedInNow: false,
      upgradedTier: false,
      reward,
    };
  }

  const prevEffective = evaluateEffectiveStreak(streak, todaySeed);
  const prevReward = getStreakReward(prevEffective);

  let nextCurrent = 1;
  if (streak.lastCheckInSeed !== null) {
    const gap = daysBetweenSeeds(streak.lastCheckInSeed, todaySeed);
    if (gap === 1) {
      nextCurrent = streak.currentStreak + 1;
    } else if (gap < 0) {
      // Clock rolled back slightly: keep existing streak intact
      nextCurrent = Math.max(1, streak.currentStreak);
    }
  }

  const nextBest = Math.max(streak.bestStreak, nextCurrent);
  const historySet = new Set<number>(streak.history);
  historySet.add(todaySeed);
  const history = Array.from(historySet)
    .sort((a, b) => a - b)
    .slice(-MAX_HISTORY_DAYS);

  const nextStreak: StreakState = {
    currentStreak: nextCurrent,
    bestStreak: nextBest,
    lastCheckInSeed: todaySeed,
    history,
  };
  const nextReward = getStreakReward(nextCurrent);

  return {
    nextStreak,
    checkedInNow: true,
    upgradedTier: nextReward.tier > prevReward.tier,
    reward: nextReward,
  };
}

export interface WeekCalendarDay {
  readonly seed: number;
  readonly dayLetter: string;
  readonly dayNum: number;
  readonly checked: boolean;
  readonly isToday: boolean;
}

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

export function buildWeekCalendar(
  streak: StreakState,
  todaySeed: number = DailySeed.todaySeed(),
): WeekCalendarDay[] {
  const checkedSet = new Set<number>(streak.history);
  if (streak.lastCheckInSeed !== null) checkedSet.add(streak.lastCheckInSeed);
  const todayDate = DailySeed.toDate(todaySeed);
  const result: WeekCalendarDay[] = [];

  for (let offset = -6; offset <= 0; offset++) {
    const seed = DailySeed.offsetSeed(offset, todayDate);
    const d = DailySeed.toDate(seed);
    result.push({
      seed,
      dayLetter: DAY_LETTERS[d.getDay()],
      dayNum: d.getDate(),
      checked: checkedSet.has(seed),
      isToday: offset === 0,
    });
  }
  return result;
}

export function formatMultiplier(value: number): string {
  return Number.isInteger(value) ? `${value}x` : `${value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}x`;
}

export function badgeFlareClass(flare: StreakFlareId): string {
  switch (flare) {
    case 'spark':
      return 'badge-flare-spark';
    case 'phosphor':
      return 'badge-flare-phosphor';
    case 'prism':
      return 'badge-flare-prism';
    case 'nova':
      return 'badge-flare-nova';
    default:
      return '';
  }
}
