import React, { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Type,
} from 'lucide-react';
import { SkinPalette } from '../../core/themes';

interface SvgLayerStudioPanelProps {
  skin: SkinPalette;
}

interface ParsedLayer {
  id: string;
  label: string;
  visible: boolean;
  color: string;
  markup: string;
  texts: Array<{ index: number; value: string }>;
}

const ASPECT_RATIOS = ['1:1', '16:9', '4:3', '3:2', '9:16'] as const;

function sanitizeSvg(raw: string): string {
  return DOMPurify.sanitize(raw, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'linearGradient', 'radialGradient', 'stop'],
    FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed'],
    FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', 'href', 'xlink:href'],
  });
}

function detectFirstColor(el: Element): string {
  const candidates = [el, ...Array.from(el.querySelectorAll('[fill], [stroke]'))];
  for (const node of candidates) {
    const fill = node.getAttribute('fill');
    if (fill && /^#[0-9a-fA-F]{3,8}$/.test(fill.trim())) return fill.trim();
    const stroke = node.getAttribute('stroke');
    if (stroke && /^#[0-9a-fA-F]{3,8}$/.test(stroke.trim())) return stroke.trim();
  }
  return '#2EE585';
}

function parseSvgIntoLayers(rawSvg: string): {
  viewBox: string;
  layers: ParsedLayer[];
  defsMarkup: string;
} | null {
  const clean = sanitizeSvg(rawSvg);
  const parser = new DOMParser();
  const doc = parser.parseFromString(clean, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl || doc.querySelector('parsererror')) return null;

  const viewBox = svgEl.getAttribute('viewBox') || '0 0 512 512';
  const defsEl = svgEl.querySelector('defs');
  const defsMarkup = defsEl ? defsEl.outerHTML : '';

  const serializer = new XMLSerializer();
  const topGroups = Array.from(svgEl.children).filter(
    (child) => child.tagName.toLowerCase() === 'g',
  );

  const elements =
    topGroups.length > 0
      ? topGroups
      : Array.from(svgEl.children).filter((child) => child.tagName.toLowerCase() !== 'defs');

  const layers: ParsedLayer[] = elements.map((el, idx) => {
    const texts = Array.from(el.querySelectorAll('text')).map((t, tIdx) => ({
      index: tIdx,
      value: t.textContent ?? '',
    }));
    if (el.tagName.toLowerCase() === 'text') {
      texts.unshift({ index: 0, value: el.textContent ?? '' });
    }
    const idAttr = el.getAttribute('id') || el.getAttribute('data-name');
    return {
      id: idAttr || `layer-${idx + 1}`,
      label: idAttr || `${el.tagName} ${idx + 1}`,
      visible: el.getAttribute('visibility') !== 'hidden' && el.getAttribute('display') !== 'none',
      color: detectFirstColor(el),
      markup: serializer.serializeToString(el),
      texts,
    };
  });

  return { viewBox, layers, defsMarkup };
}

function applyLayerEdits(layer: ParsedLayer): string {
  const doc = new DOMParser().parseFromString(
    `<svg xmlns="http://www.w3.org/2000/svg">${layer.markup}</svg>`,
    'image/svg+xml',
  );
  const root = doc.documentElement.firstElementChild;
  if (!root) return layer.markup;

  if (!layer.visible) {
    root.setAttribute('display', 'none');
  } else {
    root.removeAttribute('display');
    root.removeAttribute('visibility');
  }

  const textNodes =
    root.tagName.toLowerCase() === 'text'
      ? [root]
      : Array.from(root.querySelectorAll('text'));
  layer.texts.forEach((t) => {
    if (textNodes[t.index]) {
      textNodes[t.index].textContent = t.value;
    }
  });

  return new XMLSerializer().serializeToString(root);
}

export const SvgLayerStudioPanel: React.FC<SvgLayerStudioPanelProps> = ({ skin }) => {
  const [prompt, setPrompt] = useState(
    'Retro CRT arcade badge emblem for Pixel Serpent with emerald snake silhouette, amber pellet, and bold title text',
  );
  const [aspectRatio, setAspectRatio] = useState<(typeof ASPECT_RATIOS)[number]>('1:1');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewBox, setViewBox] = useState('0 0 512 512');
  const [defsMarkup, setDefsMarkup] = useState('');
  const [layers, setLayers] = useState<ParsedLayer[]>([]);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);

  const composedSvg = useMemo(() => {
    if (layers.length === 0) return '';
    const inner = layers.map(applyLayerEdits).join('\n');
    return sanitizeSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="100%" height="100%">${defsMarkup}${inner}</svg>`,
    );
  }, [layers, viewBox, defsMarkup]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) {
      setError('Enter a prompt to generate layered SVG artwork.');
      return;
    }
    setLoading(true);
    setError(null);
    setPreviewDataUrl(null);
    setLayers([]);
    setDefsMarkup('');

    try {
      const res = await fetch('/api/svg-layers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim(), aspectRatio }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Request failed with HTTP ${res.status}.`);
        return;
      }

      if (data.previewDataUrl) {
        setPreviewDataUrl(String(data.previewDataUrl));
      }

      if (typeof data.svg === 'string' && data.svg.trim()) {
        const parsed = parseSvgIntoLayers(data.svg);
        if (!parsed) {
          setError('Returned SVG could not be parsed cleanly.');
          return;
        }
        setViewBox(parsed.viewBox);
        setDefsMarkup(parsed.defsMarkup);
        setLayers(parsed.layers);
      } else if (!data.previewDataUrl) {
        setError('No SVG layers returned by the model.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error calling SVG Layers endpoint.');
    } finally {
      setLoading(false);
    }
  };

  const toggleVisibility = (idx: number) => {
    setLayers((prev) =>
      prev.map((layer, i) => (i === idx ? { ...layer, visible: !layer.visible } : layer)),
    );
  };

  const moveLayer = (idx: number, dir: -1 | 1) => {
    setLayers((prev) => {
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const recolorLayer = (idx: number, nextColor: string) => {
    setLayers((prev) =>
      prev.map((layer, i) => {
        if (i !== idx) return layer;
        const doc = new DOMParser().parseFromString(
          `<svg xmlns="http://www.w3.org/2000/svg">${layer.markup}</svg>`,
          'image/svg+xml',
        );
        const root = doc.documentElement.firstElementChild;
        if (root) {
          const targets = [root, ...Array.from(root.querySelectorAll('*'))];
          for (const node of targets) {
            const fill = node.getAttribute('fill');
            if (fill && fill !== 'none' && !fill.startsWith('url(')) {
              node.setAttribute('fill', nextColor);
            }
            const stroke = node.getAttribute('stroke');
            if (stroke && stroke !== 'none' && !stroke.startsWith('url(')) {
              node.setAttribute('stroke', nextColor);
            }
          }
          return {
            ...layer,
            color: nextColor,
            markup: new XMLSerializer().serializeToString(root),
          };
        }
        return { ...layer, color: nextColor };
      }),
    );
  };

  const updateLayerText = (layerIdx: number, textIdx: number, value: string) => {
    setLayers((prev) =>
      prev.map((layer, i) =>
        i === layerIdx
          ? {
              ...layer,
              texts: layer.texts.map((t) => (t.index === textIdx ? { ...t, value } : t)),
            }
          : layer,
      ),
    );
  };

  const handleDownloadSvg = () => {
    if (!composedSvg) return;
    const blob = new Blob([composedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pixel-serpent-layered.svg';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3
          className="text-sm font-bold uppercase tracking-[0.06em]"
          style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
        >
          Editable SVG Layer Studio
        </h3>
        <p className="mt-1 text-xs font-mono" style={{ color: skin.inkMuted }}>
          Generates grouped, sanitized SVG layers via <span style={{ color: skin.accent }}>gemini-nano-banana-3</span> (paid-tier model if quota applies).
        </p>
      </div>

      <form onSubmit={handleGenerate} className="flex flex-col gap-2.5">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={2}
          placeholder="Describe the layered vector badge, poster, or HUD graphic..."
          className="w-full rounded-xl border px-3.5 py-2.5 text-xs font-mono leading-relaxed resize-y focus:outline-none"
          style={{
            backgroundColor: skin.boardBg,
            borderColor: skin.border,
            color: skin.ink,
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-mono" style={{ color: skin.inkMuted }}>
            <span>Aspect Ratio</span>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as (typeof ASPECT_RATIOS)[number])}
              className="min-h-[36px] px-2.5 rounded-lg border text-xs font-mono"
              style={{
                borderColor: skin.border,
                backgroundColor: skin.surfaceElevated,
                color: skin.ink,
              }}
            >
              {ASPECT_RATIOS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            {composedSvg && (
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="min-h-[38px] px-3 rounded-xl border text-xs font-mono font-semibold inline-flex items-center gap-1.5"
                style={{
                  borderColor: skin.border,
                  backgroundColor: skin.surfaceElevated,
                  color: skin.ink,
                }}
              >
                <Download className="w-3.5 h-3.5" />
                Export .SVG
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              className="min-h-[38px] px-4 rounded-xl text-xs font-mono font-bold uppercase tracking-[0.04em] inline-flex items-center gap-2 disabled:opacity-60"
              style={{ backgroundColor: skin.accent, color: skin.accentInk }}
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
              {loading ? 'Generating...' : 'Generate Layers'}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <div
          className="rounded-xl border p-3 text-xs font-mono flex items-start gap-2"
          style={{
            borderColor: skin.danger,
            backgroundColor: skin.surfaceElevated,
            color: skin.ink,
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: skin.danger }} />
          <div className="break-words">{error}</div>
        </div>
      )}

      {(composedSvg || previewDataUrl) && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-3">
          {/* Live SVG Canvas */}
          <div
            className="rounded-xl border p-3 flex flex-col gap-2 min-h-[260px]"
            style={{ borderColor: skin.hairline, backgroundColor: skin.boardBg }}
          >
            {composedSvg ? (
              <div
                className="w-full flex-1 flex items-center justify-center rounded-lg overflow-hidden p-2 [&>svg]:max-h-[320px] [&>svg]:w-auto [&>svg]:h-auto"
                dangerouslySetInnerHTML={{ __html: composedSvg }}
              />
            ) : (
              previewDataUrl && (
                <img
                  src={previewDataUrl}
                  alt="Generated preview"
                  className="max-h-[320px] mx-auto rounded-lg object-contain"
                />
              )
            )}
            {previewDataUrl && composedSvg && (
              <div className="pt-2 border-t flex items-center gap-2 text-[11px] font-mono" style={{ borderColor: skin.hairline, color: skin.inkMuted }}>
                <img src={previewDataUrl} alt="Thumbnail preview" className="w-10 h-10 rounded border object-cover" style={{ borderColor: skin.border }} />
                <span>Reference preview returned alongside {layers.length} editable SVG layer(s).</span>
              </div>
            )}
          </div>

          {/* Layer Stack Inspector */}
          {layers.length > 0 && (
            <div
              className="rounded-xl border p-3 flex flex-col gap-2 max-h-[360px] overflow-y-auto"
              style={{ borderColor: skin.hairline, backgroundColor: skin.surfaceElevated }}
            >
              <div className="text-[11px] font-mono uppercase tracking-[0.08em]" style={{ color: skin.inkMuted }}>
                Layers ({layers.length})
              </div>
              {layers.map((layer, idx) => (
                <div
                  key={`${layer.id}-${idx}`}
                  className="rounded-lg border p-2.5 flex flex-col gap-2"
                  style={{ borderColor: skin.border, backgroundColor: skin.boardBg }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-mono font-semibold truncate" style={{ color: layer.visible ? skin.ink : skin.inkMuted }}>
                      {layer.label}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="color"
                        aria-label={`Color for ${layer.label}`}
                        value={layer.color}
                        onChange={(e) => recolorLayer(idx, e.target.value)}
                        className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                      />
                      <button
                        type="button"
                        onClick={() => moveLayer(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Move layer down in z-order"
                        className="p-1 rounded disabled:opacity-30"
                        style={{ color: skin.inkMuted }}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveLayer(idx, 1)}
                        disabled={idx === layers.length - 1}
                        aria-label="Move layer up in z-order"
                        className="p-1 rounded disabled:opacity-30"
                        style={{ color: skin.inkMuted }}
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleVisibility(idx)}
                        aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
                        className="p-1 rounded"
                        style={{ color: layer.visible ? skin.accent : skin.inkMuted }}
                      >
                        {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  {layer.texts.map((t) => (
                    <label key={t.index} className="flex items-center gap-1.5 text-[11px] font-mono">
                      <Type className="w-3 h-3 shrink-0" style={{ color: skin.inkMuted }} />
                      <input
                        type="text"
                        value={t.value}
                        onChange={(e) => updateLayerText(idx, t.index, e.target.value)}
                        className="flex-1 min-w-0 px-2 py-1 rounded border text-[11px] font-mono"
                        style={{
                          borderColor: skin.hairline,
                          backgroundColor: skin.surface,
                          color: skin.ink,
                        }}
                      />
                    </label>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
