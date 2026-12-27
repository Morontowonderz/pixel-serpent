import React, { useState } from 'react';
import {
  Box,
  FlaskConical,
  Gauge,
  Languages,
  Layers,
  MessageSquare,
  X,
} from 'lucide-react';
import { SkinPalette } from '../../core/themes';
import { DecisionLabPanel } from './DecisionLabPanel';
import { GeminiChatPanel } from './GeminiChatPanel';
import { LiveTranslatePanel } from './LiveTranslatePanel';
import { SvgLayerStudioPanel } from './SvgLayerStudioPanel';

export type LabsTab = 'chat' | 'decide' | 'svg' | 'translate' | '3d';

interface ShadowSparkLabsModalProps {
  skin: SkinPalette;
  initialTab?: LabsTab;
  lastRunContext: Record<string, unknown> | null;
  onOpen3D: () => void;
  onClose: () => void;
}

const TABS: Array<{ id: LabsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'decide', label: 'Decide', icon: Gauge },
  { id: 'svg', label: 'SVG Layers', icon: Layers },
  { id: 'translate', label: 'Translate', icon: Languages },
  { id: '3d', label: '3D View', icon: Box },
];

export const ShadowSparkLabsModal: React.FC<ShadowSparkLabsModalProps> = ({
  skin,
  initialTab = 'chat',
  lastRunContext,
  onOpen3D,
  onClose,
}) => {
  const [tab, setTab] = useState<LabsTab>(initialTab);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      style={{ backgroundColor: skin.scrimBg, backdropFilter: 'blur(6px)' }}
      role="dialog"
      aria-modal="true"
      aria-label="ShadowSpark Labs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-4xl max-h-[90dvh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
        style={{
          backgroundColor: skin.surface,
          borderColor: skin.border,
          color: skin.ink,
        }}
      >
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-3 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: skin.hairline, backgroundColor: skin.surfaceElevated }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FlaskConical className="w-4 h-4 shrink-0" style={{ color: skin.accent }} />
            <div className="min-w-0">
              <div
                className="text-xs sm:text-sm font-bold uppercase tracking-[0.06em] truncate"
                style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
              >
                ShadowSpark Labs
              </div>
              <div className="text-[10px] font-mono truncate" style={{ color: skin.inkMuted }}>
                Optional Gemini &amp; WebGL tools — active arcade grid stays untouched
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close ShadowSpark Labs"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border shrink-0"
            style={{
              borderColor: skin.border,
              backgroundColor: skin.surface,
              color: skin.inkMuted,
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab strip */}
        <div
          className="px-4 sm:px-5 py-2 border-b flex items-center gap-1.5 overflow-x-auto shrink-0"
          style={{ borderColor: skin.hairline, backgroundColor: skin.surface }}
        >
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className="min-h-[36px] px-3 rounded-xl border text-xs font-mono font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                style={{
                  borderColor: active ? skin.accent : skin.hairline,
                  backgroundColor: active ? skin.accent : skin.surfaceElevated,
                  color: active ? skin.accentInk : skin.inkMuted,
                }}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
          {tab === 'chat' && <GeminiChatPanel skin={skin} />}
          {tab === 'decide' && <DecisionLabPanel skin={skin} lastRunContext={lastRunContext} />}
          {tab === 'svg' && <SvgLayerStudioPanel skin={skin} />}
          {tab === 'translate' && <LiveTranslatePanel skin={skin} />}
          {tab === '3d' && (
            <div className="flex flex-col items-center justify-center text-center gap-4 py-8">
              <div
                className="w-16 h-16 rounded-2xl border flex items-center justify-center"
                style={{ borderColor: skin.border, backgroundColor: skin.boardBg }}
              >
                <Box className="w-8 h-8" style={{ color: skin.accent }} />
              </div>
              <div className="max-w-md space-y-1.5">
                <h3
                  className="text-base font-bold uppercase tracking-[0.06em]"
                  style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
                >
                  3D CRT Arcade Diorama
                </h3>
                <p className="text-xs font-mono leading-relaxed" style={{ color: skin.inkMuted }}>
                  Full-bleed procedural Three.js arcade cabinet with emerald serpent animation, brushed metal marquee, coiled joystick cord, instanced floor nodes, and camera presets.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpen3D}
                className="min-h-[44px] px-6 rounded-xl text-xs font-mono font-bold uppercase tracking-[0.05em] inline-flex items-center gap-2 shadow-lg"
                style={{ backgroundColor: skin.accent, color: skin.accentInk }}
              >
                <Box className="w-4 h-4" />
                Launch 3D View
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
