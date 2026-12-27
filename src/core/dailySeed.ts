/**
 * Deterministic daily seed helper & xorshift PRNG.
 * Mirrors com.pixelserpent.core.engine.DailySeed and SeededRng.
 */
export interface Rng {
  nextInt(bound: number): number;
  nextFloat(): number;
}

export class SeededRng implements Rng {
  private state: number;

  constructor(seed: number) {
    // Ensure non-zero 32-bit state for xorshift32
    const masked = (Math.floor(seed) | 0) & 0x7fffffff;
    this.state = masked === 0 ? 0x6d2b79f5 : masked;
  }

  private nextU32(): number {
    let x = this.state | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x | 0;
    return x >>> 0;
  }

  nextInt(bound: number): number {
    if (bound <= 0) return 0;
    return this.nextU32() % bound;
  }

  nextFloat(): number {
    return this.nextU32() / 0x100000000;
  }
}

export const MIN_DAILY_YEAR = 2020;

export const DailySeed = {
  /**
   * Produces a monotonic masked integer seed from calendar date (YYYYMMDD).
   */
  seedForDate(year: number, monthOneBased: number, day: number): number {
    const y = Math.max(2000, Math.floor(year));
    const m = Math.max(1, Math.min(12, Math.floor(monthOneBased)));
    const d = Math.max(1, Math.min(31, Math.floor(day)));
    return (y * 10000 + m * 100 + d) & 0x7fffffff;
  },

  fromDate(date: Date): number {
    return DailySeed.seedForDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
  },

  todaySeed(date: Date = new Date()): number {
    return DailySeed.fromDate(date);
  },

  offsetSeed(daysOffset: number, from: Date = new Date()): number {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + daysOffset);
    return DailySeed.fromDate(d);
  },

  parseParts(seed: number): { year: number; month: number; day: number } {
    const abs = Math.abs(Math.floor(seed));
    const year = Math.floor(abs / 10000);
    const month = Math.floor((abs % 10000) / 100);
    const day = abs % 100;
    return { year, month, day };
  },

  toDate(seed: number): Date {
    const { year, month, day } = DailySeed.parseParts(seed);
    return new Date(year, Math.max(0, month - 1), Math.max(1, day));
  },

  formatCode(seed: number): string {
    const s = String(Math.abs(Math.floor(seed))).padStart(8, '0');
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  },

  formatShort(seed: number): string {
    const d = DailySeed.toDate(seed);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  },

  formatHuman(seed: number): string {
    const d = DailySeed.toDate(seed);
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  },

  parseInputValue(value: string, today: Date = new Date()): number | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < MIN_DAILY_YEAR || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    // Validate calendar day (e.g., reject Feb 31)
    const test = new Date(year, month - 1, day);
    if (
      test.getFullYear() !== year ||
      test.getMonth() !== month - 1 ||
      test.getDate() !== day
    ) {
      return null;
    }
    const seed = DailySeed.seedForDate(year, month, day);
    if (seed > DailySeed.todaySeed(today)) {
      return null;
    }
    return seed;
  },
};
