import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Link2, Share2, X } from 'lucide-react';
import { buildReplayShareUrl, formatSeedCode } from '../core/replayLink';
import { SkinPalette } from '../core/themes';
import { RunReplay } from '../core/types';
import {
  canvasToPngBlob,
  renderShareCard,
  SHARE_CARD_FORMATS,
  ShareCardData,
  ShareCardFormat,
} from '../platform/shareCardRenderer';

interface ShareCardModalProps {
  data: ShareCardData;
  replay: RunReplay | null;
  skin: SkinPalette;
  onClose: () => void;
}

export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  data,
  replay,
  skin,
  onClose,
}) => {
  const [format, setFormat] = useState<ShareCardFormat>('og');
  const [rendering, setRendering] = useState(true);
  const [status, setStatus] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRendering(true);
    renderShareCard(canvas, data, format)
      .catch(() => {})
      .finally(() => {
        if (active) setRendering(false);
      });
    return () => {
      active = false;
    };
  }, [data, format]);

  const flashStatus = (msg: string) => {
    setStatus(msg);
    window.setTimeout(() => setStatus(null), 2200);
  };

  const seedSlug = formatSeedCode(data.mode, data.seed).replace(/[^a-zA-Z0-9-]/g, '');
  const filename = `pixel-serpent-${seedSlug}-${format}.png`;

  const handleNativeShare = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blob = await canvasToPngBlob(canvas);
    if (!blob) return;

    const file = new File([blob], filename, { type: 'image/png' });
    const shareUrl = replay ? buildReplayShareUrl(replay) : 'https://shadowspark-tech.com';
    const text = `Pixel Serpent · Score ${data.score.toLocaleString()} · ${formatSeedCode(data.mode, data.seed)} — ShadowSpark Labs`;

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({ files: [file], text, url: shareUrl });
        flashStatus('Shared');
        return;
      } catch {
        // User canceled or unsupported; fall through to download
      }
    }

    handleDownloadPng();
  };

  const handleDownloadPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blob = await canvasToPngBlob(canvas);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    flashStatus('Saved PNG');
  };

  const handleCopyPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blob = await canvasToPngBlob(canvas);
    if (!blob) return;
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        flashStatus('Copied PNG');
        return;
      } catch {
        // Fallback to download
      }
    }
    handleDownloadPng();
  };

  const handleCopyLink = async () => {
    if (!replay) return;
    try {
      await navigator.clipboard.writeText(buildReplayShareUrl(replay));
      flashStatus('Copied Link');
    } catch {
      // Ignore clipboard error
    }
  };

  const activeSpec = SHARE_CARD_FORMATS.find((f) => f.id === format) ?? SHARE_CARD_FORMATS[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in backdrop-blur-[6px]"
      style={{ backgroundColor: skin.scrimBg }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ps-share-title"
    >
      <div
        className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-t-[14px] sm:rounded-[14px] border shadow-2xl animate-sheet-up overflow-hidden pb-safe"
        style={{
          backgroundColor: skin.surface,
          borderColor: skin.border,
          color: skin.ink,
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b shrink-0"
          style={{ borderColor: skin.hairline }}
        >
          <div>
            <h2
              id="ps-share-title"
              className="text-sm sm:text-base font-bold leading-none"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Share Run Card
            </h2>
            <p className="mt-1 text-[11px] font-mono tabular-nums" style={{ color: skin.inkMuted }}>
              {activeSpec.width} × {activeSpec.height} PNG · Generated offline on-device
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share card modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-[10px] border shrink-0"
            style={{
              borderColor: skin.border,
              backgroundColor: skin.surfaceElevated,
              color: skin.ink,
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 flex flex-col gap-4">
          {/* Format Toggle */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div
              className="inline-flex items-center gap-1 p-1 rounded-[10px]"
              style={{ backgroundColor: skin.surfaceElevated }}
              role="group"
              aria-label="Card export format"
            >
              {SHARE_CARD_FORMATS.map((f) => {
                const active = format === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormat(f.id)}
                    className="min-h-[36px] px-3 rounded-[8px] text-xs font-mono font-semibold whitespace-nowrap transition-colors"
                    style={{
                      backgroundColor: active ? skin.accent : 'transparent',
                      color: active ? skin.accentInk : skin.inkMuted,
                    }}
                  >
                    {f.label} {f.ratioLabel}
                  </button>
                );
              })}
            </div>
            {status && (
              <span
                className="inline-flex items-center gap-1 text-xs font-mono font-bold animate-fade-in"
                style={{ color: skin.accent }}
              >
                <Check className="w-3.5 h-3.5" />
                {status}
              </span>
            )}
          </div>

          {/* Live Canvas Preview */}
          <div
            className="w-full rounded-[12px] border p-3 flex items-center justify-center overflow-hidden"
            style={{
              borderColor: skin.hairline,
              backgroundColor: '#060E09',
            }}
          >
            <canvas
              ref={canvasRef}
              className={`block rounded-[8px] max-w-full transition-opacity ${
                format === 'story' ? 'max-h-[360px] w-auto' : format === 'square' ? 'max-h-[320px] w-auto' : 'w-full h-auto'
              } ${rendering ? 'opacity-60' : 'opacity-100'}`}
            />
          </div>

          {/* Actions */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={handleNativeShare}
              className="col-span-2 sm:col-span-1 min-h-[44px] px-4 rounded-[10px] text-xs font-mono font-bold uppercase tracking-[0.04em] flex items-center justify-center gap-1.5 whitespace-nowrap"
              style={{ backgroundColor: skin.accent, color: skin.accentInk }}
            >
              <Share2 className="w-4 h-4" />
              Share
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              className="min-h-[44px] px-3 rounded-[10px] border text-xs font-mono font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
              style={{
                borderColor: skin.border,
                backgroundColor: skin.surfaceElevated,
                color: skin.ink,
              }}
            >
              <Download className="w-3.5 h-3.5" />
              Save PNG
            </button>
            <button
              type="button"
              onClick={handleCopyPng}
              className="min-h-[44px] px-3 rounded-[10px] border text-xs font-mono font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
              style={{
                borderColor: skin.border,
                backgroundColor: skin.surfaceElevated,
                color: skin.ink,
              }}
            >
              <Copy className="w-3.5 h-3.5" />
              Copy PNG
            </button>
            <button
              type="button"
              disabled={!replay}
              onClick={handleCopyLink}
              className="min-h-[44px] px-3 rounded-[10px] border text-xs font-mono font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-40"
              style={{
                borderColor: skin.border,
                backgroundColor: skin.surfaceElevated,
                color: skin.ink,
              }}
            >
              <Link2 className="w-3.5 h-3.5" />
              Copy Link
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
