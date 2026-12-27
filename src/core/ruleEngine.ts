import { Rng } from './dailySeed';
import {
  ActiveEffect,
  BONUS_EVERY,
  BONUS_TICKS,
  BonusFood,
  Cell,
  Direction,
  GameEvent,
  LevelDef,
  POWERUP_DURATIONS,
  POWERUP_LIFETIME_TICKS,
  POWERUP_PICKUP_POINTS,
  PowerUpPellet,
  PowerUpType,
  QUEUE_MAX,
} from './types';

function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function isOpposite(a: Direction, b: Direction): boolean {
  return (
    (a === 'UP' && b === 'DOWN') ||
    (a === 'DOWN' && b === 'UP') ||
    (a === 'LEFT' && b === 'RIGHT') ||
    (a === 'RIGHT' && b === 'LEFT')
  );
}

function stepCell(head: Cell, dir: Direction): Cell {
  switch (dir) {
    case 'UP':
      return { x: head.x, y: head.y - 1 };
    case 'DOWN':
      return { x: head.x, y: head.y + 1 };
    case 'LEFT':
      return { x: head.x - 1, y: head.y };
    case 'RIGHT':
      return { x: head.x + 1, y: head.y };
  }
}

export function createStartingSnake(cols: number, rows: number): Cell[] {
  const cx = Math.floor(cols / 2);
  const cy = Math.floor(rows / 2);
  return [
    { x: cx, y: cy },
    { x: cx - 1, y: cy },
    { x: cx - 2, y: cy },
  ];
}

function shouldSpawnPowerUp(foodsEaten: number): boolean {
  // Spawn early (at 3 foods, then every 6: 3, 9, 15, 21...) so players see power-ups even inside an 8-food Daily Maze level
  return foodsEaten >= 3 && (foodsEaten - 3) % 6 === 0;
}

/**
 * Pure game engine matching the locked Pixel Serpent engine contract,
 * extended with timed special power-up pellets (Speed Boost, 2x Multiplier, Wall Ghost).
 */
export class RuleEngine {
  readonly level: LevelDef;
  readonly streakBonusMultiplier: number;
  private readonly rng: Rng;
  private readonly wallSet: Set<string>;
  private readonly queue: Direction[] = [];
  private readonly recordedTurns: { t: number; d: Direction }[] = [];

  snake: Cell[];
  direction: Direction = 'RIGHT';
  normalFood: Cell;
  bonus: BonusFood | null = null;
  powerUp: PowerUpPellet | null = null;
  activeEffects: ActiveEffect[] = [];
  score = 0;
  baseScore = 0;
  foodsEaten = 0;
  diamondsEaten = 0;
  wrapsThisRun = 0;
  boardFilled = false;
  alive = true;
  cleared = false;
  tickCount = 0;

  constructor(level: LevelDef, rng: Rng, startSnake?: Cell[], streakBonusMultiplier = 1) {
    this.level = level;
    this.rng = rng;
    this.streakBonusMultiplier =
      Number.isFinite(streakBonusMultiplier) && streakBonusMultiplier >= 1
        ? streakBonusMultiplier
        : 1;
    this.wallSet = new Set(level.walls.map((w) => cellKey(w.x, w.y)));
    this.snake = startSnake ? startSnake.map((c) => ({ ...c })) : createStartingSnake(level.cols, level.rows);
    this.normalFood = this.spawnFreeCell(false);
  }

  getRecordedTurns(): readonly { t: number; d: Direction }[] {
    return [...this.recordedTurns];
  }

  applyPlaybackDirection(next: Direction): void {
    if (!isOpposite(this.direction, next)) {
      this.direction = next;
    }
  }

  queuedDirections(): readonly Direction[] {
    return [...this.queue];
  }

  hasEffect(type: PowerUpType): boolean {
    return this.activeEffects.some((e) => e.type === type);
  }

  isGhosting(): boolean {
    return this.hasEffect('GHOST');
  }

  scoreMultiplier(): number {
    return this.streakBonusMultiplier * (this.hasEffect('MULTIPLIER') ? 2 : 1);
  }

  effectiveTickMs(): number {
    if (this.hasEffect('SPEED')) {
      return Math.max(52, Math.round(this.level.tickMs * 0.7));
    }
    return this.level.tickMs;
  }

  isOnWall(cell: Cell): boolean {
    return this.wallSet.has(cellKey(cell.x, cell.y));
  }

  queueDirection(next: Direction): boolean {
    if (!this.alive || this.cleared) return false;
    if (this.queue.length >= QUEUE_MAX) return false;

    const reference = this.queue.length > 0 ? this.queue[this.queue.length - 1] : this.direction;
    if (next === reference || isOpposite(reference, next)) return false;

    this.queue.push(next);
    return true;
  }

  tick(): GameEvent[] {
    if (!this.alive || this.cleared) return [];
    const events: GameEvent[] = [];
    const tickIndex = this.tickCount;
    this.tickCount += 1;

    // Pop next buffered turn if available
    if (this.queue.length > 0) {
      const candidate = this.queue.shift()!;
      if (!isOpposite(this.direction, candidate) && candidate !== this.direction) {
        this.direction = candidate;
        this.recordedTurns.push({ t: tickIndex, d: candidate });
      }
    }

    const head = this.snake[0];
    const ghostActive = this.isGhosting();
    const headInsideWall = this.isOnWall(head);
    const canWrap = this.level.wrapEdges || ghostActive;

    const rawNext = stepCell(head, this.direction);
    let next: Cell;

    if (canWrap) {
      const wrappedX = rawNext.x < 0 || rawNext.x >= this.level.cols;
      const wrappedY = rawNext.y < 0 || rawNext.y >= this.level.rows;
      if (this.level.wrapEdges && (wrappedX || wrappedY)) {
        this.wrapsThisRun += 1;
      }
      next = {
        x: (rawNext.x + this.level.cols) % this.level.cols,
        y: (rawNext.y + this.level.rows) % this.level.rows,
      };
    } else {
      if (rawNext.x < 0 || rawNext.x >= this.level.cols || rawNext.y < 0 || rawNext.y >= this.level.rows) {
        this.alive = false;
        events.push({ type: 'DiedWall' });
        return events;
      }
      next = rawNext;
    }

    // Wall collision is ignored while GHOST is active, or for grace exit if head just finished inside a wall
    const hittingWall = this.wallSet.has(cellKey(next.x, next.y));
    if (hittingWall && !ghostActive && !headInsideWall) {
      this.alive = false;
      events.push({ type: 'DiedWall' });
      return events;
    }

    const eatsNormal = next.x === this.normalFood.x && next.y === this.normalFood.y;
    const eatsBonus = this.bonus !== null && next.x === this.bonus.cell.x && next.y === this.bonus.cell.y;
    const eatsPowerUp = this.powerUp !== null && next.x === this.powerUp.cell.x && next.y === this.powerUp.cell.y;

    // If not growing (bonus & power-ups do NOT grow), moving into the tail tip is legal
    const bodyToCheck = eatsNormal ? this.snake : this.snake.slice(0, this.snake.length - 1);
    const hitSelf = bodyToCheck.some((seg) => seg.x === next.x && seg.y === next.y);

    if (hitSelf) {
      this.alive = false;
      events.push({ type: 'DiedSelf' });
      return events;
    }

    // Move head
    this.snake.unshift(next);
    if (!eatsNormal) {
      this.snake.pop();
    }

    const activeMult = this.scoreMultiplier();
    const skillMult = this.hasEffect('MULTIPLIER') ? 2 : 1;

    if (eatsNormal) {
      const rawPoints = 10 * this.level.multiplier * skillMult;
      const points = Math.round(rawPoints * this.streakBonusMultiplier);
      this.baseScore += rawPoints;
      this.score += points;
      this.foodsEaten += 1;
      events.push({
        type: 'AteFood',
        score: this.score,
        length: this.snake.length,
        points,
      });

      // Check maze level quota
      if (this.level.quota !== null && this.foodsEaten >= this.level.quota) {
        this.cleared = true;
        events.push({ type: 'LevelCleared', score: this.score });
        return events;
      }

      // Spawn next normal food (never infinite retry loop; triggers full-board Victory if zero cells remain)
      const nextFood = this.spawnFreeCell(true);
      if (nextFood.x < 0) {
        this.cleared = true;
        this.boardFilled = true;
        events.push({ type: 'BoardFilled', score: this.score });
        events.push({ type: 'LevelCleared', score: this.score });
        return events;
      }
      this.normalFood = nextFood;

      // Spawn timed bonus every BONUS_EVERY normal foods
      if (this.foodsEaten % BONUS_EVERY === 0 && this.bonus === null) {
        const bonusCell = this.spawnFreeCell(true);
        if (bonusCell.x >= 0) {
          this.bonus = {
            cell: bonusCell,
            ticksLeft: BONUS_TICKS,
            maxTicks: BONUS_TICKS,
          };
          events.push({ type: 'BonusSpawned', cell: bonusCell, ticks: BONUS_TICKS });
        }
      }

      // Spawn special timed power-up pellet (3, 9, 15, ...)
      if (shouldSpawnPowerUp(this.foodsEaten) && this.powerUp === null) {
        const puCell = this.spawnFreeCell(true);
        if (puCell.x >= 0) {
          const pool: readonly PowerUpType[] = this.level.walls.length > 0
            ? ['GHOST', 'MULTIPLIER', 'SPEED']
            : ['MULTIPLIER', 'SPEED'];
          const chosen = pool[this.rng.nextInt(pool.length)];
          this.powerUp = {
            type: chosen,
            cell: puCell,
            ticksLeft: POWERUP_LIFETIME_TICKS,
            maxTicks: POWERUP_LIFETIME_TICKS,
          };
          events.push({
            type: 'PowerUpSpawned',
            powerUp: chosen,
            cell: puCell,
            ticks: POWERUP_LIFETIME_TICKS,
          });
        }
      }
    } else if (eatsBonus && this.bonus) {
      const rawPoints = (50 + 2 * this.bonus.ticksLeft) * skillMult;
      const points = Math.round(rawPoints * this.streakBonusMultiplier);
      this.baseScore += rawPoints;
      this.score += points;
      this.diamondsEaten += 1;
      this.bonus = null;
      events.push({
        type: 'AteBonus',
        points,
        score: this.score,
      });
    } else if (eatsPowerUp && this.powerUp) {
      const picked = this.powerUp.type;
      const duration = POWERUP_DURATIONS[picked];
      const rawPoints = POWERUP_PICKUP_POINTS * skillMult;
      const points = Math.round(POWERUP_PICKUP_POINTS * activeMult);
      this.baseScore += rawPoints;
      this.score += points;
      this.powerUp = null;

      // Refresh or add active effect (add +1 tick because end-of-tick decrements)
      const existingIdx = this.activeEffects.findIndex((e) => e.type === picked);
      const entry: ActiveEffect = {
        type: picked,
        ticksLeft: duration + 1,
        maxTicks: duration,
      };
      if (existingIdx >= 0) {
        this.activeEffects = this.activeEffects.map((e, i) => (i === existingIdx ? entry : e));
      } else {
        this.activeEffects = [...this.activeEffects, entry];
      }

      events.push({
        type: 'AtePowerUp',
        powerUp: picked,
        points,
        score: this.score,
        durationTicks: duration,
      });
    } else {
      events.push({ type: 'Moved' });
    }

    // Decrement active bonus timer
    if (this.bonus !== null && !eatsBonus) {
      const remaining = this.bonus.ticksLeft - 1;
      if (remaining <= 0) {
        this.bonus = null;
        events.push({ type: 'BonusExpired' });
      } else {
        this.bonus = {
          ...this.bonus,
          ticksLeft: remaining,
        };
      }
    }

    // Decrement board power-up pellet lifetime
    if (this.powerUp !== null && !eatsPowerUp) {
      const remaining = this.powerUp.ticksLeft - 1;
      if (remaining <= 0) {
        const expiredType = this.powerUp.type;
        this.powerUp = null;
        events.push({ type: 'PowerUpExpired', powerUp: expiredType });
      } else {
        this.powerUp = {
          ...this.powerUp,
          ticksLeft: remaining,
        };
      }
    }

    // Decrement active power-up effect durations
    if (this.activeEffects.length > 0) {
      const nextEffects: ActiveEffect[] = [];
      for (const effect of this.activeEffects) {
        const remaining = effect.ticksLeft - 1;
        if (remaining <= 0) {
          events.push({ type: 'EffectEnded', powerUp: effect.type });
        } else {
          nextEffects.push({ ...effect, ticksLeft: remaining });
        }
      }
      this.activeEffects = nextEffects;
    }

    return events;
  }

  private spawnFreeCell(excludeNormalFood: boolean): Cell {
    const occupied = new Set<string>(this.wallSet);
    for (const seg of this.snake) {
      occupied.add(cellKey(seg.x, seg.y));
    }
    if (excludeNormalFood && this.normalFood) {
      occupied.add(cellKey(this.normalFood.x, this.normalFood.y));
    }
    if (this.bonus) {
      occupied.add(cellKey(this.bonus.cell.x, this.bonus.cell.y));
    }
    if (this.powerUp) {
      occupied.add(cellKey(this.powerUp.cell.x, this.powerUp.cell.y));
    }

    const free: Cell[] = [];
    for (let y = 0; y < this.level.rows; y++) {
      for (let x = 0; x < this.level.cols; x++) {
        if (!occupied.has(cellKey(x, y))) {
          free.push({ x, y });
        }
      }
    }

    if (free.length === 0) {
      return { x: -1, y: -1 };
    }
    return free[this.rng.nextInt(free.length)];
  }
}
