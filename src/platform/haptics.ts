import { HapticIntensity, PowerUpType } from '../core/types';

const INTENSITY_SCALE: Readonly<Record<HapticIntensity, number>> = {
  subtle: 0.6,
  standard: 1.0,
  strong: 1.45,
};

/**
 * Scales vibration pattern pulse durations (even indices) by user intensity
 * while keeping inter-pulse gaps crisp so rhythmic feel stays sharp on Android motors.
 */
export function scaleHapticPattern(
  pattern: readonly number[],
  intensity: HapticIntensity,
): number[] {
  const factor = INTENSITY_SCALE[intensity] ?? 1.0;
  return pattern.map((ms, index) => {
    if (index % 2 === 0) {
      return Math.max(5, Math.min(180, Math.round(ms * factor)));
    }
    const gapFactor = intensity === 'strong' ? 0.92 : intensity === 'subtle' ? 1.05 : 1.0;
    return Math.max(8, Math.round(ms * gapFactor));
  });
}

export function getPowerUpPattern(type: PowerUpType): readonly number[] {
  switch (type) {
    case 'SPEED':
      // Accelerating crisp burst
      return [8, 12, 12, 10, 18];
    case 'MULTIPLIER':
      // Punchy double reward thump
      return [16, 20, 26];
    case 'GHOST':
      // Soft eerie twin ripple
      return [10, 28, 10, 28, 14];
  }
}

export function getNewBestPattern(score: number): readonly number[] {
  if (score > 1000) {
    // Grand arcade milestone fanfare
    return [24, 20, 30, 18, 38, 18, 52, 22, 60];
  }
  if (score >= 500) {
    // Elevated 4-beat high-score burst
    return [20, 24, 26, 22, 34, 20, 44];
  }
  return [18, 28, 24, 26, 36];
}

class HapticsController {
  private enabled = true;
  private intensity: HapticIntensity = 'standard';

  setEnabled(value: boolean) {
    this.enabled = value;
  }

  setIntensity(intensity: HapticIntensity) {
    this.intensity = intensity;
  }

  private pulse(basePattern: readonly number[]) {
    if (!this.enabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(scaleHapticPattern(basePattern, this.intensity));
      } catch {
        // Ignore on unsupported browsers/devices
      }
    }
  }

  eat(scoreMultiplier = 1) {
    if (scoreMultiplier > 1) {
      // Richer crisp double-tap while 2x Score Multiplier is active
      this.pulse([10, 14, 10]);
      return;
    }
    this.pulse([8]);
  }

  bonus(points = 0) {
    if (points >= 120) {
      this.pulse([16, 18, 22]);
      return;
    }
    this.pulse([12, 20, 12]);
  }

  powerUp(type: PowerUpType) {
    this.pulse(getPowerUpPattern(type));
  }

  achievement() {
    this.pulse([12, 22, 18, 22, 28]);
  }

  levelClear() {
    this.pulse([20, 26, 24, 24, 38]);
  }

  newBest(score: number) {
    this.pulse(getNewBestPattern(score));
  }

  death() {
    this.pulse([40, 30, 60]);
  }

  preview(intensity: HapticIntensity) {
    const prev = this.intensity;
    this.intensity = intensity;
    this.pulse([14, 18, 24]);
    this.intensity = prev;
  }
}

export const haptics = new HapticsController();
