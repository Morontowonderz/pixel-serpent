import React, { useEffect, useState } from 'react';
import { Award, Check, Flame, Lock, X } from 'lucide-react';
import { ACHIEVEMENTS } from '../core/achievements';
import { DailySeed } from '../core/dailySeed';
import {
  badgeFlareClass,
  buildWeekCalendar,
  evaluateEffectiveStreak,
  formatMultiplier,
  getNextStreakTier,
  getStreakReward,
  isCheckedInToday,
  STREAK_TIERS,
} from '../core/streak';
import { SkinPalette } from '../core/themes';
import { PlayerStats, StreakFlareId, StreakState } from '../core/types';
import { BadgeIcon } from './BadgeIcon';

interface DailyStreakModalProps {
  streak: StreakState;
  stats: PlayerStats;
  bestLength: number;
  unlockedBadges: Readonly<Record<string, string>>;
  skin: SkinPalette;
  initialTab?: 'streak' | 'badges';
  onCheckIn: () => void;
  onClose: () => void;
}

function getCountdownToMidnight(): string {
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const diffMs = Math.max(0, nextMidnight.getTime() - now.getTime());
  const totalMin = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `${String(hours).padStart(2, '0')}H ${String(mins).padStart(2, '0')}M`;
}

function getTierColor(flare: StreakFlareId, fallback: string): string {
  switch (flare) {
    case 'spark':
      return '#7BE6AE';
    case 'phosphor':
      return '#49F2D0';
    case 'prism':
      return '#6DA8FF';
    case 'nova':
      return '#FFB547';
    default:
      return fallback;
  }
}

export const DailyStreakModal: React.FC<DailyStreakModalProps> = ({
  streak,
  stats,
  bestLength,
  unlockedBadges,
  skin,
  initialTab = 'streak',
  onCheckIn,
  onClose,
}) => {
  const [tab, setTab] = useState<'streak' | 'badges'>(initialTab);
  const [countdown, setCountdown] = useState<string>(() => getCountdownToMidnight());

  const todaySeed = DailySeed.todaySeed();
  const checkedToday = isCheckedInToday(streak, todaySeed);
  const effectiveStreak = evaluateEffectiveStreak(streak, todaySeed);
  const reward = getStreakReward(effectiveStreak);
  const nextTier = getNextStreakTier(effectiveStreak);
  const week = buildWeekCalendar(streak, todaySeed);

  const [previewFlare, setPreviewFlare] = useState<StreakFlareId>(
    reward.tier > 0 ? reward.flare : 'spark',
  );

  useEffect(() => {
    if (reward.tier > 0) {
      setPreviewFlare(reward.flare);
    }
  }, [reward.flare, reward.tier]);

  useEffect(() => {
    if (!checkedToday) return;
    setCountdown(getCountdownToMidnight());
    const id = window.setInterval(() => setCountdown(getCountdownToMidnight()), 30_000);
    return () => window.clearInterval(id);
  }, [checkedToday]);

  const badgeCtx = { stats, bestLength };
  const unlockedList = ACHIEVEMENTS.filter((def) => Boolean(unlockedBadges[def.id]));
  const unlockedCount = unlockedList.length;
  const previewClass = badgeFlareClass(previewFlare);
  const previewTierObj = STREAK_TIERS.find((t) => t.flare === previewFlare) ?? STREAK_TIERS[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in backdrop-blur-[6px]"
      style={{ backgroundColor: skin.scrimBg }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ps-streak-title"
    >
      <div
        className="w-full max-w-[460px] max-h-[90dvh] flex flex-col rounded-t-[14px] sm:rounded-[14px] border shadow-2xl animate-sheet-up overflow-hidden pb-safe"
        style={{
          backgroundColor: skin.surface,
          borderColor: skin.border,
          color: skin.ink,
        }}
      >
        {/* 2-tab CRT header: STREAK | BADGES (X/10) */}
        <div
          className="flex items-center justify-between gap-2 px-4 py-3 border-b shrink-0"
          style={{ borderColor: skin.hairline }}
        >
          <div
            className="flex items-center gap-1 p-1 rounded-[10px]"
            style={{ backgroundColor: skin.surfaceElevated }}
          >
            <button
              type="button"
              id="ps-streak-title"
              onClick={() => setTab('streak')}
              className="min-h-[38px] px-3.5 rounded-[8px] text-xs font-mono font-bold uppercase tracking-[0.06em] whitespace-nowrap transition-colors"
              style={{
                backgroundColor: tab === 'streak' ? skin.accent : 'transparent',
                color: tab === 'streak' ? skin.accentInk : skin.inkMuted,
              }}
            >
              Streak
            </button>
            <button
              type="button"
              onClick={() => setTab('badges')}
              className="min-h-[38px] px-3.5 rounded-[8px] text-xs font-mono font-bold uppercase tracking-[0.06em] tabular-nums whitespace-nowrap transition-colors"
              style={{
                backgroundColor: tab === 'badges' ? skin.accent : 'transparent',
                color: tab === 'badges' ? skin.accentInk : skin.inkMuted,
              }}
            >
              Badges ({unlockedCount}/{ACHIEVEMENTS.length})
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close daily streak"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-[10px] border shrink-0"
            style={{
              borderColor: skin.border,
              backgroundColor: skin.surfaceElevated,
              color: skin.ink,
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 flex flex-col gap-4">
          {tab === 'streak' ? (
            <>
              {/* Hero streak readout */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div
                    className="text-lg sm:text-xl font-bold flex items-center gap-2 leading-none"
                    style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
                  >
                    <Flame
                      className="w-5 h-5 shrink-0"
                      style={{ color: skin.isDark ? getTierColor(reward.flare, skin.inkMuted) : skin.ink }}
                    />
                    <span className="tabular-nums">{effectiveStreak}-DAY STREAK</span>
                  </div>
                  <p className="mt-1.5 text-xs font-mono" style={{ color: skin.inkMuted }}>
                    {nextTier
                      ? `Next tier in ${nextTier.daysRemaining}d → ${nextTier.reward.name} ${formatMultiplier(nextTier.reward.startingMultiplier)}`
                      : 'Max tier unlocked · Nova 2x active'}
                  </p>
                </div>
                <span
                  className="shrink-0 rounded-[6px] border px-2 py-1 text-[10px] font-mono font-semibold uppercase tracking-[0.08em] tabular-nums"
                  style={{
                    borderColor: reward.tier > 0 ? skin.accent : skin.hairline,
                    backgroundColor: skin.surfaceElevated,
                    color: reward.tier > 0 ? skin.accent : skin.textMuted,
                  }}
                >
                  {reward.tier > 0
                    ? `${reward.name} · ${formatMultiplier(reward.startingMultiplier)}`
                    : 'No Bonus'}
                </span>
              </div>

              {/* Interactive 4-tier ladder (click any node to live-preview its flare!) */}
              <div>
                <div className="grid grid-cols-4 gap-2">
                  {STREAK_TIERS.map((tier) => {
                    const reached = effectiveStreak >= tier.minDays;
                    const previewing = previewFlare === tier.flare;
                    const tierColor = skin.isDark ? getTierColor(tier.flare, skin.accent) : skin.ink;
                    return (
                      <button
                        key={tier.flare}
                        type="button"
                        onClick={() => setPreviewFlare(tier.flare)}
                        className={`rounded-[10px] border p-2 text-center transition-transform active:scale-[0.97] ${
                          previewing ? badgeFlareClass(tier.flare) : ''
                        }`}
                        style={{
                          borderColor: previewing
                            ? tierColor
                            : reached
                              ? skin.border
                              : skin.hairline,
                          backgroundColor: reached ? skin.surfaceElevated : skin.boardBg,
                          color: reached ? skin.ink : skin.textMuted,
                        }}
                      >
                        <div className="text-[11px] font-mono font-bold tabular-nums flex items-center justify-center gap-0.5">
                          {reached ? <Check className="w-3 h-3 shrink-0" /> : <span>○</span>}
                          <span>{tier.minDays}d</span>
                        </div>
                        <div
                          className="mt-1 text-[10px] font-mono font-bold uppercase tracking-[0.06em]"
                          style={{ color: reached ? tierColor : skin.textMuted }}
                        >
                          {tier.name}
                        </div>
                        <div className="mt-0.5 text-[10px] font-mono tabular-nums" style={{ color: skin.inkMuted }}>
                          {formatMultiplier(tier.startingMultiplier)}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11px] font-mono text-center" style={{ color: skin.textMuted }}>
                  Tap any tier to preview its flare below · Best streak {streak.bestStreak}d
                </p>
              </div>

              {/* 7-day calendar strip */}
              <div className="grid grid-cols-7 gap-1.5">
                {week.map((day) => (
                  <div
                    key={day.seed}
                    className="flex flex-col items-center justify-center rounded-[8px] border py-1.5 gap-0.5"
                    style={{
                      borderColor: day.checked
                        ? skin.accent
                        : day.isToday
                          ? skin.border
                          : skin.hairline,
                      backgroundColor: day.checked ? skin.accent : skin.surfaceElevated,
                      color: day.checked ? skin.accentInk : skin.textMuted,
                    }}
                  >
                    <span className="text-[10px] font-mono font-semibold leading-none">
                      {day.dayLetter}
                    </span>
                    {day.checked ? (
                      <Check className="w-3 h-3" strokeWidth={2.8} />
                    ) : (
                      <span className="text-[11px] font-mono tabular-nums leading-none">
                        {day.dayNum}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {/* Check-in primary action button */}
              <button
                type="button"
                onClick={onCheckIn}
                disabled={checkedToday}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-[10px] font-mono text-xs sm:text-sm font-bold uppercase tracking-[0.04em] flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:cursor-not-allowed tabular-nums"
                style={{
                  backgroundColor: checkedToday ? skin.surfaceElevated : skin.accent,
                  color: checkedToday ? skin.textMuted : skin.accentInk,
                  border: checkedToday ? `1px solid ${skin.hairline}` : 'none',
                }}
              >
                {checkedToday ? (
                  <>
                    <Check className="w-4 h-4" />
                    Checked In · Next in {countdown}
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    Check In Today (+1d → {getStreakReward(effectiveStreak + 1).name}{' '}
                    {formatMultiplier(getStreakReward(effectiveStreak + 1).startingMultiplier)})
                  </>
                )}
              </button>

              {/* Live Flare Preview across unlocked badges */}
              <div
                className="pt-3 border-t"
                style={{ borderColor: skin.hairline }}
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span
                    className="text-[10px] font-mono font-semibold uppercase tracking-[0.08em]"
                    style={{ color: skin.inkMuted }}
                  >
                    Flare Preview · {previewTierObj.name} ({formatMultiplier(previewTierObj.startingMultiplier)})
                  </span>
                  {previewFlare !== reward.flare && reward.tier > 0 && (
                    <span className="text-[10px] font-mono" style={{ color: skin.textMuted }}>
                      Preview
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {(unlockedList.length > 0 ? unlockedList.slice(0, 3) : ACHIEVEMENTS.slice(0, 3)).map((b) => {
                    const isUnlocked = Boolean(unlockedBadges[b.id]);
                    return (
                      <div
                        key={b.id}
                        className={`inline-flex items-center gap-2 rounded-[8px] border px-2.5 py-1.5 text-xs font-mono font-semibold ${previewClass}`}
                        style={{
                          borderColor: skin.border,
                          backgroundColor: skin.surfaceElevated,
                          color: isUnlocked ? skin.ink : skin.inkMuted,
                        }}
                      >
                        <BadgeIcon id={b.icon} className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{b.title}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Deliberate degradation policy note */}
              <p
                className="text-[11px] leading-relaxed font-mono"
                style={{ color: skin.textMuted }}
              >
                Miss a calendar day and multiplier steps back to Spark 1x. Unlocked badges remain permanently yours. Stored locally in your browser—clearing site data resets local streaks.
              </p>
            </>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs font-mono" style={{ color: skin.inkMuted }}>
                <span>
                  {unlockedCount} of {ACHIEVEMENTS.length} unlocked
                </span>
                <span>
                  Active Flare: <strong style={{ color: skin.accent }}>{reward.name}</strong>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ACHIEVEMENTS.map((def) => {
                  const unlockedAt = unlockedBadges[def.id];
                  const unlocked = Boolean(unlockedAt);
                  const current = def.progress(badgeCtx);
                  const pct = Math.max(0, Math.min(100, Math.round((current / def.target) * 100)));
                  return (
                    <div
                      key={def.id}
                      className="rounded-[10px] border p-3 flex flex-col gap-2"
                      style={{
                        borderColor: unlocked ? skin.border : skin.hairline,
                        backgroundColor: unlocked ? skin.surfaceElevated : 'transparent',
                      }}
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-9 h-9 rounded-[8px] border flex items-center justify-center shrink-0 ${
                            unlocked ? badgeFlareClass(reward.flare) : ''
                          }`}
                          style={{
                            borderColor: unlocked ? skin.accent : skin.hairline,
                            backgroundColor:
                              unlocked && reward.flare === 'prism'
                                ? skin.surface
                                : unlocked
                                  ? skin.accent
                                  : skin.boardBg,
                            color:
                              unlocked && reward.flare === 'prism'
                                ? skin.ink
                                : unlocked
                                  ? skin.accentInk
                                  : skin.textMuted,
                          }}
                        >
                          {unlocked ? <BadgeIcon id={def.icon} className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="text-xs font-mono font-bold truncate" style={{ color: unlocked ? skin.ink : skin.inkMuted }}>
                              {def.title}
                            </div>
                            <span className="text-[9px] font-mono uppercase tracking-[0.06em] shrink-0" style={{ color: skin.textMuted }}>
                              {def.rarity}
                            </span>
                          </div>
                          <div className="text-[11px] truncate" style={{ color: skin.textMuted }}>
                            {unlocked ? def.caption : def.description}
                          </div>
                        </div>
                      </div>
                      {!unlocked && (
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: skin.boardBg }}>
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: skin.border }} />
                          </div>
                          <span className="text-[10px] font-mono tabular-nums" style={{ color: skin.textMuted }}>
                            {current}/{def.target}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {unlockedCount === 0 && (
                <div className="flex items-center gap-2 text-xs font-mono" style={{ color: skin.textMuted }}>
                  <Award className="w-4 h-4 shrink-0" />
                  <span>Play a run to unlock your first retro badge.</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
