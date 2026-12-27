import React, { useState } from 'react';
import { ArrowRight, Check, Link2, Play, RotateCcw, Share2, Trophy } from 'lucide-react';
import { AchievementDef } from '../core/achievements';
import { MAX_LEVEL } from '../core/levels';
import { buildReplayShareUrl, formatSeedCode } from '../core/replayLink';
import { SkinPalette } from '../core/themes';
import { GameMode, RunReplay, ScoreEntry } from '../core/types';
import { BadgeIcon } from './BadgeIcon';

interface GameOverSheetProps {
  kind: 'GAME_OVER' | 'LEVEL_CLEARED';
  deathReason: 'WALL' | 'SELF' | null;
  boardFilled?: boolean;
  mode: GameMode;
  level: number;
  score: number;
  baseScore: number;
  streakDays: number;
  streakTierName: string;
  streakMultiplier: number;
  diamondsEaten: number;
  length: number;
  bestScore: number;
  isNewBest: boolean;
  seed: number;
  topScores: ScoreEntry[];
  unlockedThisRun: AchievementDef[];
  badgeFlareClassName?: string;
  replay: RunReplay | null;
  skin: SkinPalette;
  onPlayAgain: () => void;
  onNextLevel: () => void;
  onOpenBoard: () => void;
  onOpenBadges: () => void;
  onWatchReplay: () => void;
  onOpenShareCard: () => void;
}

export const GameOverSheet: React.FC<GameOverSheetProps> = ({
  kind,
  deathReason,
  boardFilled = false,
  mode,
  level,
  score,
  baseScore,
  streakDays,
  streakTierName,
  streakMultiplier,
  diamondsEaten,
  length,
  bestScore,
  isNewBest,
  seed,
  topScores,
  unlockedThisRun,
  badgeFlareClassName = '',
  replay,
  skin,
  onPlayAgain,
  onNextLevel,
  onOpenBoard,
  onOpenBadges,
  onWatchReplay,
  onOpenShareCard,
}) => {
  const [replayMenuOpen, setReplayMenuOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const isCleared = kind === 'LEVEL_CLEARED';
  const canAdvance = isCleared && !boardFilled && level < MAX_LEVEL;
  const isPrismFlare = badgeFlareClassName.includes('prism');
  const modeLabel = mode === 'MAZE' ? 'Daily Maze' : 'Classic Wrap';
  const seedCode = formatSeedCode(mode, seed);
  const canWatchReplay = replay !== null && replay.totalTicks > 0;
  const deltaBest = isNewBest && bestScore > 0 ? score - bestScore : 0;

  const handleCopyReplayLink = async () => {
    if (!replay) return;
    try {
      const url = buildReplayShareUrl(replay);
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in backdrop-blur-[6px]"
      style={{ backgroundColor: skin.scrimBg }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ps-sheet-title"
    >
      <div
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-[14px] sm:rounded-[14px] border p-5 sm:p-6 shadow-2xl animate-sheet-up pb-safe"
        style={{
          backgroundColor: skin.surface,
          borderColor: skin.border,
          color: skin.ink,
        }}
      >
        <div
          aria-hidden="true"
          className="w-10 h-1 rounded-full mx-auto mb-3 sm:hidden"
          style={{ backgroundColor: skin.hairline }}
        />

        {/* Top header line */}
        <div className="flex items-center justify-between gap-3">
          <div
            id="ps-sheet-title"
            className="text-xs font-mono font-bold uppercase tracking-[0.08em] truncate"
            style={{ color: skin.inkMuted }}
          >
            {boardFilled
              ? 'BOARD COMPLETE'
              : isCleared
                ? level >= MAX_LEVEL
                  ? 'Victory'
                  : 'Level Cleared'
                : 'Game Over'}{' '}
            · {modeLabel}
          </div>
          <span
            className="shrink-0 rounded-[6px] border px-2 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-[0.06em] tabular-nums"
            style={{
              borderColor: skin.hairline,
              backgroundColor: skin.surfaceElevated,
              color: skin.ink,
            }}
          >
            L{level} · {streakMultiplier > 1 ? `${streakMultiplier.toFixed(2).replace(/\.?0+$/, '')}X` : '1X'}
          </span>
        </div>

        {/* Hero Score Numeral */}
        <div className="mt-3 text-center">
          <div
            className="text-4xl sm:text-5xl font-bold leading-none tabular-nums tracking-[-0.01em]"
            style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
          >
            {score.toLocaleString()}
          </div>
          {boardFilled ? (
            <div className="mt-1.5 text-[11px] font-mono" style={{ color: skin.accent }}>
              Zero free cells remain. Seed {seedCode} logged.
            </div>
          ) : isNewBest ? (
            <div
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-mono font-bold tabular-nums"
              style={{ color: skin.accent }}
            >
              <Trophy className="w-3.5 h-3.5" />
              NEW BEST{deltaBest > 0 ? ` (+${deltaBest.toLocaleString()} vs ${bestScore.toLocaleString()})` : ''}
            </div>
          ) : !isCleared && deathReason ? (
            <div className="mt-1.5 text-[11px] font-mono" style={{ color: skin.textMuted }}>
              {deathReason === 'WALL' ? 'Wall collision' : 'Self collision'}
            </div>
          ) : null}
        </div>

        {/* Competitive Integrity Score Breakdown */}
        <div
          className="mt-4 rounded-[10px] border p-3.5 text-xs font-mono tabular-nums space-y-1.5"
          style={{
            borderColor: skin.hairline,
            backgroundColor: skin.boardBg,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span style={{ color: skin.inkMuted }}>Base Score (pure run)</span>
            <span className="font-semibold" style={{ color: skin.ink }}>
              {baseScore.toLocaleString()}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span style={{ color: skin.inkMuted }}>
              Streak Multiplier ({streakDays > 0 ? `${streakTierName} · Day ${streakDays}` : 'No streak'})
            </span>
            <span
              className="font-semibold"
              style={{ color: streakMultiplier > 1 ? skin.accent : skin.inkMuted }}
            >
              × {streakMultiplier.toFixed(2)}
            </span>
          </div>
          <div
            className="pt-1.5 border-t flex items-center justify-between gap-2 font-bold"
            style={{ borderColor: skin.hairline, color: skin.ink }}
          >
            <span>Final Ranked Total</span>
            <span>{score.toLocaleString()}</span>
          </div>
          <div
            className="pt-1 text-[11px] flex items-center justify-between gap-2 flex-wrap"
            style={{ color: skin.textMuted }}
          >
            <span>
              Length {length} · Diamonds {diamondsEaten}
            </span>
            <span>{seedCode}</span>
          </div>
        </div>

        {/* Badges unlocked this run (hidden if none unlocked) */}
        {unlockedThisRun.length > 0 && (
          <div className="mt-4">
            <div className="flex items-center justify-between">
              <span
                className="text-[10px] font-mono font-bold uppercase tracking-[0.08em]"
                style={{ color: skin.accent }}
              >
                New Badge Unlocked{streakDays > 0 ? ` (${streakTierName} flare)` : ''}
              </span>
              <button
                type="button"
                onClick={onOpenBadges}
                className="text-[11px] font-mono underline underline-offset-4 whitespace-nowrap shrink-0"
                style={{ color: skin.inkMuted }}
              >
                All badges
              </button>
            </div>
            <div className="mt-2 flex flex-col gap-2">
              {unlockedThisRun.slice(0, 3).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={onOpenBadges}
                  className="w-full text-left flex items-center gap-3 rounded-[10px] border px-3 py-2.5 transition-transform active:scale-[0.99]"
                  style={{
                    borderColor: skin.border,
                    backgroundColor: skin.surfaceElevated,
                  }}
                >
                  <div
                    className={`w-8 h-8 rounded-[8px] border flex items-center justify-center shrink-0 ${badgeFlareClassName}`}
                    style={{
                      borderColor: skin.accent,
                      backgroundColor: isPrismFlare ? skin.surface : skin.accent,
                      color: isPrismFlare ? skin.ink : skin.accentInk,
                    }}
                  >
                    <BadgeIcon id={b.icon} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div
                      className="text-xs font-bold truncate"
                      style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
                    >
                      {b.title}
                    </div>
                    <div className="text-[11px] font-mono truncate" style={{ color: skin.inkMuted }}>
                      {b.description}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Top scores compact link */}
        {topScores.length > 0 && (
          <div className="mt-3 flex items-center justify-between text-[11px] font-mono tabular-nums">
            <span style={{ color: skin.textMuted }}>
              Top Local #{1}: <strong style={{ color: skin.ink }}>{topScores[0].score.toLocaleString()}</strong>
            </span>
            <button
              type="button"
              onClick={onOpenBoard}
              className="underline underline-offset-4 whitespace-nowrap"
              style={{ color: skin.inkMuted }}
            >
              View Top 10
            </button>
          </div>
        )}

        {/* Primary & Expandable Replay / Share Actions */}
        <div className="mt-4 flex flex-col gap-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {canAdvance ? (
              <button
                type="button"
                onClick={onNextLevel}
                className="min-h-[46px] px-4 py-2.5 rounded-[10px] font-mono font-bold text-xs uppercase tracking-[0.04em] flex items-center justify-center gap-2 transition-transform active:scale-[0.98] whitespace-nowrap"
                style={{ backgroundColor: skin.accent, color: skin.accentInk }}
              >
                Next Level ({level + 1})
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onPlayAgain}
                className="min-h-[46px] px-4 py-2.5 rounded-[10px] font-mono font-bold text-xs uppercase tracking-[0.04em] flex items-center justify-center gap-2 transition-transform active:scale-[0.98] whitespace-nowrap"
                style={{ backgroundColor: skin.accent, color: skin.accentInk }}
              >
                <RotateCcw className="w-4 h-4" />
                Play Again
              </button>
            )}

            <button
              type="button"
              onClick={() => setReplayMenuOpen((open) => !open)}
              aria-expanded={replayMenuOpen}
              className="min-h-[46px] px-4 py-2.5 rounded-[10px] border font-mono font-bold text-xs uppercase tracking-[0.04em] flex items-center justify-center gap-2 transition-transform active:scale-[0.98] whitespace-nowrap"
              style={{
                borderColor: replayMenuOpen ? skin.accent : skin.border,
                backgroundColor: skin.surfaceElevated,
                color: skin.ink,
              }}
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Watch / Share
            </button>
          </div>

          {replayMenuOpen && (
            <div
              className="rounded-[10px] border p-2 grid grid-cols-1 sm:grid-cols-3 gap-1.5 animate-fade-in"
              style={{
                borderColor: skin.hairline,
                backgroundColor: skin.boardBg,
              }}
            >
              <button
                type="button"
                disabled={!canWatchReplay}
                onClick={onWatchReplay}
                className="min-h-[38px] px-2.5 rounded-[8px] border text-[11px] font-mono font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                style={{
                  borderColor: skin.border,
                  backgroundColor: skin.surfaceElevated,
                  color: skin.ink,
                }}
              >
                <Play className="w-3 h-3 fill-current" />
                Watch
              </button>
              <button
                type="button"
                disabled={!canWatchReplay}
                onClick={handleCopyReplayLink}
                className="min-h-[38px] px-2.5 rounded-[8px] border text-[11px] font-mono font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                style={{
                  borderColor: skin.border,
                  backgroundColor: skin.surfaceElevated,
                  color: copiedLink ? skin.accent : skin.ink,
                }}
              >
                {copiedLink ? <Check className="w-3 h-3" /> : <Link2 className="w-3 h-3" />}
                {copiedLink ? 'Copied' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={onOpenShareCard}
                className="min-h-[38px] px-2.5 rounded-[8px] border text-[11px] font-mono font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                style={{
                  borderColor: skin.border,
                  backgroundColor: skin.surfaceElevated,
                  color: skin.ink,
                }}
              >
                <Share2 className="w-3 h-3" />
                Share Card
              </button>
            </div>
          )}

          {canAdvance && (
            <button
              type="button"
              onClick={onPlayAgain}
              className="min-h-[40px] px-4 py-2 rounded-[10px] border font-mono text-xs font-medium flex items-center justify-center gap-2 whitespace-nowrap"
              style={{
                borderColor: skin.hairline,
                color: skin.inkMuted,
                backgroundColor: 'transparent',
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Replay Level {level}
            </button>
          )}

          <p className="text-center text-[10px] font-mono" style={{ color: skin.textMuted }}>
            Press Space / Enter · Deterministic input log
          </p>
        </div>

        {/* Engraved ShadowSpark Technologies footer stamp */}
        <div
          className="mt-4 pt-3 border-t flex items-center justify-between gap-3 text-[10px] font-mono uppercase tracking-[0.08em]"
          style={{
            borderColor: skin.hairline,
            color: skin.isDark ? '#8FB09C' : skin.inkMuted,
          }}
        >
          <span className="truncate">ShadowSpark Technologies</span>
          <span className="whitespace-nowrap shrink-0 lowercase tracking-normal">
            shadowspark-tech.com · {seedCode}
          </span>
        </div>
      </div>
    </div>
  );
};
