import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Calendar, FlaskConical } from 'lucide-react';
import { DailySeed } from '../core/dailySeed';
import { Cell, Direction } from '../core/types';
import { OpenAIAdsPreference } from './OpenAIAdsPreference';

interface LandingViewProps {
  onPlayNow: () => void;
  onPlayDailyMaze: () => void;
  onOpenLabs?: () => void;
  showScanlines: boolean;
  reducedMotion: boolean;
}

const MINI_SIZE = 12;

/**
 * Compact 12×12 attract-mode AI serpent navigating warm amber pellets inside a CRT bezel.
 */
const AttractModeCanvas: React.FC<{ showScanlines: boolean; reducedMotion: boolean }> = ({
  showScanlines,
  reducedMotion,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const snake: Cell[] = [
      { x: 5, y: 6 },
      { x: 4, y: 6 },
      { x: 3, y: 6 },
      { x: 2, y: 6 },
    ];
    let dir: Direction = 'RIGHT';
    let food: Cell = { x: 9, y: 3 };
    let tickCount = 0;

    const spawnFood = () => {
      const free: Cell[] = [];
      for (let y = 0; y < MINI_SIZE; y++) {
        for (let x = 0; x < MINI_SIZE; x++) {
          if (!snake.some((s) => s.x === x && s.y === y)) {
            free.push({ x, y });
          }
        }
      }
      if (free.length > 0) {
        food = free[(tickCount * 7 + snake.length * 13) % free.length];
      }
    };

    const nextCell = (head: Cell, d: Direction): Cell => {
      if (d === 'UP') return { x: head.x, y: (head.y - 1 + MINI_SIZE) % MINI_SIZE };
      if (d === 'DOWN') return { x: head.x, y: (head.y + 1) % MINI_SIZE };
      if (d === 'LEFT') return { x: (head.x - 1 + MINI_SIZE) % MINI_SIZE, y: head.y };
      return { x: (head.x + 1) % MINI_SIZE, y: head.y };
    };

    const step = () => {
      const head = snake[0];
      const dirs: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
      const opposite: Record<Direction, Direction> = {
        UP: 'DOWN',
        DOWN: 'UP',
        LEFT: 'RIGHT',
        RIGHT: 'LEFT',
      };
      const safeDirs = dirs.filter((d) => {
        if (d === opposite[dir]) return false;
        const nc = nextCell(head, d);
        return !snake.slice(0, -1).some((s) => s.x === nc.x && s.y === nc.y);
      });
      if (safeDirs.length > 0) {
        safeDirs.sort((a, b) => {
          const ca = nextCell(head, a);
          const cb = nextCell(head, b);
          const da = Math.abs(ca.x - food.x) + Math.abs(ca.y - food.y);
          const db = Math.abs(cb.x - food.x) + Math.abs(cb.y - food.y);
          return da - db;
        });
        dir = safeDirs[0];
      }
      const next = nextCell(head, dir);
      snake.unshift(next);
      if (next.x === food.x && next.y === food.y) {
        if (snake.length >= 16) snake.pop();
        spawnFood();
      } else {
        snake.pop();
      }
      tickCount += 1;
    };

    const draw = () => {
      const size = 288;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cell = size / MINI_SIZE;

      ctx.fillStyle = '#0B1911';
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = '#162E20';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < MINI_SIZE; i++) {
        ctx.moveTo(i * cell + 0.5, 0);
        ctx.lineTo(i * cell + 0.5, size);
        ctx.moveTo(0, i * cell + 0.5);
        ctx.lineTo(size, i * cell + 0.5);
      }
      ctx.stroke();

      // Warm amber pellet + glow
      const fx = (food.x + 0.5) * cell;
      const fy = (food.y + 0.5) * cell;
      ctx.fillStyle = 'rgba(255, 181, 71, 0.28)';
      ctx.beginPath();
      ctx.arc(fx, fy, cell * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFB547';
      ctx.beginPath();
      ctx.arc(fx, fy, cell * 0.31, 0, Math.PI * 2);
      ctx.fill();

      // AI serpent with emerald head-to-tail falloff
      for (let i = snake.length - 1; i >= 0; i--) {
        const seg = snake[i];
        const isHead = i === 0;
        const pad = isHead ? 1.5 : 2.2;
        ctx.fillStyle = isHead ? '#2EE585' : '#1D8C53';
        ctx.globalAlpha = isHead ? 1 : Math.max(0.45, 1 - (i / snake.length) * 0.48);
        ctx.fillRect(seg.x * cell + pad, seg.y * cell + pad, cell - pad * 2, cell - pad * 2);
        ctx.globalAlpha = 1;
        if (isHead) {
          ctx.fillStyle = '#0B1911';
          ctx.fillRect(seg.x * cell + cell * 0.6, seg.y * cell + cell * 0.28, 3, 3);
          ctx.fillRect(seg.x * cell + cell * 0.6, seg.y * cell + cell * 0.58, 3, 3);
        }
      }
    };

    draw();
    if (reducedMotion) return;
    const id = window.setInterval(() => {
      step();
      draw();
    }, 175);
    return () => window.clearInterval(id);
  }, [reducedMotion]);

  return (
    <div
      className="relative rounded-[14px] border-2 border-dashed p-1.5 shadow-2xl shrink-0"
      style={{
        backgroundColor: '#13261B',
        borderColor: 'rgba(46, 229, 133, 0.48)',
      }}
    >
      <div className="relative w-[264px] h-[264px] sm:w-[288px] sm:h-[288px] rounded-[10px] overflow-hidden">
        <canvas ref={canvasRef} className="block w-full h-full" />
        {showScanlines && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 crt-scanlines" />
        )}
      </div>
    </div>
  );
};

export const LandingView: React.FC<LandingViewProps> = ({
  onPlayNow,
  onPlayDailyMaze,
  onOpenLabs,
  showScanlines,
  reducedMotion,
}) => {
  const [showPrivacy, setShowPrivacy] = useState(false);
  const todaySeed = DailySeed.todaySeed();
  const todayCode = DailySeed.formatCode(todaySeed);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, a, input, select, textarea')) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onPlayNow();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onPlayNow]);

  return (
    <div
      className="min-h-dvh w-full flex flex-col justify-between overflow-x-hidden"
      style={{ backgroundColor: '#060E09', color: '#E8F5ED' }}
    >
      <main className="w-full max-w-5xl mx-auto px-5 sm:px-8 pt-10 sm:pt-16 pb-10 flex flex-col gap-12">
        {/* Hero */}
        <section className="flex flex-col lg:flex-row items-center lg:items-center justify-between gap-10">
          <div className="max-w-xl text-center lg:text-left">
            <div
              className="text-[11px] font-mono font-semibold uppercase tracking-[0.16em]"
              style={{ color: '#8FB09C' }}
            >
              ShadowSpark Labs / Experiment 01
            </div>
            <h1
              className="mt-3 text-4xl sm:text-5xl font-bold tracking-[0.04em] leading-[1.05] uppercase"
              style={{ fontFamily: 'var(--font-display)', color: '#E8F5ED' }}
            >
              Pixel Serpent
            </h1>
            <p
              className="mt-4 text-sm sm:text-base font-mono leading-relaxed"
              style={{ color: '#8FB09C' }}
            >
              Deterministic CRT Snake. Seeded Daily Mazes, input-log replays, 10 unlockable badges, and zero bloat.
            </p>

            <div className="mt-7 flex items-center justify-center lg:justify-start gap-3 flex-wrap">
              <button
                type="button"
                onClick={onPlayNow}
                className="min-h-[48px] px-7 py-3 rounded-[10px] font-mono text-sm font-bold uppercase tracking-[0.04em] inline-flex items-center gap-2 transition-transform active:scale-[0.98] whitespace-nowrap shadow-lg"
                style={{ backgroundColor: '#2EE585', color: '#0B1911' }}
              >
                Play Now
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onPlayDailyMaze}
                className="min-h-[48px] px-5 py-3 rounded-[10px] border font-mono text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-transform active:scale-[0.98] whitespace-nowrap"
                style={{
                  borderColor: '#487E60',
                  backgroundColor: '#13261B',
                  color: '#E8F5ED',
                }}
              >
                <Calendar className="w-4 h-4 shrink-0" style={{ color: '#2EE585' }} />
                Today’s Daily Maze · {todayCode}
              </button>
              {onOpenLabs && (
                <button
                  type="button"
                  onClick={onOpenLabs}
                  className="min-h-[48px] px-4 py-3 rounded-[10px] border font-mono text-xs font-semibold inline-flex items-center gap-2 transition-transform active:scale-[0.98] whitespace-nowrap"
                  style={{
                    borderColor: '#214230',
                    backgroundColor: '#0B1911',
                    color: '#8FB09C',
                  }}
                >
                  <FlaskConical className="w-4 h-4 shrink-0" style={{ color: '#2EE585' }} />
                  ShadowSpark Labs
                </button>
              )}
            </div>
            <p className="mt-3 text-[11px] font-mono" style={{ color: '#769684' }}>
              Press Enter or Space to start · Runs offline in your browser
            </p>
          </div>

          <AttractModeCanvas showScanlines={showScanlines} reducedMotion={reducedMotion} />
        </section>

        {/* Proof Strip (3 Tight Cards, 1px hairline) */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              num: '01 / DETERMINISTIC REPLAYS',
              body: 'Every run serializes its seed and turn log, not a video. Replay any score tick-for-tick from a link.',
            },
            {
              num: '02 / DAILY MAZE & STREAKS',
              body: 'One shared maze layout each day. Climb from Spark 1x to Nova 2x and dress unlocked badges in cosmetic CRT flares.',
            },
            {
              num: '03 / DELIBERATE DEGRADATION',
              body: 'Offline-first local storage, keyboard & one-handed touch parity, reduced-motion fallbacks, and zero accounts.',
            },
          ].map((card) => (
            <div
              key={card.num}
              className="rounded-[12px] border p-4 sm:p-5"
              style={{
                borderColor: '#214230',
                backgroundColor: '#13261B',
              }}
            >
              <div
                className="text-[10px] font-mono font-bold uppercase tracking-[0.1em]"
                style={{ color: '#2EE585' }}
              >
                {card.num}
              </div>
              <p className="mt-2 text-xs font-mono leading-relaxed" style={{ color: '#8FB09C' }}>
                {card.body}
              </p>
            </div>
          ))}
        </section>

        {/* Inline game-specific privacy disclosure */}
        {showPrivacy && (
          <div
            className="rounded-[12px] border p-4 text-xs font-mono leading-relaxed animate-fade-in"
            style={{ borderColor: '#214230', backgroundColor: '#13261B', color: '#8FB09C' }}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <strong style={{ color: '#E8F5ED' }}>Pixel Serpent Game Privacy</strong>
              <button
                type="button"
                onClick={() => setShowPrivacy(false)}
                className="underline underline-offset-4"
                style={{ color: '#769684' }}
              >
                Close
              </button>
            </div>
            <p>
              Core gameplay works locally without accounts or biometrics. Scores, replays, streaks, and settings are stored in your browser. Optional online labs and sharing use their respective online features.
            </p>
            <OpenAIAdsPreference />
          </div>
        )}
      </main>

      {/* Studio Footer */}
      <footer
        className="w-full border-t py-5 px-5 sm:px-8"
        style={{ borderColor: '#214230', backgroundColor: '#0B1911' }}
      >
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-mono">
          <div className="flex items-center gap-2.5 flex-wrap justify-center sm:justify-start">
            <span className="uppercase tracking-[0.1em] font-semibold" style={{ color: '#8FB09C' }}>
              ShadowSpark Technologies
            </span>
            <span style={{ color: '#426150' }}>·</span>
            <span style={{ color: '#769684' }}>Applied-AI & deliberate digital products</span>
          </div>
          <div className="flex items-center gap-4 flex-wrap justify-center" style={{ color: '#769684' }}>
            <a
              href="https://shadowspark-tech.com"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4 whitespace-nowrap"
            >
              shadowspark-tech.com ↗
            </a>
            <a
              href="https://shadowspark-tech.com"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4 whitespace-nowrap"
            >
              Architecture Notes ↗
            </a>
            <button
              type="button"
              onClick={() => setShowPrivacy((v) => !v)}
              className="underline underline-offset-4 whitespace-nowrap"
            >
              Game Privacy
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
        </div>
      </footer>
    </div>
  );
};
