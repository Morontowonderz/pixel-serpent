import React, { useState } from 'react';
import { Download, Share, Trash2, X } from 'lucide-react';
import { usePWAInstall } from '../platform/usePWAInstall';
import { SkinPalette } from '../core/themes';

interface PWAInstallButtonProps {
  skin: SkinPalette;
  variant?: 'compact' | 'full';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ skin, variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center justify-center gap-2 rounded-xl font-medium text-sm transition-transform active:scale-[0.98] whitespace-nowrap shrink-0 ${
          variant === 'full' ? 'w-full min-h-[48px] px-4 py-2.5' : 'min-h-[44px] px-3.5 py-2'
        }`}
        style={{
          backgroundColor: skin.accent,
          color: skin.accentInk,
        }}
      >
        <Download className="w-4 h-4" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={`flex items-center justify-center gap-2 rounded-xl border font-medium text-sm transition-transform active:scale-[0.98] whitespace-nowrap shrink-0 ${
            variant === 'full' ? 'w-full min-h-[48px] px-4 py-2.5' : 'min-h-[44px] px-3.5 py-2'
          }`}
          style={{
            borderColor: skin.border,
            color: skin.ink,
            backgroundColor: skin.surfaceElevated,
          }}
        >
          <Share className="w-4 h-4" />
          Install on iOS
        </button>

        {showGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="w-full max-w-sm rounded-2xl border p-6 shadow-xl"
              style={{
                backgroundColor: skin.surface,
                borderColor: skin.border,
                color: skin.ink,
              }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Install on iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center -mr-2"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="mt-2 text-sm leading-relaxed" style={{ color: skin.inkMuted }}>
                1. Tap the <strong>Share</strong> button in Safari.
                <br />
                2. Scroll down and choose <strong>Add to Home Screen</strong>.
                <br />
                3. Launch Pixel Serpent offline anytime.
              </p>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl font-medium text-sm"
                style={{
                  backgroundColor: skin.accent,
                  color: skin.accentInk,
                }}
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  // Fallback inside full settings panel for Android/desktop browsers that haven't fired beforeinstallprompt
  if (variant === 'full') {
    return (
      <div
        className="rounded-xl border p-3.5 text-xs leading-relaxed"
        style={{
          borderColor: skin.border,
          color: skin.inkMuted,
          backgroundColor: skin.surfaceElevated,
        }}
      >
        <div className="font-semibold mb-1" style={{ color: skin.ink }}>
          Add to Android Home Screen
        </div>
        Open your browser menu and select <strong>Install app</strong> or{' '}
        <strong>Add to Home screen</strong> to play Pixel Serpent full-screen offline.
      </div>
    );
  }

  return null;
};

interface ClearConfirmButtonProps {
  skin: SkinPalette;
  onConfirmClear: () => void;
}

export const ClearScoresControl: React.FC<ClearConfirmButtonProps> = ({ skin, onConfirmClear }) => {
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
            onConfirmClear();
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
      Reset Scores
    </button>
  );
};
