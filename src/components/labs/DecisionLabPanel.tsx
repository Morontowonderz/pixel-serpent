import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, ClipboardList, Gauge, Loader2, Sparkles } from 'lucide-react';
import { SkinPalette } from '../../core/themes';

interface DecisionLabPanelProps {
  skin: SkinPalette;
  lastRunContext: Record<string, unknown> | null;
}

interface DecisionResponse {
  model: string;
  usage: {
    total_output_tokens?: number;
    total_input_tokens?: number;
    total_tokens?: number;
  } | null;
  replayWorthy: {
    noul: number;
    confidence: number;
  } | null;
  category: {
    choice: string;
    confidence: number;
    probabilities: Record<string, number>;
  } | null;
  masteryScore: {
    score: number;
    normalized: number;
    confidence: number;
    probabilities?: Record<string, number>;
    legend?: Record<string, string>;
  } | null;
}

const CATEGORY_LABELS: Record<string, string> = {
  strategy: 'Strategy',
  reflexes: 'Reflexes',
  maze_routing: 'Maze Routing',
  bug_report: 'Bug Report',
  other: 'Other',
};

const pct = (value: number) => `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;

export const DecisionLabPanel: React.FC<DecisionLabPanelProps> = ({ skin, lastRunContext }) => {
  const [inputText, setInputText] = useState('');
  const [includeRunContext, setIncludeRunContext] = useState(Boolean(lastRunContext));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DecisionResponse | null>(null);

  const handleLoadLastRun = () => {
    if (!lastRunContext) return;
    const mode = String(lastRunContext.mode ?? 'WRAP');
    const level = String(lastRunContext.level ?? 1);
    const score = String(lastRunContext.score ?? 0);
    const baseScore = String(lastRunContext.baseScore ?? 0);
    const length = String(lastRunContext.length ?? 3);
    const diamonds = String(lastRunContext.diamondsEaten ?? 0);
    const wraps = String(lastRunContext.wrapsThisRun ?? 0);
    setIncludeRunContext(true);
    setInputText(
      `Finished a ${mode} L${level} run with final score ${score} (base ${baseScore}), length ${length}, ${diamonds} bonus diamonds eaten, and ${wraps} edge wraps.`,
    );
    setError(null);
  };

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) {
      setError('Enter a run note, strategy summary, or bug report to score.');
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch('/api/decisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputText: trimmed,
          contextJson: includeRunContext && lastRunContext ? lastRunContext : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Request failed with HTTP ${res.status}.`);
        return;
      }
      setResult(data as DecisionResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error calling Decisions API.');
    } finally {
      setLoading(false);
    }
  };

  const sortedCategories = result?.category
    ? Object.entries(result.category.probabilities || {}).sort((a, b) => b[1] - a[1])
    : [];

  const legendLabel = (() => {
    if (!result?.masteryScore?.legend) return null;
    const rounded = String(Math.round(result.masteryScore.score));
    return result.masteryScore.legend[rounded] ?? null;
  })();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3
            className="text-sm font-bold uppercase tracking-[0.06em]"
            style={{ fontFamily: 'var(--font-display)', color: skin.ink }}
          >
            Sort, Score &amp; Decide
          </h3>
          <p className="mt-1 text-xs font-mono" style={{ color: skin.inkMuted }}>
            Calibrated probability triage via <span style={{ color: skin.accent }}>gemini-decision-2</span> (yes/no, category, rubric score).
          </p>
        </div>
        {lastRunContext && (
          <button
            type="button"
            onClick={handleLoadLastRun}
            className="min-h-[36px] px-3 rounded-lg border text-xs font-mono font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            style={{
              borderColor: skin.border,
              backgroundColor: skin.surfaceElevated,
              color: skin.ink,
            }}
          >
            <ClipboardList className="w-3.5 h-3.5" style={{ color: skin.accent }} />
            Use Last Run Data
          </button>
        )}
      </div>

      <form onSubmit={handleEvaluate} className="flex flex-col gap-3">
        <textarea
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          rows={4}
          placeholder="Describe a Pixel Serpent run, routing tactic, or bug report to evaluate..."
          className="w-full rounded-xl border px-3.5 py-2.5 text-xs font-mono leading-relaxed resize-y focus:outline-none"
          style={{
            backgroundColor: skin.boardBg,
            borderColor: skin.border,
            color: skin.ink,
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs font-mono cursor-pointer select-none" style={{ color: skin.inkMuted }}>
            <input
              type="checkbox"
              checked={includeRunContext && Boolean(lastRunContext)}
              disabled={!lastRunContext}
              onChange={(e) => setIncludeRunContext(e.target.checked)}
              className="accent-emerald-400"
            />
            Attach current board metrics {lastRunContext ? '' : '(none yet)'}
          </label>

          <button
            type="submit"
            disabled={loading}
            className="min-h-[40px] px-4 rounded-xl text-xs font-mono font-bold uppercase tracking-[0.04em] inline-flex items-center gap-2 disabled:opacity-60"
            style={{ backgroundColor: skin.accent, color: skin.accentInk }}
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gauge className="w-4 h-4" />}
            {loading ? 'Evaluating...' : 'Run Evaluation'}
          </button>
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

      {result && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Yes/No (noul) */}
          <div
            className="rounded-xl border p-3.5 flex flex-col gap-2"
            style={{ borderColor: skin.hairline, backgroundColor: skin.boardBg }}
          >
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.08em]" style={{ color: skin.inkMuted }}>
              <span>Highlight Worthy</span>
              <CheckCircle2 className="w-3.5 h-3.5" style={{ color: skin.accent }} />
            </div>
            {result.replayWorthy ? (
              <>
                <div className="text-2xl font-bold font-mono tabular-nums" style={{ color: skin.ink }}>
                  {pct(result.replayWorthy.noul)}
                </div>
                <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: skin.surfaceElevated }}>
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: pct(result.replayWorthy.noul),
                      backgroundColor: result.replayWorthy.noul >= 0.5 ? skin.accent : skin.foodNormal,
                    }}
                  />
                </div>
                <div className="text-[11px] font-mono tabular-nums" style={{ color: skin.inkMuted }}>
                  Confidence: {pct(result.replayWorthy.confidence)}
                </div>
              </>
            ) : (
              <div className="text-xs font-mono" style={{ color: skin.inkMuted }}>No answer returned.</div>
            )}
          </div>

          {/* Choice distribution */}
          <div
            className="rounded-xl border p-3.5 flex flex-col gap-2"
            style={{ borderColor: skin.hairline, backgroundColor: skin.boardBg }}
          >
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.08em]" style={{ color: skin.inkMuted }}>
              <span>Category</span>
              <Sparkles className="w-3.5 h-3.5" style={{ color: skin.foodBonus }} />
            </div>
            {result.category ? (
              <>
                <div className="text-base font-bold font-mono" style={{ color: skin.ink }}>
                  {CATEGORY_LABELS[result.category.choice] ?? result.category.choice}{' '}
                  <span className="text-xs font-normal tabular-nums" style={{ color: skin.inkMuted }}>
                    ({pct(result.category.confidence)})
                  </span>
                </div>
                <div className="space-y-1.5 mt-0.5">
                  {sortedCategories.map(([key, prob]) => (
                    <div key={key} className="space-y-0.5">
                      <div className="flex justify-between text-[10px] font-mono tabular-nums" style={{ color: key === result.category?.choice ? skin.ink : skin.inkMuted }}>
                        <span>{CATEGORY_LABELS[key] ?? key}</span>
                        <span>{pct(prob)}</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: skin.surfaceElevated }}>
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: pct(prob),
                            backgroundColor: key === result.category?.choice ? skin.accent : skin.border,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="text-xs font-mono" style={{ color: skin.inkMuted }}>No answer returned.</div>
            )}
          </div>

          {/* Rubric Score */}
          <div
            className="rounded-xl border p-3.5 flex flex-col gap-2"
            style={{ borderColor: skin.hairline, backgroundColor: skin.boardBg }}
          >
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.08em]" style={{ color: skin.inkMuted }}>
              <span>Mastery Rubric</span>
              <Gauge className="w-3.5 h-3.5" style={{ color: skin.foodNormal }} />
            </div>
            {result.masteryScore ? (
              <>
                <div className="text-2xl font-bold font-mono tabular-nums" style={{ color: skin.ink }}>
                  {result.masteryScore.score.toFixed(2)}
                  <span className="text-xs font-normal ml-1" style={{ color: skin.inkMuted }}>
                    / 3.00
                  </span>
                </div>
                <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: skin.surfaceElevated }}>
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: pct(result.masteryScore.normalized),
                      backgroundColor: skin.foodBonus,
                    }}
                  />
                </div>
                {legendLabel && (
                  <p className="text-[11px] font-mono leading-snug" style={{ color: skin.inkMuted }}>
                    {legendLabel}
                  </p>
                )}
                <div className="text-[11px] font-mono tabular-nums" style={{ color: skin.inkMuted }}>
                  Confidence: {pct(result.masteryScore.confidence)}
                </div>
              </>
            ) : (
              <div className="text-xs font-mono" style={{ color: skin.inkMuted }}>No answer returned.</div>
            )}
          </div>

          {/* Token usage readout */}
          <div
            className="md:col-span-3 rounded-xl border px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums"
            style={{ borderColor: skin.hairline, backgroundColor: skin.surfaceElevated, color: skin.inkMuted }}
          >
            <span>Model: <strong style={{ color: skin.ink }}>{result.model}</strong></span>
            <span>
              Output tokens:{' '}
              <strong style={{ color: skin.accent }}>
                {result.usage?.total_output_tokens ?? 0}
              </strong>
              {typeof result.usage?.total_input_tokens === 'number' && (
                <> · Input tokens: <strong style={{ color: skin.ink }}>{result.usage.total_input_tokens}</strong></>
              )}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
