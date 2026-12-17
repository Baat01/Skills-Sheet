import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
} from 'lucide-react';
import { useActiveSheet, useSheetStore } from '../../store/useSheetStore';
import {
  distributeSheetByPages,
  getPageLabel,
} from '../../themes/layoutHelpers';

export interface StatsEditorProps {
  focusNonce?: number;
  onFocusPage?: (pageIndex: number) => void;
}

export function StatsEditor({ focusNonce, onFocusPage }: StatsEditorProps) {
  const sheet = useActiveSheet();
  const setStatsTitle = useSheetStore((state) => state.setStatsTitle);
  const setStatsPageIndex = useSheetStore((state) => state.setStatsPageIndex);
  const addStat = useSheetStore((state) => state.addStat);
  const updateStat = useSheetStore((state) => state.updateStat);
  const deleteStat = useSheetStore((state) => state.deleteStat);
  const reorderStat = useSheetStore((state) => state.reorderStat);

  const distributed = distributeSheetByPages(sheet);

  const sectionRef = useRef<HTMLElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const [isHighlighted, setIsHighlighted] = useState(false);

  useEffect(() => {
    if (!focusNonce) return;
    setIsHighlighted(true);
    const scrollTimer = window.setTimeout(() => {
      sectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      titleInputRef.current?.focus({ preventScroll: true });
    }, 60);
    const clearTimer = window.setTimeout(() => {
      setIsHighlighted(false);
    }, 1600);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focusNonce]);

  return (
    <section
      ref={sectionRef}
      data-stats-editor="true"
      className={[
        'space-y-3 pt-4 border-t border-slate-800/80 rounded-lg transition-all duration-300',
        isHighlighted
          ? 'ring-2 ring-amber-400/85 bg-amber-500/10 px-2.5 pb-2.5 shadow-[0_0_20px_rgba(251,191,36,0.22)]'
          : '',
      ].join(' ')}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <BarChart3 className="w-3.5 h-3.5 text-amber-400" />
          <span>Statistiques</span>
        </div>
        <span className="text-[11px] font-mono text-slate-500">
          {sheet.stats.length}
        </span>
      </div>

      <div>
        <label
          htmlFor="editor-stats-title"
          className="block text-[11px] font-medium text-slate-400 mb-1"
        >
          Titre du bloc
        </label>
        <input
          ref={titleInputRef}
          id="editor-stats-title"
          type="text"
          value={sheet.statsTitle}
          onChange={(e) => setStatsTitle(e.target.value)}
          placeholder="STATISTIQUES :"
          className="w-full rounded-md border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-sm font-display tracking-wide text-parchment-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none focus:ring-1 focus:ring-amber-500/40"
        />
      </div>

      {distributed.pages.length > 1 && (
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="stats-editor-page-select"
            className="text-[11px] font-medium text-slate-400"
          >
            Afficher sur
          </label>
          <select
            id="stats-editor-page-select"
            value={
              distributed.isDoublePage && sheet.statsPlacement === 'bottom'
                ? String(Math.floor(distributed.statsPageIndex / 2) * 2)
                : String(distributed.statsPageIndex)
            }
            onChange={(e) => {
              const idx = Number.parseInt(e.target.value, 10);
              if (Number.isFinite(idx)) {
                setStatsPageIndex(idx);
                onFocusPage?.(idx);
              }
            }}
            className="rounded border border-slate-800 bg-slate-950/90 px-2 py-1 text-[11px] text-amber-200 focus:border-amber-500/70 focus:outline-none max-w-[190px]"
          >
            {distributed.isDoublePage && sheet.statsPlacement === 'bottom'
              ? Array.from({ length: distributed.spreadCount }, (_, sIdx) => {
                  const p1 = sIdx * 2 + 1;
                  const p2 = Math.min(p1 + 1, distributed.pages.length);
                  return (
                    <option key={sIdx} value={String(sIdx * 2)}>
                      {p1 === p2 ? `Page ${p1}` : `Pages ${p1}–${p2}`}
                    </option>
                  );
                })
              : distributed.pages.map((page, pageIdx) => (
                  <option key={page.id} value={String(pageIdx)}>
                    {getPageLabel(pageIdx, page, distributed.isDoublePage)}
                  </option>
                ))}
          </select>
        </div>
      )}

      <div className="space-y-1.5">
        {sheet.stats.length === 0 ? (
          <p className="rounded-md border border-dashed border-slate-800 bg-slate-950/40 px-3 py-3 text-center text-xs text-slate-500">
            Aucune statistique. Ajoutez-en une ci-dessous.
          </p>
        ) : (
          sheet.stats.map((stat, index) => (
            <div
              key={stat.id}
              className="flex items-center gap-1.5 rounded-md border border-slate-800/90 bg-slate-950/60 p-1.5"
            >
              <input
                type="text"
                value={stat.label}
                onChange={(e) => updateStat(stat.id, { label: e.target.value })}
                placeholder="Nom (ex : PV)"
                aria-label={`Libellé de la statistique ${index + 1}`}
                className="min-w-0 flex-1 rounded border border-slate-800 bg-slate-900/90 px-2 py-1 text-xs text-slate-100 placeholder-slate-600 focus:border-amber-500/60 focus:outline-none"
              />

              <input
                type="text"
                value={stat.value}
                onChange={(e) => updateStat(stat.id, { value: e.target.value })}
                placeholder="Val."
                aria-label={`Valeur de ${stat.label || `la statistique ${index + 1}`}`}
                className="w-16 shrink-0 rounded border border-slate-800 bg-slate-900/90 px-2 py-1 text-xs text-center font-mono text-amber-200 placeholder-slate-600 focus:border-amber-500/60 focus:outline-none"
              />

              <div className="flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => reorderStat(stat.id, 'up')}
                  disabled={index === 0}
                  title="Monter"
                  aria-label="Monter la statistique"
                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => reorderStat(stat.id, 'down')}
                  disabled={index === sheet.stats.length - 1}
                  title="Descendre"
                  aria-label="Descendre la statistique"
                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteStat(stat.id)}
                  title="Supprimer la statistique"
                  aria-label="Supprimer la statistique"
                  className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <button
        type="button"
        onClick={() => addStat({ label: 'Nouvelle stat', value: '50' })}
        className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-dashed border-slate-700 bg-slate-900/60 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-amber-500/50 hover:text-amber-200 hover:bg-slate-900 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
        Ajouter une stat
      </button>
    </section>
  );
}
