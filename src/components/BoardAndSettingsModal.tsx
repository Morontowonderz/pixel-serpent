import React, { useState } from 'react';
import { Lock, Play, Trash2, X } from 'lucide-react';
import { ACHIEVEMENTS } from '../core/achievements';
import { DailySeed } from '../core/dailySeed';
import { DIFFICULTY_CURVE } from '../core/levels';
import {
  badgeFlareClass,
  evaluateEffectiveStreak,
  formatMultiplier,
  getStreakReward,
} from '../core/streak';
import { SKIN_LIST, SkinPalette } from '../core/themes';
import {
  DpadPosition,
  GameMode,
  HapticIntensity,
  ReducedMotionMode,
  RunReplay,
  SaveFile,
  Settings,
} from '../core/types';
import { haptics } from '../platform/haptics';
import { getBoard } from '../platform/scoreStore';
import { soundPlayer } from '../platform/soundPlayer';
import { BadgeIcon } from './BadgeIcon';
import { ClearScoresControl, PWAInstallButton } from './PWAInstallButton';
import { OpenAIAdsPreference } from './OpenAIAdsPreference';

export type ModalTab = 'scores' | 'badges' | 'settings' | 'about';

const VIBRATION_LEVELS: readonly { id: HapticIntensity; label: string }[] = [
  { id: 'subtle', label: 'Light' },
  { id: 'standard', label: 'Medium' },
  { id: 'strong', label: 'Heavy' },
];

interface BoardAndSettingsModalProps {
  initialTab: ModalTab;
  save: SaveFile;
  skin: SkinPalette;
  currentMode: GameMode;
  currentLevel: number;
  isRunPaused?: boolean;
  onUpdateSettings: (patch: Partial<Settings>) => void;
  onClearScores: () => void;
  onClearBadges: () => void;
  onResetAllData?: () => void;
  onWatchReplay: (replay: RunReplay) => void;
  onClose: () => void;
}

const ResetBadgesControl: React.FC<{ skin: SkinPalette; onConfirm: () => void }> = ({
  skin,
  onConfirm,
}) => {
  const [armed, setArmed] = useState(false);

  if (armed) {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setArmed(false)}
          className="min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium whitespace-nowrap"
          style={{ borderColor: skin.border, color: skin.inkMuted }}
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm();
            setArmed(false);
          }}
          className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap"
          style={{ backgroundColor: skin.danger, color: skin.isDark ? '#0B0F14' : '#9BBC0F' }}
        >
          Confirm Reset
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setArmed(true)}
      className="min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
      style={{
        borderColor: skin.border,
        color: skin.ink,
        backgroundColor: skin.surfaceElevated,
      }}
    >
      <Trash2 className="w-3.5 h-3.5" />
      Reset Badges
    </button>
  );
};

export const BoardAndSettingsModal: React.FC<BoardAndSettingsModalProps> = ({
  initialTab,
  save,
  skin,
  currentMode,
  currentLevel,
  isRunPaused = false,
  onUpdateSettings,
  onClearScores,
  onClearBadges,
  onResetAllData,
  onWatchReplay,
  onClose,
}) => {
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [filterMode, setFilterMode] = useState<GameMode>(currentMode);
  const [filterLevel, setFilterLevel] = useState<number>(currentLevel);
  const [showPrivacyNote, setShowPrivacyNote] = useState(false);
  const [resetAllArmed, setResetAllArmed] = useState(false);

  const board = getBoard(save, filterMode, filterLevel);
  const { settings, stats, unlockedBadges, streak } = save;
  const badgeCtx = { stats, bestLength: save.bestLength };
  const unlockedCount = Object.keys(unlockedBadges).length;
  const streakDays = evaluateEffectiveStreak(streak);
  const streakReward = getStreakReward(streakDays);
  const activeFlareClass = badgeFlareClass(streakReward.flare);

  const toggleRow = (
    label: string,
    description: string,
    checked: boolean,
    onChange: (next: boolean) => void,
  ) => (
    <div
      className="flex items-center justify-between gap-4 py-3 border-b"
      style={{ borderColor: skin.border }}
    >
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs" style={{ color: skin.inkMuted }}>
          {description}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="relative shrink-0 w-12 h-7 rounded-full border transition-colors flex items-center px-1"
        style={{
          backgroundColor: checked ? skin.accent : skin.surfaceElevated,
          borderColor: checked ? skin.accent : skin.border,
        }}
      >
        <span
          className="w-5 h-5 rounded-full transition-transform"
          style={{
            backgroundColor: checked ? skin.accentInk : skin.inkMuted,
            transform: checked ? 'translateX(18px)' : 'translateX(0)',
          }}
        />
      </button>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.58)' }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border shadow-2xl animate-sheet-up overflow-hidden pb-safe"
        style={{
          backgroundColor: skin.surface,
          borderColor: skin.border,
          color: skin.ink,
        }}
      >
        {/* Header with 3-tab segmented switch */}
        <div
          className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b shrink-0"
          style={{ borderColor: skin.border }}
        >
          <div
            className="flex items-center gap-1 p-1 rounded-xl overflow-x-auto"
            style={{ backgroundColor: skin.surfaceElevated }}
          >
            {(
              [
                { id: 'scores', label: 'Scores' },
                { id: 'badges', label: `Badges ${unlockedCount}/${ACHIEVEMENTS.length}` },
                { id: 'settings', label: 'Settings' },
                { id: 'about', label: 'About' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className="min-h-[40px] px-2.5 sm:px-3.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors shrink-0"
                style={{
                  backgroundColor: tab === item.id ? skin.accent : 'transparent',
                  color: tab === item.id ? skin.accentInk : skin.inkMuted,
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border shrink-0"
            style={{
              borderColor: skin.border,
              color: skin.ink,
              backgroundColor: skin.surfaceElevated,
            }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1">
          {tab === 'scores' && (
            <div>
              {/* Mode filter */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-1 p-1 rounded-xl" style={{ backgroundColor: skin.surfaceElevated }}>
                  {(['WRAP', 'MAZE'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setFilterMode(m)}
                      className="min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap"
                      style={{
                        backgroundColor: filterMode === m ? skin.accent : 'transparent',
                        color: filterMode === m ? skin.accentInk : skin.inkMuted,
                      }}
                    >
                      {m === 'WRAP' ? 'Classic Wrap' : 'Daily Maze'}
                    </button>
                  ))}
                </div>
                <span className="text-xs font-mono tabular-nums" style={{ color: skin.inkMuted }}>
                  Best length {save.bestLength}
                </span>
              </div>

              {/* Level 1-9 selector */}
              <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1">
                {DIFFICULTY_CURVE.map((row) => (
                  <button
                    key={row.level}
                    type="button"
                    onClick={() => setFilterLevel(row.level)}
                    className="min-h-[40px] min-w-[40px] px-2 rounded-lg border text-xs font-mono font-semibold tabular-nums shrink-0"
                    style={{
                      borderColor: filterLevel === row.level ? skin.accent : skin.border,
                      backgroundColor: filterLevel === row.level ? skin.accent : skin.surfaceElevated,
                      color: filterLevel === row.level ? skin.accentInk : skin.ink,
                    }}
                  >
                    L{row.level}
                  </button>
                ))}
              </div>

              {/* Top 10 table */}
              {board.length === 0 ? (
                <div
                  className="mt-6 rounded-xl border p-8 text-center text-sm"
                  style={{ borderColor: skin.border, color: skin.inkMuted }}
                >
                  No local scores recorded for {filterMode === 'MAZE' ? 'Daily Maze' : 'Classic Wrap'} Level {filterLevel} yet.
                </div>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="border-b text-xs text-left" style={{ borderColor: skin.border, color: skin.inkMuted }}>
                        <th className="py-2 pr-2 font-medium">Rank</th>
                        <th className="py-2 px-2 font-medium text-right">Score</th>
                        <th className="py-2 px-2 font-medium text-right">Len</th>
                        <th className="py-2 px-2 font-medium text-right">{filterMode === 'MAZE' ? 'Seed' : 'Date'}</th>
                        <th className="py-2 pl-2 font-medium text-right">Replay</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono tabular-nums">
                      {board.map((entry, idx) => {
                        const savedReplay = save.replays[entry.id];
                        return (
                          <tr key={entry.id} className="border-b" style={{ borderColor: skin.border }}>
                            <td className="py-2.5 pr-2 font-semibold">#{idx + 1}</td>
                            <td className="py-2.5 px-2 text-right">
                              <div className="font-bold leading-tight">{entry.score}</div>
                              {typeof entry.baseScore === 'number' && entry.baseScore !== entry.score && (
                                <div className="text-[10px] leading-tight" style={{ color: skin.textMuted }}>
                                  Base {entry.baseScore}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-right" style={{ color: skin.inkMuted }}>
                              {entry.length}
                            </td>
                            <td className="py-2.5 px-2 text-right text-xs" style={{ color: skin.inkMuted }}>
                              {filterMode === 'MAZE'
                                ? DailySeed.formatCode(entry.seed)
                                : entry.dateIso.slice(5, 10)}
                            </td>
                            <td className="py-1.5 pl-2 text-right">
                              {savedReplay ? (
                                <button
                                  type="button"
                                  onClick={() => onWatchReplay(savedReplay)}
                                  aria-label={`Watch replay for rank ${idx + 1}`}
                                  className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border text-xs font-sans font-semibold whitespace-nowrap"
                                  style={{
                                    borderColor: skin.border,
                                    backgroundColor: skin.surfaceElevated,
                                    color: skin.ink,
                                  }}
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                  Watch
                                </button>
                              ) : (
                                <span className="text-xs" style={{ color: skin.inkMuted }}>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="mt-5 flex items-center justify-between gap-3 pt-2">
                <span className="text-xs" style={{ color: skin.inkMuted }}>
                  Stored locally on this device
                </span>
                <ClearScoresControl skin={skin} onConfirmClear={onClearScores} />
              </div>
            </div>
          )}

          {tab === 'badges' && (
            <div>
              {/* Lifetime stats summary strip */}
              <div
                className="grid grid-cols-4 gap-2 pb-4 border-b"
                style={{ borderColor: skin.border }}
              >
                <div>
                  <div className="text-[11px]" style={{ color: skin.inkMuted }}>Foods</div>
                  <div className="text-lg font-bold font-mono tabular-nums">{stats.totalFoods}</div>
                </div>
                <div>
                  <div className="text-[11px]" style={{ color: skin.inkMuted }}>Bonuses</div>
                  <div className="text-lg font-bold font-mono tabular-nums">{stats.totalBonuses}</div>
                </div>
                <div>
                  <div className="text-[11px]" style={{ color: skin.inkMuted }}>Best</div>
                  <div className="text-lg font-bold font-mono tabular-nums">{stats.bestScore}</div>
                </div>
                <div>
                  <div className="text-[11px]" style={{ color: skin.inkMuted }}>Runs</div>
                  <div className="text-lg font-bold font-mono tabular-nums">{stats.totalRuns}</div>
                </div>
              </div>

              {/* Active streak badge flare banner */}
              {streakReward.tier > 0 && (
                <div
                  className="mt-3 rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  style={{
                    borderColor: skin.accent,
                    backgroundColor: skin.surfaceElevated,
                  }}
                >
                  <span className="font-semibold" style={{ color: skin.ink }}>
                    {streakReward.name} Flare active ({streakDays}d streak)
                  </span>
                  <span className="font-mono font-bold tabular-nums" style={{ color: skin.accent }}>
                    {formatMultiplier(streakReward.startingMultiplier)} Start
                  </span>
                </div>
              )}

              {/* 2-column retro badge grid */}
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ACHIEVEMENTS.map((def) => {
                  const unlockedAt = unlockedBadges[def.id];
                  const unlocked = Boolean(unlockedAt);
                  const current = def.progress(badgeCtx);
                  const pct = Math.max(0, Math.min(100, Math.round((current / def.target) * 100)));

                  return (
                    <div
                      key={def.id}
                      className="rounded-xl border p-3.5 flex flex-col justify-between gap-2.5"
                      style={{
                        borderColor: unlocked ? skin.accent : skin.border,
                        backgroundColor: unlocked ? skin.surfaceElevated : 'transparent',
                      }}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
                            unlocked ? activeFlareClass : ''
                          }`}
                          style={{
                            borderColor: unlocked ? skin.accent : skin.border,
                            backgroundColor:
                              unlocked && streakReward.flare === 'prism'
                                ? skin.surface
                                : unlocked
                                  ? skin.accent
                                  : skin.surfaceElevated,
                            color:
                              unlocked && streakReward.flare === 'prism'
                                ? skin.ink
                                : unlocked
                                  ? skin.accentInk
                                  : skin.inkMuted,
                          }}
                        >
                          {unlocked ? (
                            <BadgeIcon id={def.icon} className="w-5 h-5" />
                          ) : (
                            <Lock className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <div
                              className="text-xs font-bold leading-snug truncate"
                              style={{
                                fontFamily: 'var(--font-display)',
                                color: unlocked ? skin.ink : skin.inkMuted,
                              }}
                            >
                              {def.title}
                            </div>
                            <span
                              className="text-[9px] font-mono uppercase tracking-[0.06em] shrink-0"
                              style={{ color: skin.textMuted }}
                            >
                              {def.rarity}
                            </span>
                          </div>
                          <p
                            className="mt-0.5 text-[11px] leading-snug"
                            style={{ color: skin.inkMuted }}
                          >
                            {unlocked ? def.caption : def.description}
                          </p>
                        </div>
                      </div>

                      {unlocked ? (
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                          <span className="font-semibold" style={{ color: skin.accent }}>
                            Unlocked
                          </span>
                          <span style={{ color: skin.inkMuted }}>
                            {unlockedAt.slice(0, 10)}
                          </span>
                        </div>
                      ) : (
                        <div>
                          <div
                            className="w-full h-1.5 rounded-full overflow-hidden"
                            style={{ backgroundColor: skin.surfaceElevated }}
                          >
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: skin.inkMuted,
                              }}
                            />
                          </div>
                          <div
                            className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums"
                            style={{ color: skin.inkMuted }}
                          >
                            <span>Locked</span>
                            <span>
                              {current}/{def.target}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 flex items-center justify-between gap-3 pt-2">
                <span className="text-xs" style={{ color: skin.inkMuted }}>
                  {unlockedCount} of {ACHIEVEMENTS.length} badges unlocked
                </span>
                <ResetBadgesControl skin={skin} onConfirm={onClearBadges} />
              </div>
            </div>
          )}

          {tab === 'settings' && (
            <div>
              {/* Display Skin Picker */}
              <div className="pb-4 border-b" style={{ borderColor: skin.border }}>
                <div className="text-sm font-medium mb-3">Display Skin</div>
                <div className="grid grid-cols-3 gap-2.5">
                  {SKIN_LIST.map((palette) => {
                    const active = settings.skin === palette.id;
                    return (
                      <button
                        key={palette.id}
                        type="button"
                        onClick={() => onUpdateSettings({ skin: palette.id })}
                        className="rounded-xl border p-2.5 text-left transition-transform active:scale-[0.97]"
                        style={{
                          borderColor: active ? skin.accent : skin.border,
                          backgroundColor: active ? skin.surfaceElevated : 'transparent',
                          outline: active ? `2px solid ${skin.accent}` : 'none',
                          outlineOffset: '-1px',
                        }}
                      >
                        <div
                          className="w-full h-10 rounded-lg border flex items-center justify-center gap-1.5"
                          style={{
                            backgroundColor: palette.boardBg,
                            borderColor: palette.boardFrame,
                          }}
                        >
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: palette.snakeBody }}
                          />
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: palette.snakeHead }}
                          />
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: palette.foodNormal }}
                          />
                        </div>
                        <div className="mt-2 text-xs font-semibold truncate">{palette.name}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Toggles */}
              <div className="mt-1">
                {toggleRow(
                  'Arcade Sound',
                  'Master audio switch for synthesized SFX and chiptune pulse',
                  settings.sound,
                  (sound) => onUpdateSettings({ sound }),
                )}
                <div
                  className="py-3 border-b"
                  style={{ borderColor: skin.border }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="ps-sfx-volume" className="text-sm font-medium">
                      SFX Volume
                    </label>
                    <span
                      className="text-xs font-mono font-semibold tabular-nums"
                      style={{ color: settings.sound ? skin.ink : skin.inkMuted }}
                    >
                      {settings.sfxVolume}%
                    </span>
                  </div>
                  <p className="text-xs mt-0.5" style={{ color: skin.inkMuted }}>
                    {settings.sound
                      ? 'Fine-tune sound effects independently from master mute'
                      : 'Master audio is muted · Saved level applies when unmuted'}
                  </p>
                  <input
                    id="ps-sfx-volume"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={settings.sfxVolume}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      soundPlayer.setSfxVolume(next);
                      onUpdateSettings({ sfxVolume: next });
                    }}
                    onPointerUp={(e) => {
                      const next = Number(e.currentTarget.value);
                      if (settings.sound && next > 0) {
                        soundPlayer.setSfxVolume(next);
                        soundPlayer.previewSfx();
                      }
                    }}
                    onKeyUp={(e) => {
                      if (
                        e.key === 'ArrowLeft' ||
                        e.key === 'ArrowRight' ||
                        e.key === 'ArrowUp' ||
                        e.key === 'ArrowDown'
                      ) {
                        const next = Number(e.currentTarget.value);
                        if (settings.sound && next > 0) {
                          soundPlayer.setSfxVolume(next);
                          soundPlayer.previewSfx();
                        }
                      }
                    }}
                    className={`mt-2.5 w-full h-2 rounded-full cursor-pointer transition-opacity ${
                      settings.sound ? 'opacity-100' : 'opacity-50'
                    }`}
                    style={{ accentColor: skin.accent }}
                  />
                </div>
                {toggleRow(
                  'Chiptune Pulse',
                  'Optional retro bass loop during active play (off by default)',
                  settings.music,
                  (music) => onUpdateSettings({ music }),
                )}
                {toggleRow(
                  'Haptic Vibration',
                  'Scaled pulse feedback for power-ups, badges, and high scores',
                  settings.vibration,
                  (vibration) => onUpdateSettings({ vibration }),
                )}
                {(() => {
                  const rawIndex = VIBRATION_LEVELS.findIndex((lvl) => lvl.id === settings.hapticIntensity);
                  const strengthIndex = rawIndex >= 0 ? rawIndex : 1;
                  const currentStrength = VIBRATION_LEVELS[strengthIndex];
                  const applyStrength = (next: HapticIntensity) => {
                    haptics.setIntensity(next);
                    onUpdateSettings({ hapticIntensity: next });
                    if (settings.vibration) {
                      haptics.preview(next);
                    }
                  };
                  return (
                    <div
                      className="py-3 border-b"
                      style={{ borderColor: skin.border }}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <label htmlFor="ps-vibration-strength" className="text-sm font-medium">
                          Vibration Strength
                        </label>
                        <span
                          className="text-xs font-mono font-semibold"
                          style={{ color: settings.vibration ? skin.ink : skin.inkMuted }}
                        >
                          {currentStrength.label}
                        </span>
                      </div>
                      <p className="text-xs mt-0.5" style={{ color: skin.inkMuted }}>
                        {settings.vibration
                          ? 'Slide between Light, Medium, and Heavy to preview pulse feel'
                          : 'Vibration is off · Saved strength applies when enabled'}
                      </p>
                      <input
                        id="ps-vibration-strength"
                        type="range"
                        min={0}
                        max={2}
                        step={1}
                        value={strengthIndex}
                        aria-valuetext={currentStrength.label}
                        onChange={(e) => {
                          const next = VIBRATION_LEVELS[Number(e.target.value)]?.id ?? 'standard';
                          applyStrength(next);
                        }}
                        className={`mt-2.5 w-full h-2 rounded-full cursor-pointer transition-opacity ${
                          settings.vibration ? 'opacity-100' : 'opacity-50'
                        }`}
                        style={{ accentColor: skin.accent }}
                      />
                      <div className="mt-1.5 flex items-center justify-between">
                        {VIBRATION_LEVELS.map((lvl, idx) => {
                          const active = idx === strengthIndex;
                          return (
                            <button
                              key={lvl.id}
                              type="button"
                              onClick={() => applyStrength(lvl.id)}
                              className="text-[11px] font-medium px-1 py-0.5 rounded transition-colors"
                              style={{
                                color: active
                                  ? settings.vibration
                                    ? skin.accent
                                    : skin.ink
                                  : skin.inkMuted,
                              }}
                            >
                              {lvl.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
                <div
                  className="py-3 border-b"
                  style={{ borderColor: skin.border }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="ps-swipe-sensitivity" className="text-sm font-medium">
                      Swipe Dead Zone
                    </label>
                    <span className="text-xs font-mono font-semibold tabular-nums" style={{ color: skin.inkMuted }}>
                      {settings.swipeDeadZone} px
                    </span>
                  </div>
                  <p className="text-xs mt-0.5" style={{ color: skin.inkMuted }}>
                    Lower triggers turns faster · Higher prevents accidental taps
                  </p>
                  <input
                    id="ps-swipe-sensitivity"
                    type="range"
                    min={16}
                    max={48}
                    step={2}
                    value={settings.swipeDeadZone}
                    onChange={(e) => onUpdateSettings({ swipeDeadZone: Number(e.target.value) })}
                    className="mt-2.5 w-full h-2 rounded-full cursor-pointer"
                    style={{ accentColor: skin.accent }}
                  />
                </div>
                {toggleRow(
                  'On-Screen D-Pad',
                  'Hidden by default so the full board stays spacious on phones',
                  settings.showDpad,
                  (showDpad) => onUpdateSettings({ showDpad }),
                )}
                {settings.showDpad && (
                  <div
                    className="flex items-center justify-between gap-3 py-3 border-b"
                    style={{ borderColor: skin.border }}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium">D-Pad Position</div>
                      <div className="text-xs" style={{ color: skin.inkMuted }}>
                        Align for left- or right-handed thumb play
                      </div>
                    </div>
                    <div
                      className="flex items-center gap-0.5 p-1 rounded-xl shrink-0"
                      style={{ backgroundColor: skin.surfaceElevated }}
                    >
                      {(['left', 'center', 'right'] as const).map((pos) => {
                        const active = settings.dpadPosition === pos;
                        const label = pos === 'left' ? 'Left' : pos === 'center' ? 'Center' : 'Right';
                        return (
                          <button
                            key={pos}
                            type="button"
                            onClick={() => onUpdateSettings({ dpadPosition: pos as DpadPosition })}
                            className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors"
                            style={{
                              backgroundColor: active ? skin.accent : 'transparent',
                              color: active ? skin.accentInk : skin.inkMuted,
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {toggleRow(
                  'CRT Scanlines',
                  'Subtle 14% scanline & vignette overlay (zero text blur)',
                  settings.crtScanlines,
                  (crtScanlines) => onUpdateSettings({ crtScanlines }),
                )}
                <div
                  className="flex items-center justify-between gap-3 py-3 border-b"
                  style={{ borderColor: skin.hairline }}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium">Reduced Motion</div>
                    <div className="text-xs" style={{ color: skin.inkMuted }}>
                      Auto-follows system setting or override manually
                    </div>
                  </div>
                  <div
                    className="flex items-center gap-0.5 p-1 rounded-xl shrink-0"
                    style={{ backgroundColor: skin.surfaceElevated }}
                  >
                    {(['auto', 'on', 'off'] as const).map((opt) => {
                      const active = settings.reducedMotion === opt;
                      const label = opt === 'auto' ? 'Auto' : opt === 'on' ? 'On' : 'Off';
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => onUpdateSettings({ reducedMotion: opt as ReducedMotionMode })}
                          className="min-h-[34px] px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors"
                          style={{
                            backgroundColor: active ? skin.accent : 'transparent',
                            color: active ? skin.accentInk : skin.inkMuted,
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {toggleRow(
                  'Timing & Queue Overlay',
                  'Show tick speed, daily seed, and buffered turns above the board',
                  settings.debugHud,
                  (debugHud) => onUpdateSettings({ debugHud }),
                )}
              </div>

              {/* Install App */}
              <div className="mt-5">
                <PWAInstallButton skin={skin} variant="full" />
              </div>

              {/* SHADOWSPARK LABS studio & legal card */}
              <div
                className="mt-5 rounded-[14px] border p-4"
                style={{
                  borderColor: skin.border,
                  backgroundColor: skin.surfaceElevated,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-block rounded-[6px] border px-2 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-[0.12em]"
                    style={{
                      borderColor: skin.hairline,
                      backgroundColor: skin.boardBg,
                      color: skin.isDark ? '#8FB09C' : skin.inkMuted,
                    }}
                  >
                    ShadowSpark Labs
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab('about')}
                    className="text-[11px] font-medium underline underline-offset-4 whitespace-nowrap"
                    style={{ color: skin.inkMuted }}
                  >
                    Why a Snake game?
                  </button>
                </div>
                <div
                  className="mt-2 text-sm font-bold"
                  style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
                >
                  Built by ShadowSpark Technologies
                </div>
                <p className="mt-1.5 text-xs leading-relaxed" style={{ color: skin.inkMuted }}>
                  Pixel Serpent is a zero-bloat arcade experiment from ShadowSpark Labs. Runs use discrete grid ticks, seeded Daily Mazes, and deterministic input-log replays so scores stay auditable and every failure stays honest. Local saves stay in your browser, with no forced sign-ups.
                </p>

                <div
                  className="mt-3 pt-2.5 border-t flex items-center justify-between gap-3 flex-wrap"
                  style={{ borderColor: skin.hairline }}
                >
                  <a
                    href="https://shadowspark-tech.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-mono font-semibold underline underline-offset-4 whitespace-nowrap"
                    style={{ color: skin.accent }}
                  >
                    shadowspark-tech.com ↗
                  </a>
                  <span className="text-[11px]" style={{ color: skin.textMuted }}>
                    {isRunPaused
                      ? 'Opens new tab · paused run stays safe'
                      : 'Local-only · no external accounts'}
                  </span>
                </div>

                {/* Game-specific inline privacy disclosure (avoids cold link to enterprise KYC policy) */}
                {showPrivacyNote && (
                  <div
                    className="mt-3 rounded-[10px] border p-3 text-[11px] font-mono leading-relaxed space-y-2 animate-fade-in"
                    style={{
                      borderColor: skin.hairline,
                      backgroundColor: skin.boardBg,
                      color: skin.inkMuted,
                    }}
                  >
                    <div className="text-[10px] font-bold uppercase tracking-[0.08em]" style={{ color: skin.ink }}>
                      PIXEL SERPENT • GAME PRIVACY
                    </div>
                    <p>
                      No accounts or biometrics are required for core gameplay. Scores, streaks, and replays are stored in your browser; clearing site data resets them. Optional online labs and sharing use online features.
                    </p>
                    <OpenAIAdsPreference />
                    <div className="flex items-center gap-3 flex-wrap" style={{ color: skin.textMuted }}>
                      <a
                        href="https://shadowspark-tech.com/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-4 whitespace-nowrap"
                      >
                        Parent Privacy ↗
                      </a>
                      <a
                        href="https://shadowspark-tech.com/terms"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-4 whitespace-nowrap"
                      >
                        Parent Terms ↗
                      </a>
                    </div>
                  </div>
                )}

                {/* Subtle legal & guarded Reset Local Data footer */}
                <div
                  className="mt-3 pt-2.5 border-t flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono"
                  style={{ borderColor: skin.hairline, color: skin.textMuted }}
                >
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setShowPrivacyNote((v) => !v)}
                      className="underline underline-offset-4 whitespace-nowrap"
                    >
                      {showPrivacyNote ? 'Hide Privacy' : 'Privacy'}
                    </button>
                    <a
                      href="https://shadowspark-tech.com/terms"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-4 whitespace-nowrap"
                    >
                      Terms ↗
                    </a>
                  </div>
                  {onResetAllData && (
                    resetAllArmed ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setResetAllArmed(false)}
                          className="underline underline-offset-4 whitespace-nowrap"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onResetAllData();
                            setResetAllArmed(false);
                          }}
                          className="font-bold underline underline-offset-4 whitespace-nowrap"
                          style={{ color: skin.danger }}
                        >
                          Confirm Reset
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setResetAllArmed(true)}
                        className="underline underline-offset-4 whitespace-nowrap"
                        style={{ color: skin.danger }}
                      >
                        Reset Local Data
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'about' && (
            <div className="flex flex-col gap-5">
              <div>
                <div
                  className="text-[10px] font-mono font-semibold uppercase tracking-[0.16em]"
                  style={{ color: skin.isDark ? '#8FB09C' : skin.inkMuted }}
                >
                  ShadowSpark Labs / Experiment 01
                </div>
                <h3
                  className="mt-2 text-xl sm:text-2xl font-bold tracking-tight leading-snug"
                  style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
                >
                  Precision arcade craft, zero bloat.
                </h3>
                <p className="mt-3 text-sm leading-relaxed" style={{ color: skin.inkMuted }}>
                  Pixel Serpent is an experimental game from ShadowSpark Labs—built on the same engineering rules behind our applied-AI and workflow systems: explicit state, reproducible outcomes, and calm interfaces. Every Daily Maze is seeded deterministically. Every replay reconstructs your exact run from its input log, not a screen recording. No accounts, no dark-pattern popups, no noise on the grid.
                </p>
                <p
                  className="mt-3 pl-3 border-l-2 text-sm italic leading-relaxed"
                  style={{
                    borderColor: skin.isDark ? '#769684' : skin.border,
                    color: skin.ink,
                  }}
                >
                  Products should degrade deliberately, not fail ambiguously—even when it’s just you, a glowing pellet, and one bad corner.
                </p>
              </div>

              {/* Two-tiered CTAs */}
              <div className="flex items-center gap-4 flex-wrap">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[46px] px-6 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 transition-transform active:scale-[0.98] whitespace-nowrap"
                  style={{
                    backgroundColor: skin.accent,
                    color: skin.accentInk,
                  }}
                >
                  <Play className="w-4 h-4 fill-current" />
                  Play Now
                </button>
                <a
                  href="https://shadowspark-tech.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold underline underline-offset-4 whitespace-nowrap"
                  style={{ color: skin.ink }}
                >
                  About ShadowSpark ↗
                </a>
              </div>

              {isRunPaused && (
                <p className="text-xs" style={{ color: skin.inkMuted }}>
                  External links open in a new tab—your paused run remains right where you left it.
                </p>
              )}

              {/* Minimal studio footer */}
              <div
                className="pt-4 border-t flex flex-col gap-2"
                style={{ borderColor: skin.border }}
              >
                <div className="flex items-center justify-between gap-3 flex-wrap text-xs">
                  <span
                    className="font-mono uppercase tracking-[0.1em] text-[10px]"
                    style={{ color: skin.isDark ? '#8FB09C' : skin.inkMuted }}
                  >
                    ShadowSpark Technologies
                  </span>
                  <div className="flex items-center gap-3 flex-wrap">
                    <a
                      href="https://shadowspark-tech.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-4 whitespace-nowrap"
                      style={{ color: skin.inkMuted }}
                    >
                      Lodgist ↗
                    </a>
                    <a
                      href="https://shadowspark-tech.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-4 whitespace-nowrap"
                      style={{ color: skin.inkMuted }}
                    >
                      Architecture Notes ↗
                    </a>
                    <a
                      href="https://shadowspark-tech.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-4 whitespace-nowrap"
                      style={{ color: skin.inkMuted }}
                    >
                      Contact ↗
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
