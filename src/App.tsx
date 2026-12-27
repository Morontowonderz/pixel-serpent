import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Calendar,
  ChevronDown,
  Flame,
  FlaskConical,
  Ghost,
  Pause,
  Play,
  RotateCcw,
  Settings as SettingsIcon,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { AchievementToast } from './components/AchievementToast';
import { BoardAndSettingsModal, ModalTab } from './components/BoardAndSettingsModal';
import { DailyDatePickerModal } from './components/DailyDatePickerModal';
import { DailyStreakModal } from './components/DailyStreakModal';
import { DPadControls } from './components/DPadControls';
import { GameCanvas, GameCanvasHandle } from './components/GameCanvas';
import { GameOverSheet } from './components/GameOverSheet';
import { LandingView } from './components/LandingView';
import { Arcade3DCabinetModal } from './components/labs/Arcade3DCabinetModal';
import { ShadowSparkLabsModal } from './components/labs/ShadowSparkLabsModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReplayViewerModal } from './components/ReplayViewerModal';
import { ShareCardModal } from './components/ShareCardModal';
import { ACHIEVEMENTS, AchievementDef } from './core/achievements';
import { DailySeed, SeededRng } from './core/dailySeed';
import { DIFFICULTY_CURVE, getLevelDef, MAX_LEVEL } from './core/levels';
import { buildRunReplay } from './core/replay';
import { decodeReplayLinkPayload, REPLAY_RULESET_VERSION } from './core/replayLink';
import { RuleEngine } from './core/ruleEngine';
import {
  badgeFlareClass,
  evaluateEffectiveStreak,
  formatMultiplier,
  getStreakReward,
  isCheckedInToday,
} from './core/streak';
import { SKIN_LIST, SKINS } from './core/themes';
import {
  Direction,
  GameMode,
  GamePhase,
  RunReplay,
  SaveFile,
  Settings,
} from './core/types';
import { haptics } from './platform/haptics';
import {
  applyProgressAndBadges,
  checkInDaily,
  clearBadges,
  clearScores,
  createDefaultSave,
  getBestScore,
  getBoard,
  isStorageAvailable,
  loadSave,
  persistSave,
  submitScore,
  updateSettings,
} from './platform/scoreStore';
import { ShareCardData } from './platform/shareCardRenderer';
import { soundPlayer } from './platform/soundPlayer';
import { useOnlineStatus } from './platform/usePWAInstall';

interface ScorePopup {
  id: number;
  text: string;
}

const GAME_OVER_LOCKOUT_MS = 500;
const BONUS_HITSTOP_MS = 40;
const COMBO_WINDOW_MS = 4500;
const RESUME_BEAT_MS = 600;

function createSeedForMode(mode: GameMode): number {
  if (mode === 'MAZE') {
    return DailySeed.todaySeed();
  }
  return Math.floor(Math.random() * 0x7ffffff0) + 1;
}

function buildEngine(
  mode: GameMode,
  level: number,
  seed: number,
  streakBonusMultiplier = 1,
): RuleEngine {
  const levelDef = getLevelDef(mode, level, seed);
  return new RuleEngine(levelDef, new SeededRng(seed), undefined, streakBonusMultiplier);
}

export default function App() {
  const [save, setSave] = useState<SaveFile>(() => loadSave());
  const [mode, setMode] = useState<GameMode>('WRAP');
  const [level, setLevel] = useState<number>(1);
  const [mazeSeed, setMazeSeed] = useState<number>(() => DailySeed.todaySeed());
  const [seed, setSeed] = useState<number>(() => createSeedForMode('WRAP'));
  const [phase, setPhase] = useState<GamePhase>('START');
  const [deathReason, setDeathReason] = useState<'WALL' | 'SELF' | null>(null);
  const [deathWaveIndex, setDeathWaveIndex] = useState(-1);
  const [resumeCount, setResumeCount] = useState(3);
  const [isNewBest, setIsNewBest] = useState(false);
  const [renderVersion, setRenderVersion] = useState(0);
  const [modalTab, setModalTab] = useState<ModalTab | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showStreakModal, setShowStreakModal] = useState(false);
  const [showShareCard, setShowShareCard] = useState(false);
  const [showLabsModal, setShowLabsModal] = useState(false);
  const [show3DCabinet, setShow3DCabinet] = useState(false);
  const [showLanding, setShowLanding] = useState<boolean>(() =>
    typeof window === 'undefined' ? false : !window.location.hash.startsWith('#replay='),
  );
  const [replayNotice, setReplayNotice] = useState<{
    reason: string;
    fallbackMode?: GameMode;
    fallbackLevel?: number;
    fallbackSeed?: number;
  } | null>(null);
  const [lastReplay, setLastReplay] = useState<RunReplay | null>(null);
  const [activeReplay, setActiveReplay] = useState<RunReplay | null>(null);
  const [popup, setPopup] = useState<ScorePopup | null>(null);
  const [unlockedThisRun, setUnlockedThisRun] = useState<AchievementDef[]>([]);
  const [activeToast, setActiveToast] = useState<AchievementDef | null>(null);
  const [restartArmed, setRestartArmed] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [osReducedMotion, setOsReducedMotion] = useState(false);
  const [storageAvailable] = useState<boolean>(() => isStorageAvailable());
  const [streakResetDismissed, setStreakResetDismissed] = useState(false);

  const canvasHandleRef = useRef<GameCanvasHandle | null>(null);
  const engineRef = useRef<RuleEngine | null>(null);
  if (!engineRef.current) {
    const initialStreakMult = getStreakReward(evaluateEffectiveStreak(save.streak)).startingMultiplier;
    engineRef.current = buildEngine(mode, level, seed, initialStreakMult);
  }

  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;
  const saveRef = useRef<SaveFile>(save);
  saveRef.current = save;
  const modeRef = useRef<GameMode>(mode);
  modeRef.current = mode;
  const levelRef = useRef<number>(level);
  levelRef.current = level;
  const seedRef = useRef<number>(seed);
  seedRef.current = seed;
  const mazeSeedRef = useRef<number>(mazeSeed);
  mazeSeedRef.current = mazeSeed;

  const accumRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const hitStopUntilRef = useRef(0);
  const gameOverAtRef = useRef(0);
  const comboRef = useRef<{ count: number; lastTime: number }>({ count: 0, lastTime: 0 });
  const popupTimerRef = useRef<number | null>(null);
  const toastQueueRef = useRef<AchievementDef[]>([]);
  const toastTimerRef = useRef<number | null>(null);
  const restartArmTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const deathTimerRef = useRef<number | null>(null);
  const playfieldSwipeRef = useRef<{ x: number; y: number } | null>(null);

  const isOnline = useOnlineStatus();
  const skin = SKINS[save.settings.skin] ?? SKINS.classic;
  const engine = engineRef.current;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsTouchDevice(
      window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window,
    );
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setOsReducedMotion(mq.matches);
    const onMqChange = (e: MediaQueryListEvent) => setOsReducedMotion(e.matches);
    mq.addEventListener('change', onMqChange);

    // Check URL hash for shared deterministic replay link (#replay=...)
    const hash = window.location.hash;
    if (hash.startsWith('#replay=')) {
      const token = hash.slice('#replay='.length);
      const decoded = decodeReplayLinkPayload(token);
      if (decoded.ok) {
        setActiveReplay(decoded.replay);
      } else {
        setReplayNotice({
          reason: decoded.reason,
          fallbackMode: decoded.fallbackMode,
          fallbackLevel: decoded.fallbackLevel,
          fallbackSeed: decoded.fallbackSeed,
        });
      }
      // Clear hash cleanly so reloads don't keep popping modal
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }

    return () => mq.removeEventListener('change', onMqChange);
  }, []);

  const effectiveReducedMotion =
    save.settings.reducedMotion === 'on'
      ? true
      : save.settings.reducedMotion === 'off'
        ? false
        : osReducedMotion;

  // Sync audio, SFX volume, chiptune pulse, haptics, and Android theme-color bar
  useEffect(() => {
    soundPlayer.setEnabled(save.settings.sound);
    soundPlayer.setSfxVolume(save.settings.sfxVolume);
    soundPlayer.setMusicEnabled(save.settings.music);
    haptics.setEnabled(save.settings.vibration);
    haptics.setIntensity(save.settings.hapticIntensity);
  }, [
    save.settings.sound,
    save.settings.sfxVolume,
    save.settings.music,
    save.settings.vibration,
    save.settings.hapticIntensity,
  ]);

  useEffect(() => {
    soundPlayer.setMusicActive(
      !showLanding &&
        !showShareCard &&
        !showLabsModal &&
        !show3DCabinet &&
        phase === 'PLAYING' &&
        modalTab === null &&
        !showDatePicker &&
        !showStreakModal &&
        !activeReplay,
    );
  }, [showLanding, showShareCard, showLabsModal, show3DCabinet, phase, modalTab, showDatePicker, showStreakModal, activeReplay]);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = effectiveReducedMotion ? 'true' : 'false';
  }, [effectiveReducedMotion]);

  useEffect(() => {
    document.body.style.backgroundColor = skin.shellBg;
    document.body.style.color = skin.ink;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', skin.shellBg);
    }
  }, [skin]);

  const clearScheduledTimers = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearTimeout(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (deathTimerRef.current !== null) {
      window.clearTimeout(deathTimerRef.current);
      deathTimerRef.current = null;
    }
    if (restartArmTimerRef.current !== null) {
      window.clearTimeout(restartArmTimerRef.current);
      restartArmTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearScheduledTimers();
      soundPlayer.stopPulseLoop();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (popupTimerRef.current !== null) window.clearTimeout(popupTimerRef.current);
    };
  }, [clearScheduledTimers]);

  const showPopup = useCallback((text: string) => {
    if (popupTimerRef.current !== null) {
      window.clearTimeout(popupTimerRef.current);
    }
    setPopup({ id: Date.now(), text });
    popupTimerRef.current = window.setTimeout(() => {
      setPopup(null);
    }, 820);
  }, []);

  const pumpToastQueue = useCallback(() => {
    if (toastTimerRef.current !== null || toastQueueRef.current.length === 0) return;
    const next = toastQueueRef.current.shift()!;
    setActiveToast(next);
    soundPlayer.achievement();
    haptics.achievement();
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setActiveToast(null);
      pumpToastQueue();
    }, 2800);
  }, []);

  const enqueueBadgeUnlocks = useCallback(
    (badges: AchievementDef[]) => {
      if (badges.length === 0) return;
      setUnlockedThisRun((prev) => {
        const seen = new Set(prev.map((b) => b.id));
        const fresh = badges.filter((b) => !seen.has(b.id));
        return fresh.length > 0 ? [...prev, ...fresh] : prev;
      });
      toastQueueRef.current.push(...badges);
      pumpToastQueue();
    },
    [pumpToastQueue],
  );

  const resetRun = useCallback(
    (
      nextMode: GameMode,
      nextLevel: number,
      nextPhase: GamePhase,
      explicitMazeSeed?: number,
    ) => {
      clearScheduledTimers();
      soundPlayer.stopPulseLoop();
      canvasHandleRef.current?.clearFx();

      const resolvedMazeSeed = explicitMazeSeed ?? mazeSeedRef.current;
      const nextSeed = nextMode === 'MAZE' ? resolvedMazeSeed : createSeedForMode('WRAP');
      if (explicitMazeSeed !== undefined) {
        mazeSeedRef.current = explicitMazeSeed;
        setMazeSeed(explicitMazeSeed);
      }

      const streakMult = getStreakReward(
        evaluateEffectiveStreak(saveRef.current.streak),
      ).startingMultiplier;
      engineRef.current = buildEngine(nextMode, nextLevel, nextSeed, streakMult);
      accumRef.current = 0;
      lastFrameRef.current = null;
      hitStopUntilRef.current = 0;
      comboRef.current = { count: 0, lastTime: 0 };
      setMode(nextMode);
      setLevel(nextLevel);
      setSeed(nextSeed);
      setDeathReason(null);
      setDeathWaveIndex(-1);
      setIsNewBest(false);
      setUnlockedThisRun([]);
      setLastReplay(null);
      setRestartArmed(false);
      setPopup(null);
      setPhase(nextPhase);
      setRenderVersion((v) => v + 1);
    },
    [clearScheduledTimers],
  );

  const handleDailyCheckIn = useCallback(() => {
    const res = checkInDaily(saveRef.current);
    if (!res.checkedInNow) return;
    saveRef.current = res.nextSave;
    setSave(res.nextSave);
    soundPlayer.unlock();
    soundPlayer.achievement();
    haptics.achievement();
    showPopup(
      res.reward.startingMultiplier > 1
        ? `Day ${res.nextSave.streak.currentStreak} · ${formatMultiplier(res.reward.startingMultiplier)} Start`
        : `Day ${res.nextSave.streak.currentStreak} · ${res.reward.name} Flare`,
    );
    // Apply newly unlocked multiplier immediately if player hasn't started moving yet
    if (phaseRef.current === 'START' && engineRef.current) {
      engineRef.current = buildEngine(
        modeRef.current,
        levelRef.current,
        seedRef.current,
        res.reward.startingMultiplier,
      );
      setRenderVersion((v) => v + 1);
    }
  }, [showPopup]);

  const handleSelectDailySeed = useCallback(
    (nextMazeSeed: number) => {
      resetRun('MAZE', levelRef.current, 'START', nextMazeSeed);
    },
    [resetRun],
  );

  const presentOutcome = useCallback(
    (outcome: 'GAME_OVER' | 'LEVEL_CLEARED', reason: 'WALL' | 'SELF' | null, playEndCue: boolean) => {
      const eng = engineRef.current;
      if (!eng) return;

      const mazeLevelCleared =
        outcome === 'LEVEL_CLEARED' && modeRef.current === 'MAZE'
          ? levelRef.current
          : undefined;

      const replay = buildRunReplay(eng, seedRef.current, outcome);
      setLastReplay(replay);
      gameOverAtRef.current = performance.now();

      const { nextSave, isNewBest: achieved, newlyUnlocked } = submitScore(
        saveRef.current,
        {
          mode: modeRef.current,
          level: levelRef.current,
          score: eng.score,
          baseScore: eng.baseScore,
          streakMultiplier: eng.streakBonusMultiplier,
          diamonds: eng.diamondsEaten,
          length: eng.snake.length,
          seed: seedRef.current,
        },
        {
          mazeLevelCleared,
          replay,
          wraps: eng.wrapsThisRun,
          dailyMazeDaySeed: DailySeed.todaySeed(),
          boardFilled: eng.boardFilled,
        },
      );

      const streakCheck = checkInDaily(nextSave);
      saveRef.current = streakCheck.nextSave;
      setSave(streakCheck.nextSave);
      setDeathReason(reason);
      setIsNewBest(achieved);
      setPhase(outcome);

      if (newlyUnlocked.length > 0) {
        enqueueBadgeUnlocks(newlyUnlocked);
      }

      if (outcome === 'LEVEL_CLEARED') {
        soundPlayer.levelClear();
        haptics.levelClear();
        if (achieved) {
          window.setTimeout(() => {
            soundPlayer.newBest();
            haptics.newBest(eng.score);
          }, 220);
        }
      } else {
        if (playEndCue) {
          soundPlayer.death();
          haptics.death();
        }
        if (achieved) {
          window.setTimeout(() => {
            soundPlayer.newBest();
            haptics.newBest(eng.score);
          }, 240);
        }
      }
      setRenderVersion((v) => v + 1);
    },
    [enqueueBadgeUnlocks],
  );

  const triggerDeathSequence = useCallback(
    (reason: 'WALL' | 'SELF') => {
      const eng = engineRef.current;
      if (!eng) return;

      soundPlayer.death();
      haptics.death();
      canvasHandleRef.current?.spawnBurst(eng.snake[0], skin.danger, 14);
      canvasHandleRef.current?.triggerShake(5, 220);
      canvasHandleRef.current?.triggerDeathFlash();

      setDeathReason(reason);
      setDeathWaveIndex(0);
      setPhase('DYING');

      const totalSegs = Math.min(eng.snake.length, 16);
      const stepMs = Math.max(26, Math.min(48, Math.round(440 / Math.max(1, totalSegs))));
      let idx = 0;

      const advance = () => {
        idx += 1;
        setDeathWaveIndex(idx);
        if (idx < eng.snake.length && idx < 16) {
          deathTimerRef.current = window.setTimeout(advance, stepMs);
        } else {
          deathTimerRef.current = window.setTimeout(() => {
            deathTimerRef.current = null;
            presentOutcome('GAME_OVER', reason, false);
          }, 120);
        }
      };

      deathTimerRef.current = window.setTimeout(advance, stepMs);
    },
    [presentOutcome, skin.danger],
  );

  const startResumeCountdown = useCallback(() => {
    clearScheduledTimers();
    soundPlayer.unlock();
    setPhase('RESUMING');
    setResumeCount(3);
    soundPlayer.countdownBeat(false);

    let step = 3;
    const tickBeat = () => {
      step -= 1;
      if (step > 0) {
        setResumeCount(step);
        soundPlayer.countdownBeat(false);
        countdownTimerRef.current = window.setTimeout(tickBeat, RESUME_BEAT_MS);
      } else {
        countdownTimerRef.current = null;
        soundPlayer.countdownBeat(true);
        accumRef.current = 0;
        lastFrameRef.current = null;
        setPhase('PLAYING');
      }
    };
    countdownTimerRef.current = window.setTimeout(tickBeat, RESUME_BEAT_MS);
  }, [clearScheduledTimers]);

  const startGame = useCallback(() => {
    soundPlayer.unlock();
    accumRef.current = 0;
    lastFrameRef.current = null;
    if (phaseRef.current === 'PAUSED') {
      startResumeCountdown();
      return;
    }
    if (phaseRef.current === 'GAME_OVER' || phaseRef.current === 'LEVEL_CLEARED') {
      if (performance.now() - gameOverAtRef.current < GAME_OVER_LOCKOUT_MS) return;
      resetRun(modeRef.current, levelRef.current, 'PLAYING');
      return;
    }
    setPhase('PLAYING');
  }, [resetRun, startResumeCountdown]);

  const togglePause = useCallback(() => {
    const p = phaseRef.current;
    if (p === 'PLAYING') {
      soundPlayer.pause();
      accumRef.current = 0;
      lastFrameRef.current = null;
      setPhase('PAUSED');
    } else if (p === 'PAUSED') {
      startResumeCountdown();
    } else if (p === 'RESUMING') {
      clearScheduledTimers();
      setPhase('PAUSED');
    }
  }, [startResumeCountdown, clearScheduledTimers]);

  const handleRestartClick = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    if (phaseRef.current === 'START' && eng.score === 0) return;

    // Require quick confirmation if Score > 0 during an active/paused run
    if ((phaseRef.current === 'PLAYING' || phaseRef.current === 'PAUSED' || phaseRef.current === 'RESUMING') && eng.score > 0 && !restartArmed) {
      if (phaseRef.current === 'PLAYING') {
        soundPlayer.pause();
        setPhase('PAUSED');
      } else if (phaseRef.current === 'RESUMING') {
        clearScheduledTimers();
        setPhase('PAUSED');
      }
      setRestartArmed(true);
      restartArmTimerRef.current = window.setTimeout(() => {
        setRestartArmed(false);
      }, 3000);
      return;
    }

    resetRun(modeRef.current, levelRef.current, 'START');
  }, [restartArmed, resetRun, clearScheduledTimers]);

  const handleDirection = useCallback((dir: Direction) => {
    soundPlayer.unlock();
    if (phaseRef.current === 'START') {
      engineRef.current?.queueDirection(dir);
      setPhase('PLAYING');
      return;
    }
    if (phaseRef.current === 'PLAYING') {
      engineRef.current?.queueDirection(dir);
      setRenderVersion((v) => v + 1);
    }
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<Settings>) => {
    setSave((prev) => updateSettings(prev, patch));
  }, []);

  const handleClearScores = useCallback(() => {
    setSave((prev) => {
      const next = clearScores(prev);
      saveRef.current = next;
      return next;
    });
  }, []);

  const handleClearBadges = useCallback(() => {
    setSave((prev) => {
      const next = clearBadges(prev);
      saveRef.current = next;
      return next;
    });
    setUnlockedThisRun([]);
  }, []);

  const handleResetAllData = useCallback(() => {
    const fresh = createDefaultSave();
    persistSave(fresh);
    saveRef.current = fresh;
    setSave(fresh);
    setUnlockedThisRun([]);
    setLastReplay(null);
    resetRun(modeRef.current, levelRef.current, 'START');
  }, [resetRun]);

  const handleModeChange = useCallback(
    (nextMode: GameMode) => {
      resetRun(nextMode, levelRef.current, 'START');
    },
    [resetRun],
  );

  const handleToggleMode = useCallback(() => {
    const nextMode: GameMode = modeRef.current === 'WRAP' ? 'MAZE' : 'WRAP';
    handleModeChange(nextMode);
  }, [handleModeChange]);

  const handleLevelChange = useCallback(
    (nextLevel: number) => {
      const clamped = Math.max(1, Math.min(MAX_LEVEL, nextLevel));
      resetRun(modeRef.current, clamped, 'START');
    },
    [resetRun],
  );

  // Auto-pause on visibilitychange / window blur
  useEffect(() => {
    const autoPause = () => {
      if (phaseRef.current === 'PLAYING' || phaseRef.current === 'RESUMING') {
        clearScheduledTimers();
        soundPlayer.stopPulseLoop();
        accumRef.current = 0;
        lastFrameRef.current = null;
        setPhase('PAUSED');
      }
    };
    const onVisibility = () => {
      if (document.hidden) autoPause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', autoPause);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', autoPause);
    };
  }, [clearScheduledTimers]);

  // Fixed-timestep discrete loop with hit-stop, combo pitch, particles, and wrap portals
  useEffect(() => {
    if (phase !== 'PLAYING') {
      lastFrameRef.current = null;
      accumRef.current = 0;
      return;
    }

    let rafId = 0;
    const stepFrame = (now: number) => {
      if (phaseRef.current !== 'PLAYING') return;

      if (now < hitStopUntilRef.current) {
        lastFrameRef.current = now;
        rafId = requestAnimationFrame(stepFrame);
        return;
      }

      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
        rafId = requestAnimationFrame(stepFrame);
        return;
      }

      const rawDelta = now - lastFrameRef.current;
      lastFrameRef.current = now;
      const clampedDelta = Math.min(Math.max(rawDelta, 0), 100);
      accumRef.current += clampedDelta;

      const eng = engineRef.current;
      if (!eng) return;

      let changed = false;

      while (eng.alive && !eng.cleared) {
        const tickMs = eng.effectiveTickMs();
        if (accumRef.current < tickMs) break;
        accumRef.current -= tickMs;

        const prevHead = eng.snake[0];
        const prevFood = eng.normalFood;
        const prevBonus = eng.bonus;
        const prevPowerUp = eng.powerUp;

        const events = eng.tick();
        changed = true;

        const newHead = eng.snake[0];
        if (
          eng.alive &&
          (Math.abs(newHead.x - prevHead.x) > 1 || Math.abs(newHead.y - prevHead.y) > 1)
        ) {
          canvasHandleRef.current?.spawnPortal(prevHead, newHead);
        }

        for (const ev of events) {
          switch (ev.type) {
            case 'AteFood': {
              const t = performance.now();
              if (t - comboRef.current.lastTime <= COMBO_WINDOW_MS) {
                comboRef.current.count = Math.min(comboRef.current.count + 1, 5);
              } else {
                comboRef.current.count = 0;
              }
              comboRef.current.lastTime = t;

              soundPlayer.eat(comboRef.current.count);
              haptics.eat(eng.scoreMultiplier());
              canvasHandleRef.current?.spawnBurst(prevFood, skin.foodNormal, 8);
              showPopup(
                comboRef.current.count >= 2
                  ? `+${ev.points} · x${comboRef.current.count + 1}`
                  : `+${ev.points}`,
              );

              const res = applyProgressAndBadges(saveRef.current, {
                foods: 1,
                score: ev.score,
                baseScore: eng.baseScore,
                mazeBaseScore: modeRef.current === 'MAZE' ? eng.baseScore : 0,
                wraps: eng.wrapsThisRun,
                length: ev.length,
              });
              saveRef.current = res.nextSave;
              setSave(res.nextSave);
              if (res.newlyUnlocked.length > 0) {
                enqueueBadgeUnlocks(res.newlyUnlocked);
              }
              break;
            }
            case 'AteBonus': {
              soundPlayer.bonus();
              haptics.bonus(ev.points);
              if (prevBonus) {
                canvasHandleRef.current?.spawnBurst(prevBonus.cell, skin.foodBonus, 14);
              }
              canvasHandleRef.current?.triggerShake(3, 140);
              hitStopUntilRef.current = now + BONUS_HITSTOP_MS;
              showPopup(`+${ev.points} Bonus`);

              const res = applyProgressAndBadges(saveRef.current, {
                bonuses: 1,
                score: ev.score,
                baseScore: eng.baseScore,
                mazeBaseScore: modeRef.current === 'MAZE' ? eng.baseScore : 0,
                runDiamonds: eng.diamondsEaten,
                wraps: eng.wrapsThisRun,
              });
              saveRef.current = res.nextSave;
              setSave(res.nextSave);
              if (res.newlyUnlocked.length > 0) {
                enqueueBadgeUnlocks(res.newlyUnlocked);
              }
              break;
            }
            case 'AtePowerUp': {
              soundPlayer.powerUp(ev.powerUp);
              haptics.powerUp(ev.powerUp);
              const color =
                ev.powerUp === 'SPEED'
                  ? skin.powerSpeed
                  : ev.powerUp === 'MULTIPLIER'
                    ? skin.powerMult
                    : skin.powerGhost;
              if (prevPowerUp) {
                canvasHandleRef.current?.spawnBurst(prevPowerUp.cell, color, 12);
              }
              canvasHandleRef.current?.triggerShake(2.2, 110);
              const label =
                ev.powerUp === 'SPEED'
                  ? 'Speed Boost'
                  : ev.powerUp === 'MULTIPLIER'
                    ? '2x Score'
                    : 'Wall Ghost';
              showPopup(`+${ev.points} ${label}`);

              const res = applyProgressAndBadges(saveRef.current, {
                score: ev.score,
                baseScore: eng.baseScore,
                mazeBaseScore: modeRef.current === 'MAZE' ? eng.baseScore : 0,
                wraps: eng.wrapsThisRun,
              });
              saveRef.current = res.nextSave;
              setSave(res.nextSave);
              if (res.newlyUnlocked.length > 0) {
                enqueueBadgeUnlocks(res.newlyUnlocked);
              }
              break;
            }
            case 'DiedWall':
              triggerDeathSequence('WALL');
              return;
            case 'DiedSelf':
              triggerDeathSequence('SELF');
              return;
            case 'LevelCleared':
              presentOutcome('LEVEL_CLEARED', null, true);
              return;
            default:
              break;
          }
        }
      }

      if (changed) {
        setRenderVersion((v) => v + 1);
      }
      rafId = requestAnimationFrame(stepFrame);
    };

    rafId = requestAnimationFrame(stepFrame);
    return () => cancelAnimationFrame(rafId);
  }, [phase, presentOutcome, triggerDeathSequence, showPopup, enqueueBadgeUnlocks, skin]);

  // Keyboard controls with ~500ms Game Over input lockout
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (show3DCabinet) {
        if (e.key === 'Escape') setShow3DCabinet(false);
        return;
      }
      if (showLabsModal) {
        if (e.key === 'Escape') setShowLabsModal(false);
        return;
      }
      if (showLanding) return;
      if (showShareCard) {
        if (e.key === 'Escape') setShowShareCard(false);
        return;
      }
      if (activeReplay) {
        if (e.key === 'Escape') setActiveReplay(null);
        return;
      }
      if (showStreakModal) {
        if (e.key === 'Escape') setShowStreakModal(false);
        return;
      }
      if (showDatePicker) {
        if (e.key === 'Escape') setShowDatePicker(false);
        return;
      }
      if (modalTab !== null) {
        if (e.key === 'Escape') setModalTab(null);
        return;
      }

      const inLockout =
        (phaseRef.current === 'GAME_OVER' || phaseRef.current === 'LEVEL_CLEARED') &&
        performance.now() - gameOverAtRef.current < GAME_OVER_LOCKOUT_MS;

      switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          e.preventDefault();
          if (phaseRef.current === 'START' || phaseRef.current === 'PLAYING') {
            handleDirection('UP');
          }
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          e.preventDefault();
          if (phaseRef.current === 'START' || phaseRef.current === 'PLAYING') {
            handleDirection('DOWN');
          }
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          e.preventDefault();
          if (phaseRef.current === 'START' || phaseRef.current === 'PLAYING') {
            handleDirection('LEFT');
          }
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          e.preventDefault();
          if (phaseRef.current === 'START' || phaseRef.current === 'PLAYING') {
            handleDirection('RIGHT');
          }
          break;
        case ' ':
        case 'p':
        case 'P':
          e.preventDefault();
          if (phaseRef.current === 'START') startGame();
          else if (
            phaseRef.current === 'PLAYING' ||
            phaseRef.current === 'PAUSED' ||
            phaseRef.current === 'RESUMING'
          ) {
            togglePause();
          }
          break;
        case 'Escape':
          if (phaseRef.current === 'PLAYING' || phaseRef.current === 'RESUMING') {
            e.preventDefault();
            togglePause();
          }
          break;
        case 'Enter':
          if (inLockout) return;
          if (phaseRef.current === 'START' || phaseRef.current === 'PAUSED') {
            e.preventDefault();
            startGame();
          } else if (phaseRef.current === 'GAME_OVER') {
            e.preventDefault();
            resetRun(modeRef.current, levelRef.current, 'PLAYING');
          } else if (phaseRef.current === 'LEVEL_CLEARED') {
            e.preventDefault();
            const nextLvl = levelRef.current < MAX_LEVEL ? levelRef.current + 1 : 1;
            resetRun(modeRef.current, nextLvl, 'PLAYING');
          }
          break;
        case 'r':
        case 'R':
          if (inLockout) return;
          if (phaseRef.current === 'GAME_OVER') {
            e.preventDefault();
            resetRun(modeRef.current, levelRef.current, 'PLAYING');
          } else if (phaseRef.current === 'PLAYING' || phaseRef.current === 'PAUSED') {
            e.preventDefault();
            handleRestartClick();
          }
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showLanding, showLabsModal, show3DCabinet, showShareCard, modalTab, showDatePicker, showStreakModal, activeReplay, handleDirection, startGame, togglePause, resetRun, handleRestartClick]);

  // Floating invisible swipe handlers scoped strictly to the playfield BELOW the HUD
  const onPlayfieldPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, select, input, a')) return;
    playfieldSwipeRef.current = { x: e.clientX, y: e.clientY };
  };

  const onPlayfieldPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = playfieldSwipeRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const threshold = save.settings.swipeDeadZone;
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= threshold) {
      const dir: Direction =
        Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'RIGHT' : 'LEFT') : dy > 0 ? 'DOWN' : 'UP';
      handleDirection(dir);
      playfieldSwipeRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const activeBoard = useMemo(() => getBoard(save, mode, level), [save, mode, level]);
  const currentBest = getBestScore(save, mode, level);
  const levelRow = DIFFICULTY_CURVE[level - 1];
  const tickMs = mode === 'MAZE' ? levelRow.mazeMs : levelRow.wrapMs;
  const queued = engine.queuedDirections();
  const restartDisabled = phase === 'START' && engine.score === 0;
  const unlockedBadgeCount = Object.keys(save.unlockedBadges).length;
  const effectiveStreak = evaluateEffectiveStreak(save.streak);
  const streakMissed = save.streak.currentStreak > 0 && effectiveStreak === 0 && !streakResetDismissed;
  const streakCheckedToday = isCheckedInToday(save.streak);
  const streakReward = getStreakReward(effectiveStreak);
  const activeFlareClass = badgeFlareClass(streakReward.flare);
  const activePillFlare = streakCheckedToday ? streakReward.flare : 'ready';
  const pillHoverVars = {
    '--pill-edge':
      activePillFlare === 'ready'
        ? '#FFD07A'
        : activePillFlare === 'nova'
          ? '#FFF1B8'
          : activePillFlare === 'prism'
            ? '#6DA8FF'
            : activePillFlare === 'phosphor'
              ? '#49F2D0'
              : '#2EE585',
    '--pill-glow':
      activePillFlare === 'ready'
        ? 'rgba(255, 181, 71, 0.58)'
        : activePillFlare === 'nova'
          ? 'rgba(255, 181, 71, 0.62)'
          : activePillFlare === 'prism'
            ? 'rgba(109, 168, 255, 0.58)'
            : activePillFlare === 'phosphor'
              ? 'rgba(73, 242, 208, 0.56)'
              : 'rgba(46, 229, 133, 0.52)',
    '--pill-glow-outer':
      activePillFlare === 'ready'
        ? 'rgba(255, 140, 48, 0.34)'
        : activePillFlare === 'nova'
          ? 'rgba(255, 107, 138, 0.55)'
          : activePillFlare === 'prism'
            ? 'rgba(194, 140, 255, 0.48)'
            : activePillFlare === 'phosphor'
              ? 'rgba(25, 194, 168, 0.36)'
              : 'rgba(46, 229, 133, 0.28)',
    '--pill-inset':
      activePillFlare === 'ready'
        ? 'rgba(255, 181, 71, 0.24)'
        : activePillFlare === 'nova'
          ? 'rgba(255, 107, 138, 0.28)'
          : activePillFlare === 'prism'
            ? 'rgba(77, 232, 184, 0.24)'
            : activePillFlare === 'phosphor'
              ? 'rgba(73, 242, 208, 0.24)'
              : 'rgba(46, 229, 133, 0.22)',
  } as React.CSSProperties;

  const seedParts = DailySeed.parseParts(seed);
  const mazeTag = `#${String(seedParts.month).padStart(2, '0')}-${String(seedParts.day).padStart(2, '0')}`;
  const startHeadline = mode === 'MAZE' ? `DAILY MAZE ${mazeTag}` : 'CLASSIC WRAP';
  const startSubtitle =
    mode === 'MAZE'
      ? `Solid walls · Shared daily seed${
          streakReward.startingMultiplier > 1 ? ` · ${formatMultiplier(streakReward.startingMultiplier)} Streak` : ''
        }`
      : `Wrap edges · L${level} · Bonus every 5${
          streakReward.startingMultiplier > 1 ? ` · ${formatMultiplier(streakReward.startingMultiplier)} Streak` : ''
        }`;

  const controlHint = isTouchDevice
    ? save.settings.showDpad
      ? 'Swipe on playfield · D-pad below'
      : 'Swipe anywhere below HUD'
    : 'Arrows / WASD · Space to start · P to pause';

  const shareCardData: ShareCardData = {
    mode,
    level,
    seed,
    score: engine.score,
    baseScore: engine.baseScore,
    streakDays: effectiveStreak,
    streakTierName: streakReward.name,
    streakMultiplier: engine.streakBonusMultiplier,
    streakFlare: streakReward.flare,
    length: engine.snake.length,
    diamondsEaten: engine.diamondsEaten,
    unlockedBadgeIds: Object.keys(save.unlockedBadges),
    cols: engine.level.cols,
    rows: engine.level.rows,
    snake: engine.snake,
    walls: engine.level.walls,
    food: engine.normalFood,
  };

  const lastRunContext: Record<string, unknown> | null =
    engine.score > 0 || lastReplay
      ? {
          mode,
          level,
          seed,
          score: engine.score,
          baseScore: engine.baseScore,
          streakMultiplier: engine.streakBonusMultiplier,
          length: engine.snake.length,
          diamondsEaten: engine.diamondsEaten,
          wrapsThisRun: engine.wrapsThisRun,
        }
      : null;

  const labsModals = (
    <>
      {showLabsModal && (
        <ShadowSparkLabsModal
          skin={skin}
          lastRunContext={lastRunContext}
          onOpen3D={() => {
            setShowLabsModal(false);
            setShow3DCabinet(true);
          }}
          onClose={() => setShowLabsModal(false)}
        />
      )}
      {show3DCabinet && (
        <Arcade3DCabinetModal onClose={() => setShow3DCabinet(false)} />
      )}
    </>
  );

  if (showLanding) {
    return (
      <>
        <LandingView
          onPlayNow={() => setShowLanding(false)}
          onPlayDailyMaze={() => {
            setShowLanding(false);
            resetRun('MAZE', 1, 'START', DailySeed.todaySeed());
          }}
          onOpenLabs={() => setShowLabsModal(true)}
          showScanlines={save.settings.crtScanlines}
          reducedMotion={effectiveReducedMotion}
        />
        {labsModals}
      </>
    );
  }

  return (
    <div
      data-reduced-motion={effectiveReducedMotion ? 'true' : 'false'}
      className="h-dvh flex flex-col overflow-hidden transition-colors duration-200"
      style={{ backgroundColor: skin.shellBg, color: skin.ink }}
    >
      {/* Compact single-row header (<480px collapses Scores text to icon-only) */}
      <header
        className="w-full border-b pt-safe shrink-0 z-20"
        style={{
          backgroundColor: skin.surface,
          borderColor: skin.border,
        }}
      >
        <div className="max-w-5xl mx-auto px-3 sm:px-4 h-13 sm:h-14 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex flex-col items-start shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (phase === 'PLAYING') togglePause();
              }}
              className="text-sm sm:text-lg font-bold tracking-tight whitespace-nowrap leading-none"
              style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
            >
              Pixel Serpent
            </button>
            <span
              className="hidden min-[380px]:block mt-1 text-[10px] font-mono uppercase tracking-[0.14em] leading-none pointer-events-none select-none whitespace-nowrap"
              style={{ color: skin.isDark ? '#769684' : skin.inkMuted }}
            >
              <span className="hidden sm:inline">BY </span>SHADOWSPARK
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden md:block">
              <PWAInstallButton skin={skin} variant="compact" />
            </div>
            <button
              type="button"
              onClick={() => handleUpdateSettings({ sound: !save.settings.sound })}
              aria-label={save.settings.sound ? 'Mute master audio' : 'Enable master audio'}
              title={save.settings.sound ? 'Mute audio' : 'Unmute audio'}
              className="min-h-[40px] min-w-[40px] sm:min-h-[42px] sm:min-w-[42px] flex items-center justify-center rounded-xl border transition-colors"
              style={{
                borderColor: skin.border,
                backgroundColor: skin.surfaceElevated,
                color: save.settings.sound ? skin.ink : skin.inkMuted,
              }}
            >
              {save.settings.sound ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                if (phase === 'PLAYING' || phase === 'RESUMING') {
                  clearScheduledTimers();
                  setPhase('PAUSED');
                }
                setShowStreakModal(true);
              }}
              aria-label={`Daily streak ${effectiveStreak} days`}
              title={
                streakCheckedToday
                  ? `Daily Streak: ${effectiveStreak}d (${streakReward.name} Flare)`
                  : 'Check in for Daily Streak bonus'
              }
              data-pill-flare={activePillFlare}
              className="streak-pill-hover relative min-h-[40px] sm:min-h-[42px] px-2 sm:px-2.5 flex items-center gap-1 rounded-xl border text-xs font-semibold font-mono tabular-nums whitespace-nowrap"
              style={{
                borderColor: skin.border,
                backgroundColor: skin.surfaceElevated,
                color: streakCheckedToday
                  ? skin.isDark
                    ? streakReward.flare === 'nova'
                      ? '#FFB547'
                      : streakReward.flare === 'prism'
                        ? '#6DA8FF'
                        : streakReward.flare === 'phosphor'
                          ? '#49F2D0'
                          : '#7BE6AE'
                    : skin.ink
                  : skin.inkMuted,
                ...pillHoverVars,
              }}
            >
              <Flame className="w-4 h-4 shrink-0" />
              <span>{effectiveStreak}d</span>
              {!streakCheckedToday && (
                <span
                  aria-hidden="true"
                  className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full ${
                    phase === 'PLAYING' ? '' : 'animate-ready-dot'
                  }`}
                  style={{ backgroundColor: '#FFB547' }}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                if (phase === 'PLAYING' || phase === 'RESUMING') {
                  clearScheduledTimers();
                  setPhase('PAUSED');
                }
                setModalTab('badges');
              }}
              aria-label="Open badges"
              title="Badges"
              data-pill-flare={streakReward.flare === 'none' ? 'spark' : streakReward.flare}
              className="streak-pill-hover min-h-[40px] min-w-[40px] sm:min-h-[42px] sm:px-3 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold font-mono tabular-nums whitespace-nowrap"
              style={{
                borderColor: skin.border,
                backgroundColor: skin.surfaceElevated,
                color: skin.ink,
                ...pillHoverVars,
              }}
            >
              <Award className="w-4 h-4 shrink-0" />
              <span className="hidden min-[480px]:inline">
                {unlockedBadgeCount}/{ACHIEVEMENTS.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (phase === 'PLAYING' || phase === 'RESUMING') {
                  clearScheduledTimers();
                  setPhase('PAUSED');
                }
                setModalTab('scores');
              }}
              aria-label="Open top scores"
              title="Top Scores"
              className="min-h-[40px] min-w-[40px] sm:min-h-[42px] sm:px-3 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors"
              style={{
                borderColor: skin.border,
                backgroundColor: skin.surfaceElevated,
                color: skin.ink,
              }}
            >
              <Trophy className="w-4 h-4 shrink-0" />
              <span className="hidden min-[480px]:inline">Scores</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (phase === 'PLAYING' || phase === 'RESUMING') {
                  clearScheduledTimers();
                  setPhase('PAUSED');
                }
                setShowLabsModal(true);
              }}
              aria-label="Open ShadowSpark Labs"
              title="ShadowSpark Labs (Chat, Decide, SVG Layers, Translate, 3D View)"
              className="min-h-[40px] min-w-[40px] sm:min-h-[42px] sm:px-3 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors"
              style={{
                borderColor: skin.border,
                backgroundColor: skin.surfaceElevated,
                color: skin.accent,
              }}
            >
              <FlaskConical className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline" style={{ color: skin.ink }}>Labs</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (phase === 'PLAYING' || phase === 'RESUMING') {
                  clearScheduledTimers();
                  setPhase('PAUSED');
                }
                setModalTab('settings');
              }}
              aria-label="Open settings"
              title="Settings"
              className="min-h-[40px] min-w-[40px] sm:min-h-[42px] sm:min-w-[42px] flex items-center justify-center rounded-xl border transition-colors"
              style={{
                borderColor: skin.border,
                backgroundColor: skin.surfaceElevated,
                color: skin.ink,
              }}
            >
              <SettingsIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Workspace (locked to 100dvh, zero overflow) */}
      <main className="flex-1 min-h-0 w-full max-w-5xl mx-auto px-3 sm:px-4 py-2 sm:py-3 flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6 overflow-hidden">
        {/* Dominant Focal Column: HUD + Full-Fit Board Stage + Optional D-pad */}
        <section className="flex-1 min-h-0 flex flex-col gap-2 min-w-0 overflow-hidden">
          {/* HUD Strip */}
          <div
            className="rounded-xl border px-3 sm:px-4 py-2 flex items-center justify-between gap-2 shrink-0"
            style={{
              backgroundColor: skin.surface,
              borderColor: skin.border,
            }}
          >
            <div className="flex items-center gap-4 sm:gap-6 min-w-0">
              <div>
                <div className="text-[11px] font-medium leading-none" style={{ color: skin.inkMuted }}>
                  Score
                </div>
                <div className="mt-1 text-lg sm:text-2xl font-bold leading-none font-mono tabular-nums">
                  {engine.score}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium leading-none" style={{ color: skin.inkMuted }}>
                  Best
                </div>
                <div className="mt-1 text-lg sm:text-2xl font-bold leading-none font-mono tabular-nums">
                  {Math.max(currentBest, engine.score)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium leading-none" style={{ color: skin.inkMuted }}>
                  {mode === 'MAZE' ? 'Quota' : 'Length'}
                </div>
                <div className="mt-1 text-lg sm:text-2xl font-bold leading-none font-mono tabular-nums">
                  {mode === 'MAZE' ? `${engine.foodsEaten}/${engine.level.quota}` : engine.snake.length}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Clearly clickable Mode toggle chip (distinct from Restart) */}
              <button
                type="button"
                onClick={handleToggleMode}
                title="Switch between Classic Wrap and Daily Maze"
                className="hidden sm:flex min-h-[40px] px-3 items-center gap-1.5 rounded-xl border text-left transition-colors whitespace-nowrap"
                style={{
                  borderColor: skin.border,
                  backgroundColor: skin.surfaceElevated,
                  color: skin.ink,
                }}
              >
                <div>
                  <div className="text-[11px] font-semibold leading-tight flex items-center gap-1">
                    {mode === 'MAZE' ? 'Daily Maze' : 'Classic Wrap'}
                    <ChevronDown className="w-3 h-3" style={{ color: skin.inkMuted }} />
                  </div>
                  <div
                    className="text-[10px] font-mono tabular-nums leading-tight"
                    style={{ color: streakReward.startingMultiplier > 1 ? skin.accent : skin.inkMuted }}
                  >
                    L{level} · {levelRow.multiplier}x
                    {streakReward.startingMultiplier > 1
                      ? ` · ${formatMultiplier(streakReward.startingMultiplier)}`
                      : ''}
                  </div>
                </div>
              </button>

              {(phase === 'PLAYING' || phase === 'PAUSED' || phase === 'RESUMING') && (
                <button
                  type="button"
                  onClick={togglePause}
                  aria-label={phase === 'PAUSED' ? 'Resume game' : 'Pause game'}
                  title={phase === 'PAUSED' ? 'Resume (P / Space)' : 'Pause (P / Space)'}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-transform active:scale-95"
                  style={{
                    borderColor: skin.border,
                    backgroundColor: skin.surfaceElevated,
                    color: skin.ink,
                  }}
                >
                  {phase === 'PAUSED' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
              )}

              <button
                type="button"
                onClick={handleRestartClick}
                disabled={restartDisabled}
                aria-label={restartArmed ? 'Confirm restart round' : 'Restart round'}
                title={
                  restartDisabled
                    ? 'Start a run first to restart'
                    : restartArmed
                      ? 'Tap again to confirm restart'
                      : 'Restart round (R)'
                }
                className="min-h-[40px] px-2.5 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-all active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap"
                style={{
                  borderColor: restartArmed ? skin.danger : skin.border,
                  backgroundColor: restartArmed ? skin.danger : skin.surfaceElevated,
                  color: restartArmed ? (skin.isDark ? '#0B0F14' : '#9BBC0F') : skin.ink,
                }}
              >
                <RotateCcw className="w-4 h-4" />
                {restartArmed && <span>Reset?</span>}
              </button>
            </div>
          </div>

          {/* Active bonus/power-up timers OR optional debug strip (compact, shrinks gracefully) */}
          {(engine.bonus || engine.powerUp || engine.activeEffects.length > 0 || save.settings.debugHud) && (
            <div className="flex flex-col gap-1 px-1 shrink-0">
              {(engine.bonus || engine.powerUp || save.settings.debugHud) && (
                <div
                  className="flex items-center justify-between flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono tabular-nums"
                  style={{ color: skin.inkMuted }}
                >
                  <div className="flex items-center gap-3 flex-wrap">
                    {engine.bonus && (
                      <span style={{ color: skin.foodBonus }}>
                        Bonus · {engine.bonus.ticksLeft}t · +{(50 + 2 * engine.bonus.ticksLeft) * engine.scoreMultiplier()}
                      </span>
                    )}
                    {engine.powerUp && (
                      <span
                        style={{
                          color:
                            engine.powerUp.type === 'SPEED'
                              ? skin.powerSpeed
                              : engine.powerUp.type === 'MULTIPLIER'
                                ? skin.powerMult
                                : skin.powerGhost,
                        }}
                      >
                        {engine.powerUp.type === 'SPEED'
                          ? 'Speed'
                          : engine.powerUp.type === 'MULTIPLIER'
                            ? '2x'
                            : 'Ghost'}{' '}
                        · {engine.powerUp.ticksLeft}t
                      </span>
                    )}
                  </div>
                  {save.settings.debugHud && (
                    <span>
                      {engine.effectiveTickMs()}ms · {DailySeed.formatCode(seed)} · Q:[{queued.join('→') || '-'}]
                    </span>
                  )}
                </div>
              )}

              {engine.activeEffects.length > 0 && (
                <div className="grid grid-cols-3 gap-1.5">
                  {engine.activeEffects.map((effect) => {
                    const color =
                      effect.type === 'SPEED'
                        ? skin.powerSpeed
                        : effect.type === 'MULTIPLIER'
                          ? skin.powerMult
                          : skin.powerGhost;
                    const label =
                      effect.type === 'SPEED'
                        ? 'Speed'
                        : effect.type === 'MULTIPLIER'
                          ? '2x Score'
                          : 'Ghost';
                    const pct = Math.max(0, Math.min(100, Math.round((effect.ticksLeft / effect.maxTicks) * 100)));
                    return (
                      <div
                        key={effect.type}
                        className="rounded-lg border px-2 py-1"
                        style={{ borderColor: color, backgroundColor: skin.surface }}
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px] font-mono font-semibold tabular-nums">
                          <span className="inline-flex items-center gap-1 truncate" style={{ color }}>
                            {effect.type === 'SPEED' ? (
                              <Zap className="w-3 h-3 shrink-0" />
                            ) : effect.type === 'GHOST' ? (
                              <Ghost className="w-3 h-3 shrink-0" />
                            ) : (
                              <span className="font-bold">2x</span>
                            )}
                            {label}
                          </span>
                          <span style={{ color: skin.inkMuted }}>{effect.ticksLeft}t</span>
                        </div>
                        <div
                          className="mt-0.5 h-1 w-full rounded-full overflow-hidden"
                          style={{ backgroundColor: skin.surfaceElevated }}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-100"
                            style={{ width: `${pct}%`, backgroundColor: color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Floating invisible swipe playfield strictly BELOW HUD */}
          <div
            className="flex-1 min-h-0 flex flex-col gap-2 touch-none overflow-hidden"
            onPointerDown={onPlayfieldPointerDown}
            onPointerMove={onPlayfieldPointerMove}
            onPointerUp={() => {
              playfieldSwipeRef.current = null;
            }}
            onPointerCancel={() => {
              playfieldSwipeRef.current = null;
            }}
          >
            <GameCanvas
              ref={canvasHandleRef}
              engine={engine}
              renderVersion={renderVersion}
              skin={skin}
              isDead={phase === 'GAME_OVER'}
              isDying={phase === 'DYING'}
              deathWaveIndex={deathWaveIndex}
              swipeDeadZone={save.settings.swipeDeadZone}
              dimBoard={phase === 'START'}
              showScanlines={save.settings.crtScanlines}
              reducedMotion={effectiveReducedMotion}
              onDirection={handleDirection}
              onBoardTap={() => {
                if (phase === 'START') startGame();
                else if (phase === 'PAUSED') togglePause();
              }}
            >
              {/* Floating Score Popup */}
              {popup && (
                <div
                  key={popup.id}
                  className="pointer-events-none absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg font-mono text-xs font-bold tabular-nums animate-fade-in"
                  style={{ backgroundColor: skin.accent, color: skin.accentInk }}
                >
                  {popup.text}
                </div>
              )}

              {/* Vertically centered Start Overlay with dark translucent scrim + blur */}
              {phase === 'START' && (
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center backdrop-blur-[2px] animate-fade-in"
                  style={{ backgroundColor: skin.scrimBg }}
                >
                  <div
                    className="text-xl sm:text-3xl font-bold tracking-tight"
                    style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
                  >
                    {startHeadline}
                  </div>
                  <p
                    className="mt-1.5 text-xs sm:text-sm font-medium whitespace-nowrap"
                    style={{ color: skin.inkMuted }}
                  >
                    {startSubtitle}
                  </p>

                  <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={startGame}
                      className="min-h-[46px] px-7 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 transition-transform active:scale-95 whitespace-nowrap shadow-lg"
                      style={{ backgroundColor: skin.accent, color: skin.accentInk }}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      Tap to Start
                    </button>
                    {mode === 'MAZE' && (
                      <button
                        type="button"
                        onClick={() => setShowDatePicker(true)}
                        className="min-h-[46px] px-4 py-2.5 rounded-xl border text-sm font-semibold flex items-center gap-2 transition-transform active:scale-95 whitespace-nowrap"
                        style={{
                          borderColor: skin.border,
                          backgroundColor: skin.surface,
                          color: skin.ink,
                        }}
                      >
                        <Calendar className="w-4 h-4" />
                        Pick Date
                      </button>
                    )}
                  </div>

                  <p className="mt-3 text-[11px] font-medium" style={{ color: skin.inkMuted }}>
                    {controlHint}
                  </p>
                </div>
              )}

              {/* Paused Overlay */}
              {phase === 'PAUSED' && (
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center backdrop-blur-[2px] animate-fade-in"
                  style={{ backgroundColor: skin.scrimBg }}
                >
                  <h2
                    className="text-2xl font-bold tracking-tight"
                    style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
                  >
                    Paused
                  </h2>
                  <div className="mt-4 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={startResumeCountdown}
                      className="min-h-[46px] px-6 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap active:scale-95 transition-transform"
                      style={{ backgroundColor: skin.accent, color: skin.accentInk }}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      Resume
                    </button>
                    <button
                      type="button"
                      onClick={() => resetRun(mode, level, 'PLAYING')}
                      className="min-h-[46px] px-4 py-2.5 rounded-xl border text-sm font-semibold flex items-center gap-2 whitespace-nowrap active:scale-95 transition-transform"
                      style={{
                        borderColor: skin.border,
                        backgroundColor: skin.surface,
                        color: skin.ink,
                      }}
                    >
                      <RotateCcw className="w-4 h-4" />
                      Restart
                    </button>
                  </div>
                </div>
              )}

              {/* Snappy 3-2-1 Resume Countdown */}
              {phase === 'RESUMING' && (
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center backdrop-blur-[1px] animate-fade-in"
                  style={{ backgroundColor: skin.scrimBg }}
                >
                  <div
                    key={resumeCount}
                    className="text-5xl sm:text-6xl font-bold font-mono tabular-nums animate-fade-in"
                    style={{ fontFamily: 'var(--font-display)', color: skin.accent }}
                  >
                    {resumeCount}
                  </div>
                  <p className="mt-1 text-xs font-medium" style={{ color: skin.inkMuted }}>
                    Resuming…
                  </p>
                </div>
              )}
            </GameCanvas>

            {/* Compact mobile controls below board */}
            <div className="flex flex-col gap-2 lg:hidden shrink-0 pb-safe">
              <div className="flex items-center justify-between gap-2">
                <div
                  className="flex items-center gap-1 p-1 rounded-xl flex-1"
                  style={{ backgroundColor: skin.surface }}
                >
                  {(['WRAP', 'MAZE'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleModeChange(m)}
                      className="flex-1 min-h-[38px] px-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors"
                      style={{
                        backgroundColor: mode === m ? skin.accent : 'transparent',
                        color: mode === m ? skin.accentInk : skin.inkMuted,
                      }}
                    >
                      {m === 'WRAP' ? 'Classic Wrap' : 'Daily Maze'}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Select level"
                  value={level}
                  onChange={(e) => handleLevelChange(Number(e.target.value))}
                  className="min-h-[40px] px-2.5 rounded-xl border text-xs font-mono font-semibold tabular-nums"
                  style={{
                    borderColor: skin.border,
                    backgroundColor: skin.surface,
                    color: skin.ink,
                  }}
                >
                  {DIFFICULTY_CURVE.map((row) => (
                    <option key={row.level} value={row.level}>
                      L{row.level}
                    </option>
                  ))}
                </select>
                {mode === 'MAZE' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (phase === 'PLAYING' || phase === 'RESUMING') {
                        clearScheduledTimers();
                        setPhase('PAUSED');
                      }
                      setShowDatePicker(true);
                    }}
                    aria-label="Pick Daily Maze date"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border shrink-0"
                    style={{
                      borderColor: skin.border,
                      backgroundColor: skin.surface,
                      color: skin.ink,
                    }}
                  >
                    <Calendar className="w-4 h-4" />
                  </button>
                )}
              </div>

              {save.settings.showDpad && (
                <DPadControls
                  skin={skin}
                  position={save.settings.dpadPosition}
                  onDirection={handleDirection}
                  disabled={phase === 'GAME_OVER' || phase === 'LEVEL_CLEARED' || phase === 'DYING'}
                />
              )}
            </div>
          </div>
        </section>

        {/* Desktop Right Control Panel */}
        <aside className="hidden lg:flex flex-col gap-3 overflow-y-auto min-h-0">
          <div
            className="rounded-2xl border p-4"
            style={{ backgroundColor: skin.surface, borderColor: skin.border }}
          >
            <div className="text-xs font-medium mb-2" style={{ color: skin.inkMuted }}>
              Game Mode
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl" style={{ backgroundColor: skin.surfaceElevated }}>
              {(['WRAP', 'MAZE'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleModeChange(m)}
                  className="min-h-[38px] rounded-lg text-xs font-semibold whitespace-nowrap transition-colors"
                  style={{
                    backgroundColor: mode === m ? skin.accent : 'transparent',
                    color: mode === m ? skin.accentInk : skin.inkMuted,
                  }}
                >
                  {m === 'WRAP' ? 'Classic Wrap' : 'Daily Maze'}
                </button>
              ))}
            </div>

            {mode === 'MAZE' && (
              <div
                className="mt-2.5 rounded-xl border px-3 py-2 flex items-center justify-between gap-2"
                style={{ borderColor: skin.border, backgroundColor: skin.surfaceElevated }}
              >
                <div className="min-w-0">
                  <div className="text-[10px]" style={{ color: skin.inkMuted }}>
                    Maze Date Seed
                  </div>
                  <div className="text-xs font-mono font-semibold tabular-nums truncate">
                    {DailySeed.formatCode(mazeSeed)}
                    {mazeSeed === DailySeed.todaySeed() ? ' · Today' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (phase === 'PLAYING' || phase === 'RESUMING') {
                      clearScheduledTimers();
                      setPhase('PAUSED');
                    }
                    setShowDatePicker(true);
                  }}
                  className="min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
                  style={{
                    borderColor: skin.border,
                    backgroundColor: skin.surface,
                    color: skin.ink,
                  }}
                >
                  <Calendar className="w-3.5 h-3.5" />
                  Date
                </button>
              </div>
            )}

            <div className="mt-3 flex items-center justify-between text-xs mb-1.5" style={{ color: skin.inkMuted }}>
              <span>Speed Level</span>
              <span className="font-mono tabular-nums">{tickMs} ms · {levelRow.multiplier}x</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {DIFFICULTY_CURVE.map((row) => {
                const active = level === row.level;
                return (
                  <button
                    key={row.level}
                    type="button"
                    onClick={() => handleLevelChange(row.level)}
                    className="min-h-[36px] rounded-lg border text-xs font-mono font-semibold tabular-nums transition-colors"
                    style={{
                      borderColor: active ? skin.accent : skin.border,
                      backgroundColor: active ? skin.accent : skin.surfaceElevated,
                      color: active ? skin.accentInk : skin.ink,
                    }}
                  >
                    L{row.level}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 pt-3 border-t" style={{ borderColor: skin.border }}>
              <div className="text-xs font-medium mb-2" style={{ color: skin.inkMuted }}>
                Display Skin
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {SKIN_LIST.map((palette) => {
                  const active = save.settings.skin === palette.id;
                  return (
                    <button
                      key={palette.id}
                      type="button"
                      onClick={() => handleUpdateSettings({ skin: palette.id })}
                      className="min-h-[36px] px-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap"
                      style={{
                        borderColor: active ? skin.accent : skin.border,
                        backgroundColor: active ? skin.accent : skin.surfaceElevated,
                        color: active ? skin.accentInk : skin.ink,
                      }}
                    >
                      {palette.shortName}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            className="rounded-2xl border p-4 flex-1 flex flex-col justify-between min-h-0"
            style={{ backgroundColor: skin.surface, borderColor: skin.border }}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium" style={{ color: skin.inkMuted }}>
                  Local Best ({mode === 'MAZE' ? 'Maze' : 'Wrap'} L{level})
                </span>
                <button
                  type="button"
                  onClick={() => setModalTab('scores')}
                  className="text-xs font-medium underline underline-offset-4 whitespace-nowrap"
                >
                  All 10
                </button>
              </div>
              {activeBoard.length === 0 ? (
                <p className="mt-2.5 text-xs" style={{ color: skin.inkMuted }}>
                  Complete a run to record your first score here.
                </p>
              ) : (
                <ol className="mt-2.5 space-y-1.5">
                  {activeBoard.slice(0, 3).map((entry, idx) => (
                    <li key={entry.id} className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className={idx === 0 ? 'font-bold' : ''} style={{ color: idx === 0 ? skin.ink : skin.inkMuted }}>
                        #{idx + 1} · {entry.score}
                      </span>
                      <span style={{ color: skin.inkMuted }}>Len {entry.length}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="mt-3 pt-3 border-t text-xs space-y-1.5" style={{ borderColor: skin.border, color: skin.inkMuted }}>
              <div className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 shrink-0" style={{ color: skin.powerSpeed }} />
                <span>Speed · 30% faster</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-[11px] w-3.5 text-center shrink-0" style={{ color: skin.powerMult }}>2x</span>
                <span>Multiplier · Double points</span>
              </div>
              <div className="flex items-center gap-2">
                <Ghost className="w-3.5 h-3.5 shrink-0" style={{ color: skin.powerGhost }} />
                <span>Ghost · Phase walls (Maze)</span>
              </div>
            </div>

            <div className="mt-3 pt-3 border-t text-[11px] space-y-0.5" style={{ borderColor: skin.border, color: skin.inkMuted }}>
              <div>Arrows / WASD · 2-slot turn buffer</div>
              <div>Space / Enter · Start · P / Esc · Pause</div>
            </div>
          </div>
        </aside>
      </main>

      {!storageAvailable && (
        <div
          className="fixed bottom-3 left-3 z-30 rounded-[10px] border px-3 py-2 text-xs font-mono shadow-lg max-w-[min(92vw,340px)]"
          style={{
            backgroundColor: skin.surfaceElevated,
            borderColor: skin.border,
            color: skin.ink,
          }}
        >
          <strong className="block">Local save paused</strong>
          <span className="text-[11px]" style={{ color: skin.inkMuted }}>
            Browser blocked storage. You can play normally; scores won’t persist after close.
          </span>
        </div>
      )}

      {storageAvailable && !isOnline && (
        <div
          className="fixed bottom-3 left-3 z-30 rounded-xl border px-3 py-1.5 text-xs font-medium shadow-lg"
          style={{
            backgroundColor: skin.surfaceElevated,
            borderColor: skin.border,
            color: skin.ink,
          }}
        >
          Offline mode · Saved locally
        </div>
      )}

      {streakMissed && (
        <div
          className="fixed top-16 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,420px)] rounded-[12px] border px-3.5 py-2.5 shadow-xl flex items-start justify-between gap-3 animate-fade-in"
          style={{
            backgroundColor: skin.surface,
            borderColor: skin.border,
            color: skin.ink,
          }}
        >
          <div className="text-xs font-mono leading-relaxed">
            <strong className="block">Streak reset to Day 1</strong>
            <span className="text-[11px]" style={{ color: skin.inkMuted }}>
              Missed a day—multiplier returned to Spark 1x. All {unlockedBadgeCount}/{ACHIEVEMENTS.length} badges stayed unlocked.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStreakResetDismissed(true)}
            className="text-[11px] font-mono underline underline-offset-4 shrink-0"
            style={{ color: skin.inkMuted }}
          >
            OK
          </button>
        </div>
      )}

      <AchievementToast badge={activeToast} skin={skin} />

      {replayNotice && (
        <div
          className="fixed bottom-3 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,440px)] rounded-[12px] border p-3.5 shadow-2xl flex flex-col gap-2 animate-fade-in"
          style={{
            backgroundColor: skin.surface,
            borderColor: skin.border,
            color: skin.ink,
          }}
        >
          <div className="text-xs font-mono font-bold uppercase tracking-[0.06em]" style={{ color: skin.ink }}>
            Replay incompatible
          </div>
          <p className="text-xs font-mono leading-relaxed" style={{ color: skin.inkMuted }}>
            {replayNotice.reason || `Saved under an older ruleset; current engine is ${REPLAY_RULESET_VERSION}`}
            {replayNotice.fallbackSeed ? ' — launch the same Maze Seed instead?' : '.'}
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setReplayNotice(null)}
              className="min-h-[34px] px-3 rounded-[8px] border text-xs font-mono"
              style={{ borderColor: skin.hairline, color: skin.inkMuted }}
            >
              Dismiss
            </button>
            {replayNotice.fallbackSeed && (
              <button
                type="button"
                onClick={() => {
                  const m = replayNotice.fallbackMode ?? 'MAZE';
                  const l = replayNotice.fallbackLevel ?? 1;
                  const s = replayNotice.fallbackSeed!;
                  setReplayNotice(null);
                  resetRun(m, l, 'START', m === 'MAZE' ? s : undefined);
                }}
                className="min-h-[34px] px-3 rounded-[8px] text-xs font-mono font-bold"
                style={{ backgroundColor: skin.accent, color: skin.accentInk }}
              >
                Launch Seed
              </button>
            )}
          </div>
        </div>
      )}

      {(phase === 'GAME_OVER' || phase === 'LEVEL_CLEARED') && (
        <GameOverSheet
          kind={phase}
          deathReason={deathReason}
          boardFilled={engine.boardFilled}
          mode={mode}
          level={level}
          score={engine.score}
          baseScore={engine.baseScore}
          streakDays={effectiveStreak}
          streakTierName={streakReward.name}
          streakMultiplier={engine.streakBonusMultiplier}
          diamondsEaten={engine.diamondsEaten}
          length={engine.snake.length}
          bestScore={currentBest}
          isNewBest={isNewBest}
          seed={seed}
          topScores={activeBoard}
          unlockedThisRun={unlockedThisRun}
          badgeFlareClassName={activeFlareClass}
          replay={lastReplay}
          skin={skin}
          onPlayAgain={() => resetRun(mode, level, 'PLAYING')}
          onNextLevel={() => resetRun(mode, level < MAX_LEVEL ? level + 1 : 1, 'PLAYING')}
          onOpenBoard={() => setModalTab('scores')}
          onOpenBadges={() => setModalTab('badges')}
          onWatchReplay={() => {
            if (lastReplay) setActiveReplay(lastReplay);
          }}
          onOpenShareCard={() => setShowShareCard(true)}
        />
      )}

      {modalTab && (
        <BoardAndSettingsModal
          initialTab={modalTab}
          save={save}
          skin={skin}
          currentMode={mode}
          currentLevel={level}
          isRunPaused={phase === 'PAUSED'}
          onUpdateSettings={handleUpdateSettings}
          onClearScores={handleClearScores}
          onClearBadges={handleClearBadges}
          onResetAllData={handleResetAllData}
          onWatchReplay={(replay) => {
            setModalTab(null);
            setActiveReplay(replay);
          }}
          onClose={() => setModalTab(null)}
        />
      )}

      {showDatePicker && (
        <DailyDatePickerModal
          selectedSeed={mazeSeed}
          mazeScores={save.scores}
          skin={skin}
          onSelectSeed={handleSelectDailySeed}
          onClose={() => setShowDatePicker(false)}
        />
      )}

      {showStreakModal && (
        <DailyStreakModal
          streak={save.streak}
          stats={save.stats}
          bestLength={save.bestLength}
          unlockedBadges={save.unlockedBadges}
          skin={skin}
          onCheckIn={handleDailyCheckIn}
          onClose={() => setShowStreakModal(false)}
        />
      )}

      {activeReplay && (
        <ReplayViewerModal
          replay={activeReplay}
          skin={skin}
          showScanlines={save.settings.crtScanlines}
          reducedMotion={effectiveReducedMotion}
          onClose={() => setActiveReplay(null)}
        />
      )}

      {showShareCard && (
        <ShareCardModal
          data={shareCardData}
          replay={lastReplay}
          skin={skin}
          onClose={() => setShowShareCard(false)}
        />
      )}

      {labsModals}
    </div>
  );
}
