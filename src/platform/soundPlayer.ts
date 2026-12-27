/**
 * Enhanced Web Audio synthesizer for Pixel Serpent:
 * - Single shared AudioContext unlocked on first user gesture
 * - Master GainNode headroom to prevent clipping when SFX + pulse layer
 * - Combo pitch escalation along a pleasant pentatonic scale capped at +12 semitones
 * - Optional currentTime-scheduled retro chiptune pulse loop (default OFF,
 *   separate from SFX, halted immediately on pause/death/blur/mute)
 * - Full oscillator cleanup via onended disconnect
 */
const MASTER_HEADROOM = 0.6;
const SFX_SCALE = 0.34;
const PULSE_GAIN = 0.055;

// Major pentatonic semitone steps capped at +12 semitones
const COMBO_SEMITONES = [0, 2, 4, 7, 9, 12] as const;

// Minimal authentic retro bass/pulse groove (MIDI notes, 0 = rest)
const BASS_PATTERN = [45, 0, 45, 48, 43, 0, 43, 45, 41, 0, 41, 43, 40, 0, 43, 40] as const;
const STEP_DURATION_SEC = 0.175;
const SCHEDULE_AHEAD_SEC = 0.14;

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class SoundPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = true;
  private sfxVolume = 1;
  private musicEnabled = false;
  private musicActive = false;

  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private activeNodes: Set<OscillatorNode> = new Set();

  setEnabled(value: boolean) {
    this.enabled = value;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(value ? MASTER_HEADROOM : 0, this.ctx.currentTime, 0.015);
    }
    if (!value) {
      this.stopPulseLoop();
    } else if (this.musicEnabled && this.musicActive) {
      this.startPulseLoop();
    }
  }

  setSfxVolume(percent: number) {
    if (!Number.isFinite(percent)) return;
    this.sfxVolume = Math.max(0, Math.min(1, percent / 100));
  }

  setMusicEnabled(value: boolean) {
    this.musicEnabled = value;
    if (value && this.enabled && this.musicActive) {
      this.startPulseLoop();
    } else {
      this.stopPulseLoop();
    }
  }

  setMusicActive(active: boolean) {
    this.musicActive = active;
    if (active && this.enabled && this.musicEnabled) {
      this.startPulseLoop();
    } else {
      this.stopPulseLoop();
    }
  }

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const master = ctx.createGain();
        master.gain.value = this.enabled ? MASTER_HEADROOM : 0;
        master.connect(ctx.destination);
        this.ctx = ctx;
        this.masterGain = master;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.enabled && this.musicEnabled && this.musicActive && this.schedulerTimer === null) {
      this.startPulseLoop();
    }
  }

  private startPulseLoop() {
    if (typeof window === 'undefined' || !this.enabled || !this.musicEnabled || !this.musicActive) {
      return;
    }
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      return;
    }
    if (this.schedulerTimer !== null) return;

    this.nextStepTime = Math.max(this.ctx.currentTime + 0.02, this.nextStepTime);
    const tick = () => {
      if (!this.ctx || !this.masterGain || !this.enabled || !this.musicEnabled || !this.musicActive) {
        this.stopPulseLoop();
        return;
      }
      while (this.nextStepTime < this.ctx.currentTime + SCHEDULE_AHEAD_SEC) {
        const note = BASS_PATTERN[this.stepIndex % BASS_PATTERN.length];
        if (note > 0) {
          this.schedulePulseNote(midiToHz(note), this.nextStepTime, STEP_DURATION_SEC * 0.68);
        }
        this.nextStepTime += STEP_DURATION_SEC;
        this.stepIndex = (this.stepIndex + 1) % BASS_PATTERN.length;
      }
    };

    tick();
    this.schedulerTimer = window.setInterval(tick, 45);
  }

  stopPulseLoop() {
    if (this.schedulerTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    for (const osc of this.activeNodes) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.activeNodes.clear();
  }

  private schedulePulseNote(freq: number, startTime: number, durSec: number) {
    const ctx = this.ctx;
    const dest = this.masterGain;
    if (!ctx || !dest) return;

    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, startTime);

    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(PULSE_GAIN, startTime + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0001, startTime + durSec);

    osc.connect(amp);
    amp.connect(dest);
    this.activeNodes.add(osc);
    osc.onended = () => {
      this.activeNodes.delete(osc);
      osc.disconnect();
      amp.disconnect();
    };
    osc.start(startTime);
    osc.stop(startTime + durSec + 0.01);
  }

  private playTone(
    type: OscillatorType,
    freqs: readonly number[],
    durationMs: number,
    gain: number,
    sweep = false,
  ) {
    if (!this.enabled || this.sfxVolume <= 0 || typeof window === 'undefined') return;
    this.unlock();
    const ctx = this.ctx;
    const dest = this.masterGain;
    if (!ctx || !dest) return;

    const now = ctx.currentTime;
    const totalSec = durationMs / 1000;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = type;
    if (sweep && freqs.length >= 2) {
      osc.frequency.setValueAtTime(freqs[0], now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqs[freqs.length - 1]), now + totalSec);
    } else if (freqs.length === 1) {
      osc.frequency.setValueAtTime(freqs[0], now);
    } else {
      const step = totalSec / freqs.length;
      freqs.forEach((f, idx) => {
        osc.frequency.setValueAtTime(f, now + idx * step);
      });
    }

    const peak = Math.max(0.0001, gain * SFX_SCALE * this.sfxVolume);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(peak, now + 0.005);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + totalSec);

    osc.connect(amp);
    amp.connect(dest);
    osc.onended = () => {
      osc.disconnect();
      amp.disconnect();
    };
    osc.start(now);
    osc.stop(now + totalSec + 0.01);
  }

  /**
   * Eat blip with combo pitch escalation capped at +12 semitones.
   */
  eat(comboStep = 0) {
    const idx = Math.max(0, Math.min(COMBO_SEMITONES.length - 1, Math.floor(comboStep)));
    const semitones = COMBO_SEMITONES[idx];
    const freq = 660 * Math.pow(2, semitones / 12);
    this.playTone('square', [freq], 48, 0.5);
  }

  bonus() {
    this.playTone('square', [880, 1320], 78, 0.55);
  }

  death() {
    this.stopPulseLoop();
    this.playTone('sawtooth', [180, 60], 220, 0.7, true);
  }

  pause() {
    this.stopPulseLoop();
    this.playTone('square', [440], 35, 0.4);
  }

  countdownBeat(finalGo = false) {
    this.playTone('triangle', [finalGo ? 880 : 523.25], finalGo ? 110 : 55, 0.42);
  }

  previewSfx() {
    this.playTone('square', [660], 48, 0.5);
  }

  newBest() {
    this.playTone('triangle', [523.25, 659.25, 783.99], 180, 0.6);
  }

  levelClear() {
    this.stopPulseLoop();
    this.playTone('triangle', [440, 554.37, 659.25, 880], 220, 0.6);
  }

  achievement() {
    this.playTone('square', [523.25, 659.25, 783.99, 1046.5], 260, 0.45);
  }

  powerUp(type: 'SPEED' | 'MULTIPLIER' | 'GHOST') {
    if (type === 'SPEED') {
      this.playTone('square', [520, 1240], 120, 0.5, true);
    } else if (type === 'MULTIPLIER') {
      this.playTone('triangle', [587.33, 880, 1174.66], 150, 0.55);
    } else {
      this.playTone('triangle', [660, 440, 880], 190, 0.55);
    }
  }
}

export const soundPlayer = new SoundPlayer();
