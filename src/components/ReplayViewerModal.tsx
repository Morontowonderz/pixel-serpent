import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { DailySeed } from '../core/dailySeed';
import {
  buildReplayEngineAtTick,
  createTurnMap,
  stepReplayTick,
} from '../core/replay';
import { RuleEngine } from '../core/ruleEngine';
import { SkinPalette } from '../core/themes';
import { RunReplay } from '../core/types';
import { soundPlayer } from '../platform/soundPlayer';
import { GameCanvas } from './GameCanvas';

interface ReplayViewerModalProps {
  replay: RunReplay;
  skin: SkinPalette;
  showScanlines?: boolean;
  reducedMotion?: boolean;
  onClose: () => void;
}

const SPEEDS = [0.5, 1, 2, 4] as const;

export const ReplayViewerModal: React.FC<ReplayViewerModalProps> = ({
  replay,
  skin,
  showScanlines = true,
  reducedMotion,
  onClose,
}) => {
  const turnMap = useMemo(() => createTurnMap(replay), [replay]);
  const engineRef = useRef<RuleEngine>(buildReplayEngineAtTick(replay, 0));

  const [tick, setTick] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [popup, setPopup] = useState<string | null>(null);
  const [renderVersion, setRenderVersion] = useState(0);

  const playingRef = useRef(playing);
  playingRef.current = playing;

  const speedRef = useRef(speed);
  speedRef.current = speed;

  const accumRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const popupTimerRef = useRef<number | null>(null);

  const flashPopup = useCallback((text: string) => {
    if (popupTimerRef.current !== null) {
      window.clearTimeout(popupTimerRef.current);
    }
    setPopup(text);
    popupTimerRef.current = window.setTimeout(() => setPopup(null), 650);
  }, []);

  useEffect(() => {
    return () => {
      if (popupTimerRef.current !== null) {
        window.clearTimeout(popupTimerRef.current);
      }
    };
  }, []);

  const seekTo = useCallback(
    (targetTick: number, keepPlaying = false) => {
      const clamped = Math.max(0, Math.min(replay.totalTicks, Math.floor(targetTick)));
      engineRef.current = buildReplayEngineAtTick(replay, clamped);
      accumRef.current = 0;
      lastFrameRef.current = null;
      setPopup(null);
      setTick(clamped);
      setRenderVersion((v) => v + 1);
      if (!keepPlaying) {
        setPlaying(false);
      }
    },
    [replay],
  );

  const stepForward = useCallback(() => {
    const eng = engineRef.current;
    if (eng.tickCount >= replay.totalTicks || !eng.alive || eng.cleared) {
      setPlaying(false);
      return;
    }
    setPlaying(false);
    const events = stepReplayTick(eng, turnMap);
    for (const ev of events) {
      if (ev.type === 'AteFood') flashPopup(`+${ev.points}`);
      else if (ev.type === 'AteBonus') flashPopup(`+${ev.points} Bonus`);
      else if (ev.type === 'AtePowerUp') flashPopup(`+${ev.points} ${ev.powerUp}`);
    }
    setTick(eng.tickCount);
    setRenderVersion((v) => v + 1);
  }, [replay.totalTicks, turnMap, flashPopup]);

  const stepBack = useCallback(() => {
    seekTo(tick - 1, false);
  }, [seekTo, tick]);

  // Playback loop driven by exact tick durations scaled by playback speed
  useEffect(() => {
    if (!playing) {
      lastFrameRef.current = null;
      accumRef.current = 0;
      return;
    }

    let rafId = 0;
    const loop = (now: number) => {
      if (!playingRef.current) return;
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
        rafId = requestAnimationFrame(loop);
        return;
      }

      const delta = Math.min(Math.max(now - lastFrameRef.current, 0), 100);
      lastFrameRef.current = now;
      accumRef.current += delta * speedRef.current;

      const eng = engineRef.current;
      let changed = false;

      while (eng.tickCount < replay.totalTicks && eng.alive && !eng.cleared) {
        const stepMs = eng.effectiveTickMs();
        if (accumRef.current < stepMs) break;
        accumRef.current -= stepMs;
        const events = stepReplayTick(eng, turnMap);
        changed = true;

        for (const ev of events) {
          if (ev.type === 'AteFood') {
            soundPlayer.eat();
            flashPopup(`+${ev.points}`);
          } else if (ev.type === 'AteBonus') {
            soundPlayer.bonus();
            flashPopup(`+${ev.points} Bonus`);
          } else if (ev.type === 'AtePowerUp') {
            soundPlayer.powerUp(ev.powerUp);
            flashPopup(`+${ev.points}`);
          } else if (ev.type === 'LevelCleared') {
            soundPlayer.levelClear();
          } else if (ev.type === 'DiedSelf' || ev.type === 'DiedWall') {
            soundPlayer.death();
          }
        }
      }

      if (changed) {
        setTick(eng.tickCount);
        setRenderVersion((v) => v + 1);
      }

      if (eng.tickCount >= replay.totalTicks || !eng.alive || eng.cleared) {
        setPlaying(false);
        return;
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [playing, replay.totalTicks, turnMap, flashPopup]);

  const handleTogglePlay = () => {
    if (tick >= replay.totalTicks) {
      seekTo(0, true);
      return;
    }
    setPlaying((p) => !p);
  };

  const eng = engineRef.current;
  const isFinished = tick >= replay.totalTicks;
  const modeLabel = replay.mode === 'MAZE' ? 'Daily Maze' : 'Classic Wrap';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ps-replay-title"
    >
      <div
        className="w-full max-w-xl max-h-[94dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border shadow-2xl animate-sheet-up overflow-hidden pb-safe"
        style={{
          backgroundColor: skin.surface,
          borderColor: skin.border,
          color: skin.ink,
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 px-5 py-3.5 border-b shrink-0"
          style={{ borderColor: skin.border }}
        >
          <div className="min-w-0">
            <h2
              id="ps-replay-title"
              className="text-base font-bold leading-tight truncate"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Run Replay
            </h2>
            <p className="text-xs font-mono tabular-nums truncate" style={{ color: skin.inkMuted }}>
              {modeLabel} · L{replay.level}
              {replay.mode === 'MAZE' ? ` · ${DailySeed.formatCode(replay.seed)}` : ''} · {replay.turns.length} turns
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close replay viewer"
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

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 flex flex-col gap-3">
          {/* Live Replay Metrics */}
          <div className="flex items-center justify-between gap-4 text-xs font-mono tabular-nums px-0.5">
            <div className="flex items-center gap-4">
              <span>
                Score <strong style={{ color: skin.ink }}>{eng.score}</strong>
              </span>
              <span style={{ color: skin.inkMuted }}>
                Len <strong style={{ color: skin.ink }}>{eng.snake.length}</strong>
              </span>
              <span style={{ color: skin.inkMuted }}>
                Tick <strong style={{ color: skin.ink }}>{tick}/{replay.totalTicks}</strong>
              </span>
            </div>
            {isFinished && (
              <span className="font-semibold" style={{ color: skin.accent }}>
                {replay.outcome === 'LEVEL_CLEARED' ? 'Cleared' : 'Ended'}
              </span>
            )}
          </div>

          {/* Read-only Board */}
          <div className="relative w-full aspect-[4/3] flex flex-col">
            <div className="pointer-events-none flex-1 min-h-0 flex flex-col">
              <GameCanvas
                engine={eng}
                renderVersion={renderVersion}
                skin={skin}
                isDead={!eng.alive}
                showScanlines={showScanlines}
                reducedMotion={reducedMotion}
                onDirection={() => {}}
              />
            </div>

            {popup && (
              <div
                className="pointer-events-none absolute top-3 right-3 px-2.5 py-1 rounded-lg font-mono text-xs font-bold tabular-nums animate-fade-in"
                style={{
                  backgroundColor: skin.accent,
                  color: skin.accentInk,
                }}
              >
                {popup}
              </div>
            )}
          </div>

          {/* Interactive Scrubber */}
          <div className="pt-1">
            <input
              type="range"
              aria-label="Replay timeline scrubber"
              min={0}
              max={Math.max(1, replay.totalTicks)}
              value={tick}
              onChange={(e) => seekTo(Number(e.target.value), false)}
              className="w-full h-2 rounded-full cursor-pointer"
              style={{ accentColor: skin.accent }}
            />
          </div>

          {/* Transport Controls */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => seekTo(0, false)}
                aria-label="Restart replay"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border"
                style={{
                  borderColor: skin.border,
                  backgroundColor: skin.surfaceElevated,
                  color: skin.ink,
                }}
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={stepBack}
                disabled={tick <= 0}
                aria-label="Previous tick"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border disabled:opacity-35"
                style={{
                  borderColor: skin.border,
                  backgroundColor: skin.surfaceElevated,
                  color: skin.ink,
                }}
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={playing ? 'Pause replay' : isFinished ? 'Replay again' : 'Play replay'}
                className="min-h-[44px] px-5 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap"
                style={{
                  backgroundColor: skin.accent,
                  color: skin.accentInk,
                }}
              >
                {playing ? (
                  <>
                    <Pause className="w-4 h-4" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    {isFinished ? 'Replay' : 'Play'}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={stepForward}
                disabled={isFinished}
                aria-label="Next tick"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border disabled:opacity-35"
                style={{
                  borderColor: skin.border,
                  backgroundColor: skin.surfaceElevated,
                  color: skin.ink,
                }}
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            {/* Playback Speed */}
            <div
              className="flex items-center gap-0.5 p-1 rounded-xl"
              style={{ backgroundColor: skin.surfaceElevated }}
              aria-label="Playback speed"
            >
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  className="min-h-[36px] px-2.5 rounded-lg text-xs font-mono font-semibold tabular-nums whitespace-nowrap"
                  style={{
                    backgroundColor: speed === s ? skin.accent : 'transparent',
                    color: speed === s ? skin.accentInk : skin.inkMuted,
                  }}
                >
                  {s}x
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
