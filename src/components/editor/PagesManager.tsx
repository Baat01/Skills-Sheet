import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
} from 'lucide-react';
import { useActiveSheet, useSheetStore } from '../../store/useSheetStore';
import {
  distributeSheetByPages,
  getMinPageCountForSheet,
  getPageLabel,
} from '../../themes/layoutHelpers';

export interface PagesManagerProps {
  activePageIndex: number;
  onSelectPage: (pageIndex: number) => void;
}

export function PagesManager({
  activePageIndex,
  onSelectPage,
}: PagesManagerProps) {
  const sheet = useActiveSheet();
  const addPage = useSheetStore((state) => state.addPage);
  const removePage = useSheetStore((state) => state.removePage);
  const renamePage = useSheetStore((state) => state.renamePage);
  const reorderPages = useSheetStore((state) => state.reorderPages);

  const distributed = distributeSheetByPages(sheet);
  const minCount = getMinPageCountForSheet(sheet);
  const canDeletePage = distributed.pages.length > minCount;

  const activeSpreadIdx = Math.floor(
    Math.max(0, Math.min(activePageIndex, distributed.pages.length - 1)) / 2
  );

  const handleAdd = (count: 1 | 2) => {
    const newFirstIdx = addPage(count);
    onSelectPage(newFirstIdx);
  };

  const handleRemove = (index: number) => {
    if (!canDeletePage) return;
    removePage(index);
    if (activePageIndex >= distributed.pages.length - 1) {
      onSelectPage(Math.max(0, distributed.pages.length - 2));
    } else if (activePageIndex === index && index > 0) {
      onSelectPage(index - 1);
    }
  };

  const handleReorder = (fromIdx: number, toIdx: number) => {
    reorderPages(fromIdx, toIdx);
    onSelectPage(toIdx);
  };

  return (
    <section
      data-pages-manager="true"
      className="rounded-lg border border-slate-800/90 bg-slate-950/60 p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
          <BookOpen className="w-3.5 h-3.5 text-amber-400" />
          <span>
            {distributed.isDoublePage
              ? 'Pages du grimoire'
              : 'Pages de la fiche'}
          </span>
        </div>
        <span className="text-[10.5px] font-mono text-slate-400">
          {distributed.pages.length} page
          {distributed.pages.length > 1 ? 's' : ''}
        </span>
      </div>

      {/* Liste des pages */}
      <div className="space-y-1.5 max-h-[220px] overflow-y-auto editor-scrollbar pr-0.5">
        {distributed.pages.map((page, index) => {
          const isCurrent = distributed.isDoublePage
            ? Math.floor(index / 2) === activeSpreadIdx
            : index === activePageIndex;
          const isExactActive = index === activePageIndex;
          const sectionsCount = distributed.sectionsByPage[index]?.length ?? 0;
          const hasStats =
            sheet.stats.length > 0 && distributed.statsPageIndex === index;

          return (
            <div
              key={page.id}
              data-page-row-index={index}
              className={[
                'flex items-center gap-1.5 rounded-md border px-2 py-1.5 transition-colors',
                isExactActive
                  ? 'border-amber-500/70 bg-amber-500/10'
                  : isCurrent
                    ? 'border-amber-500/35 bg-slate-900/90'
                    : 'border-slate-800/90 bg-slate-950/70 hover:border-slate-700',
              ].join(' ')}
            >
              <button
                type="button"
                onClick={() => onSelectPage(index)}
                title={`Afficher ${getPageLabel(index, page, distributed.isDoublePage)}`}
                className={[
                  'shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-mono font-semibold transition-colors',
                  isExactActive
                    ? 'bg-amber-500/25 text-amber-200'
                    : isCurrent
                      ? 'bg-slate-800 text-amber-200/85'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200',
                ].join(' ')}
              >
                {distributed.isDoublePage
                  ? `P${index + 1}(${index % 2 === 0 ? 'G' : 'D'})`
                  : `P${index + 1}`}
              </button>

              <input
                type="text"
                value={page.title ?? ''}
                onFocus={() => onSelectPage(index)}
                onChange={(e) => renamePage(index, e.target.value)}
                placeholder={`Titre page ${index + 1} (opt.)`}
                aria-label={`Titre de la page ${index + 1}`}
                className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-[11px] text-slate-200 placeholder-slate-600 hover:border-slate-800 focus:border-amber-500/60 focus:bg-slate-900 focus:outline-none"
              />

              <div className="flex items-center gap-1 shrink-0">
                {hasStats && (
                  <span
                    title="Le bloc Statistiques est affiché sur cette page"
                    className="rounded bg-purple-500/20 border border-purple-500/40 px-1 py-0.5 text-[9px] font-mono text-purple-200"
                  >
                    Stats
                  </span>
                )}
                <span
                  title={`${sectionsCount} section(s) sur cette page`}
                  className="text-[10px] font-mono text-slate-500 min-w-[20px] text-right"
                >
                  {sectionsCount}s
                </span>

                <button
                  type="button"
                  onClick={() => handleReorder(index, index - 1)}
                  disabled={index === 0}
                  title="Monter la page"
                  aria-label={`Monter la page ${index + 1}`}
                  className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleReorder(index, index + 1)}
                  disabled={index === distributed.pages.length - 1}
                  title="Descendre la page"
                  aria-label={`Descendre la page ${index + 1}`}
                  className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemove(index)}
                  disabled={!canDeletePage}
                  title={
                    canDeletePage
                      ? 'Supprimer cette page (les sections sont déplacées sur la page précédente)'
                      : `Minimum ${minCount} page(s) requise(s)`
                  }
                  aria-label={`Supprimer la page ${index + 1}`}
                  className="p-0.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 disabled:opacity-25 disabled:pointer-events-none"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Boutons d'ajout rapide */}
      {distributed.isDoublePage ? (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-add-double-page="true"
            onClick={() => handleAdd(2)}
            className="inline-flex items-center justify-center gap-1 rounded-md border border-amber-500/45 bg-amber-500/15 px-2 py-1.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>+ Double page (2 p.)</span>
          </button>
          <button
            type="button"
            data-add-single-page="true"
            onClick={() => handleAdd(1)}
            className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:border-amber-500/45 hover:text-amber-200 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>+ 1 page</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          data-add-single-page="true"
          onClick={() => handleAdd(1)}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-amber-500/45 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25 transition-colors"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>+ Ajouter une page</span>
        </button>
      )}
    </section>
  );
}
