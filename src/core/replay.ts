import { SeededRng } from './dailySeed';
import { getLevelDef } from './levels';
import { RuleEngine } from './ruleEngine';
import { GameEvent, RunReplay } from './types';

export function buildRunReplay(
  engine: RuleEngine,
  seed: number,
  outcome: 'GAME_OVER' | 'LEVEL_CLEARED',
): RunReplay {
  return {
    version: 1,
    mode: engine.level.mode,
    level: engine.level.level,
    seed,
    totalTicks: engine.tickCount,
    score: engine.score,
    length: engine.snake.length,
    outcome,
    turns: engine.getRecordedTurns(),
    ...(engine.streakBonusMultiplier > 1
      ? { streakBonusMultiplier: engine.streakBonusMultiplier }
      : {}),
  };
}

export function createTurnMap(replay: RunReplay): Map<number, RunReplay['turns'][number]['d']> {
  const map = new Map<number, RunReplay['turns'][number]['d']>();
  for (const turn of replay.turns) {
    map.set(turn.t, turn.d);
  }
  return map;
}

export function stepReplayTick(
  engine: RuleEngine,
  turnMap: Map<number, RunReplay['turns'][number]['d']>,
): GameEvent[] {
  const planned = turnMap.get(engine.tickCount);
  if (planned) {
    engine.applyPlaybackDirection(planned);
  }
  return engine.tick();
}

/**
 * Reconstructs the exact deterministic RuleEngine state at any tick index (0..totalTicks).
 */
export function buildReplayEngineAtTick(replay: RunReplay, targetTick: number): RuleEngine {
  const levelDef = getLevelDef(replay.mode, replay.level, replay.seed);
  const engine = new RuleEngine(
    levelDef,
    new SeededRng(replay.seed),
    undefined,
    replay.streakBonusMultiplier ?? 1,
  );
  const turnMap = createTurnMap(replay);
  const clamped = Math.max(0, Math.min(replay.totalTicks, Math.floor(targetTick)));

  for (let i = 0; i < clamped && engine.alive && !engine.cleared; i++) {
    stepReplayTick(engine, turnMap);
  }
  return engine;
}
