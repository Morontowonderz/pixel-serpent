import React from 'react';
import { AchievementDef } from '../core/achievements';
import { SkinPalette } from '../core/themes';
import { BadgeIcon } from './BadgeIcon';

interface AchievementToastProps {
  badge: AchievementDef | null;
  skin: SkinPalette;
}

export const AchievementToast: React.FC<AchievementToastProps> = ({ badge, skin }) => {
  if (!badge) return null;

  return (
    <div
      className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,340px)] animate-sheet-up"
      role="status"
      aria-live="polite"
    >
      <div
        className="flex items-center gap-3 rounded-xl border-2 px-4 py-3 shadow-xl"
        style={{
          backgroundColor: skin.surfaceElevated,
          borderColor: skin.accent,
          color: skin.ink,
        }}
      >
        <div
          className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
          style={{
            backgroundColor: skin.accent,
            color: skin.accentInk,
          }}
        >
          <BadgeIcon id={badge.icon} className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div
            className="text-[11px] font-semibold leading-tight"
            style={{ color: skin.accent }}
          >
            Badge Unlocked
          </div>
          <div
            className="text-sm font-bold leading-snug truncate"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {badge.title}
          </div>
          <div className="text-xs truncate" style={{ color: skin.inkMuted }}>
            {badge.description}
          </div>
        </div>
      </div>
    </div>
  );
};
