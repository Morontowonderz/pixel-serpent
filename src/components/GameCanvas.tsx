import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { RuleEngine } from '../core/ruleEngine';
import { SkinPalette } from '../core/themes';
import { Cell, Direction } from '../core/types';

export interface GameCanvasHandle {
  spawnBurst: (cell: Cell, color: string, count?: number) => void;
  spawnPortal: (exit: Cell, entry: Cell) => void;
  triggerShake: (magnitudePx?: number, durationMs?: number) => void;
  triggerDeathFlash: () => void;
  clearFx: () => void;
}

interface Particle {
  x: number; // grid coords
  y: number;
  vx: number; // grid cells / sec
  vy: number;
  life: number;
  maxLife: number;
  size: number; // ratio of cell
  color: string;
}

interface PortalFlash {
  exit: Cell;
  entry: Cell;
  life: number;
  maxLife: number;
}

interface GameCanvasProps {
  ref?: React.Ref<GameCanvasHandle>;
  engine: RuleEngine | null;
  renderVersion: number;
  skin: SkinPalette;
  isDead: boolean;
  isDying?: boolean;
  deathWaveIndex?: number;
  swipeDeadZone?: number;
  dimBoard?: boolean;
  showScanlines?: boolean;
  reducedMotion?: boolean;
  onDirection: (dir: Direction) => void;
  onBoardTap?: () => void;
  children?: React.ReactNode;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  ref,
  engine,
  renderVersion,
  skin,
  isDead,
  isDying = false,
  deathWaveIndex = -1,
  swipeDeadZone = 24,
  dimBoard = false,
  showScanlines = true,
  reducedMotion,
  onDirection,
  onBoardTap,
  children,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number; fired: boolean } | null>(null);

  const [boardSize, setBoardSize] = useState<{ w: number; h: number; cell: number }>({
    w: 400,
    h: 300,
    cell: 20,
  });

  const particlesRef = useRef<Particle[]>([]);
  const portalsRef = useRef<PortalFlash[]>([]);
  const shakeRef = useRef<{ mag: number; time: number; dur: number } | null>(null);
  const fxRafRef = useRef<number | null>(null);
  const fxLastRef = useRef<number | null>(null);
  const drawRef = useRef<() => void>(() => {});
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    if (typeof reducedMotion === 'boolean') {
      reducedMotionRef.current = reducedMotion;
      return;
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const listener = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, [reducedMotion]);

  const ensureFxLoop = () => {
    if (fxRafRef.current !== null) return;
    fxLastRef.current = null;
    const step = (now: number) => {
      const dt = fxLastRef.current === null ? 0.016 : Math.min((now - fxLastRef.current) / 1000, 0.05);
      fxLastRef.current = now;

      // Update particles
      const nextParticles: Particle[] = [];
      for (const p of particlesRef.current) {
        const life = p.life + dt;
        if (life < p.maxLife) {
          p.life = life;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= 0.92;
          p.vy *= 0.92;
          nextParticles.push(p);
        }
      }
      particlesRef.current = nextParticles;

      // Update wrap portals
      const nextPortals: PortalFlash[] = [];
      for (const pf of portalsRef.current) {
        const life = pf.life + dt;
        if (life < pf.maxLife) {
          pf.life = life;
          nextPortals.push(pf);
        }
      }
      portalsRef.current = nextPortals;

      // Update shake transform (compositor-only, respects prefers-reduced-motion)
      const frame = frameRef.current;
      if (shakeRef.current && frame) {
        shakeRef.current.time += dt;
        if (shakeRef.current.time >= shakeRef.current.dur || reducedMotionRef.current) {
          shakeRef.current = null;
          frame.style.transform = '';
        } else {
          const progress = shakeRef.current.time / shakeRef.current.dur;
          const damp = 1 - progress;
          const ox = (Math.random() * 2 - 1) * shakeRef.current.mag * damp;
          const oy = (Math.random() * 2 - 1) * shakeRef.current.mag * damp;
          frame.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0)`;
        }
      }

      drawRef.current();

      if (particlesRef.current.length > 0 || portalsRef.current.length > 0 || shakeRef.current !== null) {
        fxRafRef.current = requestAnimationFrame(step);
      } else {
        fxRafRef.current = null;
        if (frame) frame.style.transform = '';
      }
    };
    fxRafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    return () => {
      if (fxRafRef.current !== null) {
        cancelAnimationFrame(fxRafRef.current);
      }
    };
  }, []);

  useImperativeHandle(ref, () => ({
    spawnBurst(cell: Cell, color: string, count = 8) {
      if (reducedMotionRef.current) return;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const speed = 2.6 + Math.random() * 3.8;
        particlesRef.current.push({
          x: cell.x + 0.5,
          y: cell.y + 0.5,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 0.28 + Math.random() * 0.16,
          size: 0.16 + Math.random() * 0.12,
          color,
        });
      }
      ensureFxLoop();
    },
    spawnPortal(exit: Cell, entry: Cell) {
      portalsRef.current.push({
        exit,
        entry,
        life: 0,
        maxLife: reducedMotionRef.current ? 0.18 : 0.34,
      });
      ensureFxLoop();
    },
    triggerShake(magnitudePx = 3, durationMs = 130) {
      if (reducedMotionRef.current) return;
      shakeRef.current = { mag: magnitudePx, time: 0, dur: durationMs / 1000 };
      ensureFxLoop();
    },
    triggerDeathFlash() {
      ensureFxLoop();
    },
    clearFx() {
      particlesRef.current = [];
      portalsRef.current = [];
      shakeRef.current = null;
      if (frameRef.current) frameRef.current.style.transform = '';
      drawRef.current();
    },
  }));

  // Compute exact square board fit strictly from min(availableWidth, availableHeight)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !engine) return;

    const measure = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const { cols, rows } = engine.level;
      const pad = 8; // reserve space for outer 2px border + subtle outline ring
      const availW = Math.max(80, rect.width - pad * 2);
      const availH = Math.max(80, rect.height - pad * 2);
      const cell = Math.max(8, Math.floor(Math.min(availW / cols, availH / rows)));
      setBoardSize({ w: cell * cols, h: cell * rows, cell });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [engine]);

  // Main discrete-step + FX canvas renderer
  useEffect(() => {
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas || !engine) return;
      const { w, h, cell } = boardSize;
      if (w <= 0 || h <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const { cols, rows, walls, wrapEdges } = engine.level;

      // Board background
      ctx.fillStyle = skin.boardBg;
      ctx.fillRect(0, 0, w, h);

      // Subtle inner grid lines
      ctx.strokeStyle = skin.gridLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < cols; x++) {
        const px = x * cell + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, h);
      }
      for (let y = 1; y < rows; y++) {
        const py = y * cell + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(w, py);
      }
      ctx.stroke();

      // Wrap portal ripples at exit/entry cells
      for (const pf of portalsRef.current) {
        const t = pf.life / pf.maxLife;
        const alpha = Math.max(0, 1 - t);
        const radius = cell * (0.35 + t * 0.65);
        ctx.save();
        ctx.strokeStyle = skin.portalGlow;
        ctx.globalAlpha = alpha * 0.9;
        ctx.lineWidth = Math.max(1.5, cell * 0.1 * (1 - t * 0.5));
        for (const c of [pf.exit, pf.entry]) {
          const cx = (c.x + 0.5) * cell;
          const cy = (c.y + 0.5) * cell;
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Subtle inner wrap guide ticks along opposing edges on Classic Wrap
      if (wrapEdges && walls.length === 0) {
        ctx.save();
        ctx.strokeStyle = skin.wrapBorder;
        ctx.globalAlpha = 0.25;
        ctx.setLineDash([Math.max(3, cell * 0.25), Math.max(3, cell * 0.25)]);
        ctx.lineWidth = 1;
        ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
        ctx.restore();
      }

      // Draw maze walls with high-contrast beveled edge
      if (walls.length > 0) {
        for (const wall of walls) {
          const x = wall.x * cell;
          const y = wall.y * cell;
          const pad = Math.max(1, cell * 0.06);
          const s = cell - pad * 2;
          ctx.fillStyle = skin.wallFill;
          ctx.fillRect(x + pad, y + pad, s, s);
          ctx.strokeStyle = skin.wallHighlight;
          ctx.lineWidth = Math.max(1, cell * 0.08);
          ctx.strokeRect(x + pad + s * 0.14, y + pad + s * 0.14, s * 0.72, s * 0.72);
        }
      }

      // Dim board slightly when idle/behind start overlay so overlay stays pristine
      if (dimBoard) {
        ctx.save();
        ctx.globalAlpha = 0.45;
      }

      // Draw normal food with clean luminous glow halo + gentle bob
      const fx = (engine.normalFood.x + 0.5) * cell;
      const fy = (engine.normalFood.y + 0.5) * cell;
      const bob = reducedMotionRef.current ? 1 : 0.94 + 0.06 * Math.sin(engine.tickCount * 0.95);
      const fr = cell * 0.34 * bob;

      // Soft radial glow halo so food never looks dimmed or stray
      ctx.save();
      ctx.fillStyle = skin.foodGlow;
      ctx.beginPath();
      ctx.arc(fx, fy, cell * 0.48 * bob, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = skin.foodNormal;
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.fill();
      // Crisp specular pip
      ctx.fillStyle = skin.isDark ? '#FFFFFF' : skin.boardBg;
      ctx.beginPath();
      ctx.arc(fx - fr * 0.28, fy - fr * 0.28, Math.max(1.2, fr * 0.24), 0, Math.PI * 2);
      ctx.fill();

      // Draw timed bonus diamond + decaying radial ring + mini urgency bar
      if (engine.bonus) {
        const bx = (engine.bonus.cell.x + 0.5) * cell;
        const by = (engine.bonus.cell.y + 0.5) * cell;
        const ratio = Math.max(0, engine.bonus.ticksLeft / engine.bonus.maxTicks);
        const pulse = reducedMotionRef.current ? 1 : 0.92 + 0.08 * Math.sin(engine.tickCount * 0.8);
        const br = cell * 0.41 * pulse;

        // Countdown ring
        ctx.strokeStyle = skin.foodBonusStroke;
        ctx.lineWidth = Math.max(1.8, cell * 0.09);
        ctx.beginPath();
        ctx.arc(bx, by, cell * 0.49, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.stroke();

        // Diamond body
        ctx.fillStyle = skin.foodBonus;
        ctx.beginPath();
        ctx.moveTo(bx, by - br);
        ctx.lineTo(bx + br, by);
        ctx.lineTo(bx, by + br);
        ctx.lineTo(bx - br, by);
        ctx.closePath();
        ctx.fill();

        // Inner pixel core
        ctx.fillStyle = skin.boardBg;
        const ir = br * 0.28;
        ctx.beginPath();
        ctx.moveTo(bx, by - ir);
        ctx.lineTo(bx + ir, by);
        ctx.lineTo(bx, by + ir);
        ctx.lineTo(bx - ir, by);
        ctx.closePath();
        ctx.fill();
      }

      // Draw timed special power-up pellet (rounded square + countdown ring + glyph)
      if (engine.powerUp) {
        const pu = engine.powerUp;
        const px = (pu.cell.x + 0.5) * cell;
        const py = (pu.cell.y + 0.5) * cell;
        const ratio = Math.max(0, pu.ticksLeft / pu.maxTicks);
        const pulse = reducedMotionRef.current ? 1 : 0.94 + 0.06 * Math.sin(engine.tickCount * 0.85);
        const boxSize = cell * 0.72 * pulse;
        const color =
          pu.type === 'SPEED'
            ? skin.powerSpeed
            : pu.type === 'MULTIPLIER'
              ? skin.powerMult
              : skin.powerGhost;

        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1.6, cell * 0.085);
        ctx.beginPath();
        ctx.arc(px, py, cell * 0.49, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.stroke();

        ctx.save();
        ctx.fillStyle = pu.type === 'GHOST' ? skin.boardBg : color;
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1.5, cell * 0.08);
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(px - boxSize / 2, py - boxSize / 2, boxSize, boxSize, Math.max(3, cell * 0.16));
        } else {
          ctx.rect(px - boxSize / 2, py - boxSize / 2, boxSize, boxSize);
        }
        ctx.fill();
        if (pu.type === 'GHOST') ctx.setLineDash([3, 2]);
        ctx.stroke();
        ctx.restore();

        if (pu.type === 'SPEED') {
          ctx.fillStyle = skin.boardBg;
          const s = boxSize * 0.32;
          ctx.beginPath();
          ctx.moveTo(px + s * 0.25, py - s);
          ctx.lineTo(px - s * 0.65, py + s * 0.12);
          ctx.lineTo(px - s * 0.05, py + s * 0.12);
          ctx.lineTo(px - s * 0.25, py + s);
          ctx.lineTo(px + s * 0.65, py - s * 0.12);
          ctx.lineTo(px + s * 0.05, py - s * 0.12);
          ctx.closePath();
          ctx.fill();
        } else if (pu.type === 'MULTIPLIER') {
          ctx.fillStyle = skin.boardBg;
          ctx.font = `700 ${Math.max(8, Math.round(cell * 0.36))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('2x', px, py + 0.5);
        } else {
          ctx.fillStyle = color;
          const eyeR = Math.max(1.2, boxSize * 0.1);
          ctx.beginPath();
          ctx.arc(px - boxSize * 0.14, py - boxSize * 0.04, eyeR, 0, Math.PI * 2);
          ctx.arc(px + boxSize * 0.14, py - boxSize * 0.04, eyeR, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillRect(px - boxSize * 0.18, py + boxSize * 0.16, boxSize * 0.36, Math.max(1.5, boxSize * 0.08));
        }
      }

      const ghostActive = engine.isGhosting();
      const multActive = engine.hasEffect('MULTIPLIER');
      const speedActive = engine.hasEffect('SPEED');

      // Subtle speed wake behind tail tip (only if not wrapping across opposing edge)
      if (speedActive && engine.snake.length > 1 && !isDead && !isDying) {
        const tail = engine.snake[engine.snake.length - 1];
        const prev = engine.snake[engine.snake.length - 2];
        const dx = tail.x - prev.x;
        const dy = tail.y - prev.y;
        if (Math.abs(dx) + Math.abs(dy) === 1) {
          ctx.save();
          ctx.globalAlpha = 0.28;
          ctx.fillStyle = skin.powerSpeed;
          const tx = (tail.x + dx * 0.65) * cell + cell * 0.24;
          const ty = (tail.y + dy * 0.65) * cell + cell * 0.24;
          ctx.fillRect(tx, ty, cell * 0.52, cell * 0.52);
          ctx.restore();
        }
      }

      // Compute snake eye tracking vector toward food (subtle, readable personality)
      const headCell = engine.snake[0];
      const lookDx = engine.normalFood.x - headCell.x;
      const lookDy = engine.normalFood.y - headCell.y;
      const lookLen = Math.hypot(lookDx, lookDy) || 1;
      const pupilShiftX = (lookDx / lookLen) * Math.max(0.6, cell * 0.04);
      const pupilShiftY = (lookDy / lookLen) * Math.max(0.6, cell * 0.04);

      // Draw snake body (back-to-front so head renders cleanly on top)
      const len = engine.snake.length;
      for (let i = len - 1; i >= 0; i--) {
        const seg = engine.snake[i];
        const isHead = i === 0;
        const gap = Math.max(1, cell * (isHead ? 0.05 : 0.09));
        const x = seg.x * cell + gap;
        const y = seg.y * cell + gap;
        const size = cell - gap * 2;
        const radius = isHead ? Math.max(2.5, size * 0.26) : Math.max(1.5, size * 0.16);

        // Segment-by-segment death flash/crumble during DYING phase
        const segFlashed = isDying && i <= deathWaveIndex;
        const segCrumbled = isDying && i < deathWaveIndex - 1;

        ctx.save();
        if (ghostActive && !segFlashed) {
          ctx.globalAlpha = isHead ? 0.8 : 0.56;
        } else if (segCrumbled) {
          ctx.globalAlpha = reducedMotionRef.current ? 0.5 : 0.3;
        }

        const fill =
          segFlashed || (isDead && isHead)
            ? skin.danger
            : isHead
              ? skin.snakeHead
              : skin.snakeBody;

        ctx.fillStyle = fill;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, size, size, radius);
        } else {
          ctx.rect(x, y, size, size);
        }
        ctx.fill();

        // Crisp head outline / active effect borders
        if (ghostActive) {
          ctx.strokeStyle = skin.powerGhost;
          ctx.lineWidth = Math.max(1.2, cell * 0.075);
          ctx.setLineDash([3, 2]);
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (multActive && isHead && !isDead && !isDying) {
          ctx.strokeStyle = skin.powerMult;
          ctx.lineWidth = Math.max(1.8, cell * 0.095);
          ctx.stroke();
        } else if (isHead && !isDead && !isDying) {
          ctx.strokeStyle = skin.snakeHeadOutline;
          ctx.lineWidth = Math.max(1, cell * 0.065);
          ctx.stroke();
        }
        ctx.restore();

        // Connect adjacent segments softly (NEVER across wrap edges to avoid streak artifacts!)
        if (i > 0 && !segCrumbled) {
          const prev = engine.snake[i - 1];
          const dx = prev.x - seg.x;
          const dy = prev.y - seg.y;
          if (Math.abs(dx) + Math.abs(dy) === 1) {
            ctx.save();
            if (ghostActive && !segFlashed) ctx.globalAlpha = 0.56;
            ctx.fillStyle = segFlashed ? skin.danger : skin.snakeBody;
            if (dx === 1) {
              ctx.fillRect(x + size - 1, y + size * 0.14, gap * 2 + 2, size * 0.72);
            } else if (dx === -1) {
              ctx.fillRect(x - gap * 2 - 1, y + size * 0.14, gap * 2 + 2, size * 0.72);
            } else if (dy === 1) {
              ctx.fillRect(x + size * 0.14, y + size - 1, size * 0.72, gap * 2 + 2);
            } else if (dy === -1) {
              ctx.fillRect(x + size * 0.14, y - gap * 2 - 1, size * 0.72, gap * 2 + 2);
            }
            ctx.restore();
          }
        }

        // High-contrast directional eyes that track toward next food
        if (isHead) {
          const eyeSize = Math.max(2.2, size * 0.22);
          let e1x = 0, e1y = 0, e2x = 0, e2y = 0;
          switch (engine.direction) {
            case 'RIGHT':
              e1x = x + size * 0.62;
              e1y = y + size * 0.18;
              e2x = x + size * 0.62;
              e2y = y + size * 0.6;
              break;
            case 'LEFT':
              e1x = x + size * 0.16;
              e1y = y + size * 0.18;
              e2x = x + size * 0.16;
              e2y = y + size * 0.6;
              break;
            case 'UP':
              e1x = x + size * 0.18;
              e1y = y + size * 0.16;
              e2x = x + size * 0.6;
              e2y = y + size * 0.16;
              break;
            case 'DOWN':
              e1x = x + size * 0.18;
              e1y = y + size * 0.62;
              e2x = x + size * 0.6;
              e2y = y + size * 0.62;
              break;
          }
          // Bright eye socket + dark tracking pupil
          ctx.fillStyle = skin.isDark ? '#FFFFFF' : skin.snakeEye;
          ctx.fillRect(e1x, e1y, eyeSize, eyeSize);
          ctx.fillRect(e2x, e2y, eyeSize, eyeSize);
          const pSize = Math.max(1.2, eyeSize * 0.56);
          const pOff = (eyeSize - pSize) / 2;
          ctx.fillStyle = skin.isDark ? skin.snakeEye : '#051505';
          ctx.fillRect(e1x + pOff + pupilShiftX, e1y + pOff + pupilShiftY, pSize, pSize);
          ctx.fillRect(e2x + pOff + pupilShiftX, e2y + pOff + pupilShiftY, pSize, pSize);
        }
      }

      if (dimBoard) {
        ctx.restore();
      }

      // Draw pixel burst particles on top
      for (const p of particlesRef.current) {
        const t = p.life / p.maxLife;
        const alpha = Math.max(0, 1 - t);
        const s = Math.max(2, cell * p.size * (1 - t * 0.35));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x * cell - s / 2, p.y * cell - s / 2, s, s);
        ctx.restore();
      }
    };

    drawRef.current = draw;
    draw();
  }, [engine, renderVersion, boardSize, skin, isDead, isDying, deathWaveIndex, dimBoard]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    pointerStartRef.current = { x: e.clientX, y: e.clientY, fired: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if capture unsupported
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start) return;
    e.stopPropagation();
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (Math.max(absX, absY) >= swipeDeadZone) {
      const dir: Direction =
        absX > absY ? (dx > 0 ? 'RIGHT' : 'LEFT') : dy > 0 ? 'DOWN' : 'UP';
      onDirection(dir);
      pointerStartRef.current = { x: e.clientX, y: e.clientY, fired: true };
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const start = pointerStartRef.current;
    if (start && !start.fired && onBoardTap) {
      onBoardTap();
    }
    pointerStartRef.current = null;
  };

  const isWrapBorder = engine?.level.wrapEdges ?? true;

  return (
    <div
      ref={stageRef}
      className="flex-1 min-h-0 w-full flex items-center justify-center relative touch-none select-none overflow-hidden"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        pointerStartRef.current = null;
      }}
      role="application"
      aria-label="Pixel Serpent game board"
    >
      <div
        ref={frameRef}
        className="relative rounded-xl overflow-hidden shadow-lg shrink-0"
        style={{
          boxSizing: 'content-box',
          width: boardSize.w,
          height: boardSize.h,
          backgroundColor: skin.boardBg,
          borderWidth: '2px',
          borderStyle: isWrapBorder ? 'dashed' : 'solid',
          borderColor: isWrapBorder ? skin.wrapBorder : skin.boardFrame,
          boxShadow: isWrapBorder
            ? `0 0 0 1px ${skin.border}, 0 8px 28px rgba(0, 0, 0, 0.35)`
            : '0 8px 28px rgba(0, 0, 0, 0.42)',
        }}
      >
        <canvas ref={canvasRef} className="block w-full h-full touch-none" />
        {showScanlines && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${skin.overlayClass}`}
          />
        )}
        {children}
      </div>
    </div>
  );
};
