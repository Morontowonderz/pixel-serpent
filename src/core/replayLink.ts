import { buildReplayEngineAtTick } from './replay';
import { Direction, GameMode, ReplayTurn, RunReplay } from './types';

export const REPLAY_RULESET_VERSION = 'v1.2';

const DIR_TO_CHAR: Record<Direction, string> = {
  UP: 'U',
  DOWN: 'D',
  LEFT: 'L',
  RIGHT: 'R',
};

const CHAR_TO_DIR: Record<string, Direction> = {
  U: 'UP',
  D: 'DOWN',
  L: 'LEFT',
  R: 'RIGHT',
};

function computeChecksum(payload: string): string {
  // Lightweight FNV-1a 32-bit hash for tamper/corruption detection
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function encodeBase64Url(input: string): string {
  if (typeof btoa === 'function') {
    return btoa(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  return Buffer.from(input, 'utf8').toString('base64url');
}

function decodeBase64Url(input: string): string {
  if (typeof atob === 'function') {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    return atob(padded + '='.repeat(padLen));
  }
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function formatSeedCode(mode: GameMode, seed: number): string {
  if (mode === 'MAZE') {
    const s = String(Math.abs(Math.floor(seed))).padStart(8, '0');
    return `#DM-${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return `#CW-${Math.abs(Math.floor(seed)).toString(16).toUpperCase().slice(0, 6).padStart(6, '0')}`;
}

export function encodeReplayLinkPayload(replay: RunReplay): string {
  // Delta-encode tick indices for ultra-compact URLs
  let prevTick = 0;
  const deltas: string[] = [];
  for (const turn of replay.turns) {
    const delta = Math.max(0, turn.t - prevTick);
    prevTick = turn.t;
    deltas.push(`${delta.toString(36)}${DIR_TO_CHAR[turn.d]}`);
  }
  const core = [
    REPLAY_RULESET_VERSION,
    replay.mode,
    replay.level,
    replay.seed,
    replay.totalTicks,
    replay.streakBonusMultiplier && replay.streakBonusMultiplier > 1
      ? replay.streakBonusMultiplier
      : 1,
    replay.outcome === 'LEVEL_CLEARED' ? 'C' : 'G',
    deltas.join(','),
  ].join('|');
  const checksum = computeChecksum(core);
  return encodeBase64Url(`${core}|${checksum}`);
}

export function buildReplayShareUrl(replay: RunReplay): string {
  const token = encodeReplayLinkPayload(replay);
  const base = typeof window !== 'undefined' ? window.location.href.split('#')[0] : '';
  return `${base}#replay=${token}`;
}

export type DecodeReplayLinkResult =
  | { ok: true; replay: RunReplay }
  | {
      ok: false;
      reason: string;
      fallbackMode?: GameMode;
      fallbackLevel?: number;
      fallbackSeed?: number;
    };

export function decodeReplayLinkPayload(rawToken: string): DecodeReplayLinkResult {
  try {
    const decoded = decodeBase64Url(rawToken.trim());
    const parts = decoded.split('|');
    if (parts.length !== 9) {
      return { ok: false, reason: `Replay data incompatible with ${REPLAY_RULESET_VERSION}.` };
    }
    const [ver, modeStr, lvlStr, seedStr, ticksStr, multStr, outStr, deltaStr, sig] = parts;
    const mode: GameMode | undefined =
      modeStr === 'WRAP' || modeStr === 'MAZE' ? modeStr : undefined;
    const level = Number(lvlStr);
    const seed = Number(seedStr);

    if (ver !== REPLAY_RULESET_VERSION) {
      return {
        ok: false,
        reason: `Replay data incompatible with ${REPLAY_RULESET_VERSION}`,
        fallbackMode: mode,
        fallbackLevel: Number.isInteger(level) && level >= 1 && level <= 9 ? level : 1,
        fallbackSeed: Number.isInteger(seed) && seed > 0 ? seed : undefined,
      };
    }

    const core = parts.slice(0, 8).join('|');
    if (computeChecksum(core) !== sig) {
      return {
        ok: false,
        reason: `Replay checksum failed for ${REPLAY_RULESET_VERSION}`,
        fallbackMode: mode,
        fallbackLevel: Number.isInteger(level) && level >= 1 && level <= 9 ? level : 1,
        fallbackSeed: Number.isInteger(seed) && seed > 0 ? seed : undefined,
      };
    }

    const totalTicks = Number(ticksStr);
    const mult = Number(multStr);
    if (
      !mode ||
      !Number.isInteger(level) ||
      level < 1 ||
      level > 9 ||
      !Number.isInteger(seed) ||
      seed <= 0 ||
      !Number.isInteger(totalTicks) ||
      totalTicks < 0 ||
      totalTicks > 50000 ||
      !Number.isFinite(mult) ||
      mult < 1 ||
      mult > 4
    ) {
      return {
        ok: false,
        reason: `Replay data incompatible with ${REPLAY_RULESET_VERSION}`,
      };
    }

    const turns: ReplayTurn[] = [];
    if (deltaStr.length > 0) {
      let running = 0;
      for (const token of deltaStr.split(',')) {
        const match = /^([0-9a-z]+)([UDLR])$/.exec(token);
        if (!match) {
          return {
            ok: false,
            reason: `Replay input log malformed (${REPLAY_RULESET_VERSION})`,
            fallbackMode: mode,
            fallbackLevel: level,
            fallbackSeed: seed,
          };
        }
        running += parseInt(match[1], 36);
        turns.push({ t: running, d: CHAR_TO_DIR[match[2]] });
      }
    }

    const replay: RunReplay = {
      version: 1,
      mode,
      level,
      seed,
      totalTicks,
      score: 0,
      length: 3,
      outcome: outStr === 'C' ? 'LEVEL_CLEARED' : 'GAME_OVER',
      turns,
      ...(mult > 1 ? { streakBonusMultiplier: mult } : {}),
    };

    // Reconstruct final score & length deterministically
    const endState = buildReplayEngineAtTick(replay, totalTicks);
    return {
      ok: true,
      replay: {
        ...replay,
        score: endState.score,
        length: endState.snake.length,
      },
    };
  } catch {
    return {
      ok: false,
      reason: `Replay link could not be decoded (${REPLAY_RULESET_VERSION}).`,
    };
  }
}
