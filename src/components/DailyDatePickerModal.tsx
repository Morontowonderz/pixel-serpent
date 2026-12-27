import React, { useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { DailySeed, MIN_DAILY_YEAR } from '../core/dailySeed';
import { SkinPalette } from '../core/themes';
import { ScoreEntry } from '../core/types';

interface DailyDatePickerModalProps {
  selectedSeed: number;
  mazeScores: readonly ScoreEntry[];
  skin: SkinPalette;
  onSelectSeed: (seed: number) => void;
  onClose: () => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

export const DailyDatePickerModal: React.FC<DailyDatePickerModalProps> = ({
  selectedSeed,
  mazeScores,
  skin,
  onSelectSeed,
  onClose,
}) => {
  const today = useMemo(() => new Date(), []);
  const todaySeed = DailySeed.todaySeed(today);
  const yesterdaySeed = DailySeed.offsetSeed(-1, today);
  const lastWeekSeed = DailySeed.offsetSeed(-7, today);
  const minInput = `${MIN_DAILY_YEAR}-01-01`;
  const maxInput = DailySeed.formatCode(todaySeed);

  const initialParts = DailySeed.parseParts(selectedSeed);
  const [draftSeed, setDraftSeed] = useState<number>(selectedSeed);
  const [viewYear, setViewYear] = useState<number>(initialParts.year);
  const [viewMonth, setViewMonth] = useState<number>(initialParts.month - 1); // 0-indexed
  const [inputError, setInputError] = useState<string | null>(null);

  // Best Daily Maze score per seed across all levels
  const bestBySeed = useMemo(() => {
    const map = new Map<number, number>();
    for (const entry of mazeScores) {
      if (entry.mode !== 'MAZE') continue;
      const prev = map.get(entry.seed) ?? 0;
      if (entry.score > prev) {
        map.set(entry.seed, entry.score);
      }
    }
    return map;
  }, [mazeScores]);

  const monthLabel = useMemo(
    () =>
      new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      }),
    [viewYear, viewMonth],
  );

  const canGoPrev = viewYear > MIN_DAILY_YEAR || viewMonth > 0;
  const canGoNext =
    viewYear < today.getFullYear() ||
    (viewYear === today.getFullYear() && viewMonth < today.getMonth());

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number; seed: number } | null> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({
        day,
        seed: DailySeed.seedForDate(viewYear, viewMonth + 1, day),
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const jumpToSeed = (seed: number) => {
    const parts = DailySeed.parseParts(seed);
    setDraftSeed(seed);
    setViewYear(parts.year);
    setViewMonth(parts.month - 1);
    setInputError(null);
  };

  const handleManualDateChange = (raw: string) => {
    if (!raw) return;
    const parsed = DailySeed.parseInputValue(raw, today);
    if (parsed === null) {
      setInputError(`Choose a date between ${minInput} and ${maxInput}.`);
      return;
    }
    jumpToSeed(parsed);
  };

  const handlePrevMonth = () => {
    if (!canGoPrev) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canGoNext) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const draftBest = bestBySeed.get(draftSeed) ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.58)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ps-date-picker-title"
    >
      <div
        className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border shadow-2xl animate-sheet-up overflow-hidden pb-safe"
        style={{
          backgroundColor: skin.surface,
          borderColor: skin.border,
          color: skin.ink,
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 px-5 py-4 border-b shrink-0"
          style={{ borderColor: skin.border }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Calendar className="w-5 h-5 shrink-0" style={{ color: skin.accent }} />
            <div className="min-w-0">
              <h2
                id="ps-date-picker-title"
                className="text-base font-bold leading-tight truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Daily Maze Archive
              </h2>
              <p className="text-[11px]" style={{ color: skin.inkMuted }}>
                Replay any past day&apos;s deterministic maze seed
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close date picker"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border shrink-0"
            style={{
              borderColor: skin.border,
              backgroundColor: skin.surfaceElevated,
              color: skin.ink,
            }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 flex flex-col gap-4">
          {/* Quick jumps */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { label: 'Today', seed: todaySeed },
                { label: 'Yesterday', seed: yesterdaySeed },
                { label: '7 Days Ago', seed: lastWeekSeed },
              ] as const
            ).map((preset) => {
              const active = draftSeed === preset.seed;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => jumpToSeed(preset.seed)}
                  className="min-h-[40px] px-2 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors"
                  style={{
                    borderColor: active ? skin.accent : skin.border,
                    backgroundColor: active ? skin.accent : skin.surfaceElevated,
                    color: active ? skin.accentInk : skin.ink,
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Direct YYYY-MM-DD date input */}
          <div>
            <label
              htmlFor="ps-daily-date-input"
              className="block text-xs font-medium mb-1.5"
              style={{ color: skin.inkMuted }}
            >
              Jump to date
            </label>
            <input
              id="ps-daily-date-input"
              type="date"
              value={DailySeed.formatCode(draftSeed)}
              min={minInput}
              max={maxInput}
              onChange={(e) => handleManualDateChange(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border font-mono text-sm tabular-nums focus-visible:outline-2"
              style={{
                borderColor: inputError ? skin.danger : skin.border,
                backgroundColor: skin.surfaceElevated,
                color: skin.ink,
                colorScheme: skin.isDark ? 'dark' : 'light',
              }}
            />
            {inputError && (
              <p className="mt-1 text-xs" style={{ color: skin.danger }}>
                {inputError}
              </p>
            )}
          </div>

          {/* Interactive month calendar */}
          <div
            className="rounded-xl border p-3.5"
            style={{
              borderColor: skin.border,
              backgroundColor: skin.surfaceElevated,
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                onClick={handlePrevMonth}
                disabled={!canGoPrev}
                aria-label="Previous month"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border disabled:opacity-35"
                style={{
                  borderColor: skin.border,
                  backgroundColor: skin.surface,
                  color: skin.ink,
                }}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-semibold">{monthLabel}</span>
              <button
                type="button"
                onClick={handleNextMonth}
                disabled={!canGoNext}
                aria-label="Next month"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border disabled:opacity-35"
                style={{
                  borderColor: skin.border,
                  backgroundColor: skin.surface,
                  color: skin.ink,
                }}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 mb-1">
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="text-center text-[11px] font-medium py-1"
                  style={{ color: skin.inkMuted }}
                >
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell) return <div key={`blank-${idx}`} />;
                const isFuture = cell.seed > todaySeed;
                const isSelected = cell.seed === draftSeed;
                const isToday = cell.seed === todaySeed;
                const hasScore = bestBySeed.has(cell.seed);

                return (
                  <button
                    key={cell.seed}
                    type="button"
                    disabled={isFuture}
                    onClick={() => {
                      setDraftSeed(cell.seed);
                      setInputError(null);
                    }}
                    aria-label={`${DailySeed.formatHuman(cell.seed)}${hasScore ? `, best score ${bestBySeed.get(cell.seed)}` : ''}`}
                    className="relative min-h-[38px] rounded-lg text-xs font-mono font-semibold tabular-nums flex flex-col items-center justify-center transition-colors disabled:opacity-25 disabled:cursor-not-allowed"
                    style={{
                      backgroundColor: isSelected ? skin.accent : 'transparent',
                      color: isSelected ? skin.accentInk : skin.ink,
                      outline:
                        isToday && !isSelected
                          ? `1px solid ${skin.border}`
                          : 'none',
                    }}
                  >
                    <span>{cell.day}</span>
                    {hasScore && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 w-1 h-1 rounded-full"
                        style={{
                          backgroundColor: isSelected ? skin.accentInk : skin.accent,
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected seed summary */}
          <div
            className="flex items-center justify-between gap-3 pt-1 text-xs"
            style={{ color: skin.inkMuted }}
          >
            <div>
              <div className="font-semibold text-sm" style={{ color: skin.ink }}>
                {DailySeed.formatHuman(draftSeed)}
              </div>
              <div className="font-mono tabular-nums">
                Seed {DailySeed.formatCode(draftSeed)}
                {draftSeed === todaySeed ? ' · Today' : ''}
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-[11px]">Best Score</div>
              <div className="text-sm font-bold" style={{ color: skin.ink }}>
                {draftBest > 0 ? draftBest : '—'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onSelectSeed(draftSeed);
              onClose();
            }}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl font-bold text-sm transition-transform active:scale-[0.98] whitespace-nowrap"
            style={{
              backgroundColor: skin.accent,
              color: skin.accentInk,
            }}
          >
            {draftSeed === todaySeed ? 'Play Today’s Maze' : `Play ${DailySeed.formatShort(draftSeed)} Maze`}
          </button>
        </div>
      </div>
    </div>
  );
};
