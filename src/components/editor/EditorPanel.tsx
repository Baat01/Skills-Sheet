import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type RefObject,
} from 'react';
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileDown,
  FilePlus2,
  FileUp,
  HardDrive,
  Layers,
  Loader2,
  MessageSquare,
  Monitor,
  Package,
  PanelLeftClose,
  RefreshCw,
  ScrollText,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useActiveSheet, useSheetStore } from '../../store/useSheetStore';
import { distributeSheetByPages } from '../../themes/layoutHelpers';
import {
  ExportInteractiveBookError,
  exportInteractiveBookHtml,
} from '../../utils/exportInteractiveBook';
import {
  ExportPngError,
  exportAllSheetPagesAsPng,
  exportSheetAsPng,
  type ExportPixelRatio,
  type ExportPngResult,
} from '../../utils/exportPng';
import {
  saveLibraryToLocalDisk,
  saveSheetToLocalDisk,
  type LocalCapabilities,
} from '../../utils/localDiskSync';
import {
  downloadSheetAsJson,
  downloadSheetsPackAsJson,
  downloadSkillLibraryAsJson,
  readAndValidateJsonFile,
  readAndValidateLibraryJsonFile,
  readAndValidatePackJsonFile,
} from '../../utils/sheetSerializer';
import { SectionsEditor } from './SectionsEditor';
import { StatsEditor } from './StatsEditor';
import { ThemeEditor } from './ThemeEditor';

export type EditorTab = 'appearance' | 'sections';

export type EditorNavigationTarget =
  | { kind: 'skill'; sectionId: string; skillId: string; nonce: number }
  | { kind: 'stats'; nonce: number };

export interface EditorPanelProps {
  onCollapse: () => void;
  sheetRef: RefObject<HTMLDivElement | null>;
  localCapabilities: LocalCapabilities;
  onSyncFromDisk: () => Promise<{ sheetsCount: number; skillsCount: number }>;
  navigationTarget?: EditorNavigationTarget | null;
  activePageIndex: number;
  onFocusPage: (pageIndex: number) => void;
}

const PIXEL_RATIO_OPTIONS: readonly ExportPixelRatio[] = [1, 2, 3];

interface ActionFeedback {
  kind: 'success' | 'error';
  message: string;
}

export function EditorPanel({
  onCollapse,
  sheetRef,
  localCapabilities,
  onSyncFromDisk,
  navigationTarget,
  activePageIndex,
  onFocusPage,
}: EditorPanelProps) {
  const isLocalDiskAvailable = import.meta.env.DEV && localCapabilities.available;
  const sheet = useActiveSheet();
  const sheets = useSheetStore((state) => state.sheets);
  const savedSkills = useSheetStore((state) => state.savedSkills);

  const selectSheet = useSheetStore((state) => state.selectSheet);
  const createSheet = useSheetStore((state) => state.createSheet);
  const duplicateSheet = useSheetStore((state) => state.duplicateSheet);
  const deleteSheet = useSheetStore((state) => state.deleteSheet);
  const loadSheetFromJson = useSheetStore((state) => state.loadSheetFromJson);
  const mergeExternalSheets = useSheetStore(
    (state) => state.mergeExternalSheets
  );
  const mergeSavedSkills = useSheetStore((state) => state.mergeSavedSkills);

  const [activeTab, setActiveTab] = useState<EditorTab>('appearance');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [pixelRatio, setPixelRatio] = useState<ExportPixelRatio>(2);
  const [pngScope, setPngScope] = useState<'current' | 'all'>('current');
  const [pngProgress, setPngProgress] = useState<string | null>(null);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isExportingBook, setIsExportingBook] = useState(false);
  const [isDiskBusy, setIsDiskBusy] = useState(false);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);
  const [lastExportedPng, setLastExportedPng] =
    useState<ExportPngResult | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const libraryInputRef = useRef<HTMLInputElement | null>(null);
  const packInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setConfirmDeleteId(null);
  }, [sheet.id]);

  // Bascule automatique d'onglet lorsqu'on clique sur une compétence ou les stats sur le canvas
  useEffect(() => {
    if (!navigationTarget) return;
    if (navigationTarget.kind === 'skill') {
      setActiveTab('sections');
    } else if (navigationTarget.kind === 'stats') {
      setActiveTab('appearance');
    }
  }, [navigationTarget]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timeoutId = window.setTimeout(() => {
      setConfirmDeleteId(null);
    }, 3500);
    return () => window.clearTimeout(timeoutId);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!isPreviewOpen) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setIsPreviewOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc, true);
    return () => window.removeEventListener('keydown', handleEsc, true);
  }, [isPreviewOpen]);

  const canDeleteSheet = sheets.length > 1;
  const totalSkills = sheet.sections.reduce(
    (sum, section) => sum + section.skills.length,
    0
  );
  const distributed = distributeSheetByPages(sheet);
  const totalViews = distributed.isDoublePage
    ? distributed.spreadCount
    : distributed.pages.length;

  const handleDeleteClick = () => {
    if (!canDeleteSheet) return;
    if (confirmDeleteId === sheet.id) {
      deleteSheet(sheet.id);
      setConfirmDeleteId(null);
    } else {
      setConfirmDeleteId(sheet.id);
    }
  };

  const handleExportPng = async () => {
    if (isExportingPng || isExportingBook) return;
    setFeedback(null);
    setPngProgress(null);
    setIsExportingPng(true);
    try {
      if (pngScope === 'all' && totalViews > 1) {
        const results = await exportAllSheetPagesAsPng(
          sheet,
          pixelRatio,
          (curr, total) => setPngProgress(`${curr}/${total}`)
        );
        const first = results[0] ?? null;
        setLastExportedPng(first);
        setFeedback({
          kind: 'success',
          message: `${results.length} PNG ${pixelRatio}x exportés${first ? ` (${first.width}×${first.height} px)` : ''}`,
        });
      } else {
        const currentView = distributed.isDoublePage
          ? Math.floor(
              Math.max(0, Math.min(activePageIndex, distributed.pages.length - 1)) /
                2
            )
          : Math.max(0, Math.min(activePageIndex, distributed.pages.length - 1));
        const suffix =
          totalViews > 1
            ? distributed.isDoublePage
              ? (() => {
                  const p1 = currentView * 2 + 1;
                  const p2 = Math.min(p1 + 1, distributed.pages.length);
                  return p1 === p2 ? `page-${p1}` : `pages-${p1}-${p2}`;
                })()
              : `page-${currentView + 1}`
            : undefined;

        const result = await exportSheetAsPng(
          sheetRef.current,
          sheet,
          pixelRatio,
          suffix
        );
        setLastExportedPng(result);
        setFeedback({
          kind: 'success',
          message: `PNG ${pixelRatio}x exporté (${result.width}×${result.height} px)`,
        });
      }
    } catch (err) {
      setLastExportedPng(null);
      if (err instanceof ExportPngError) {
        setFeedback({ kind: 'error', message: err.message });
      } else {
        setFeedback({
          kind: 'error',
          message: "Erreur inattendue lors de l'export PNG.",
        });
      }
    } finally {
      setIsExportingPng(false);
      setPngProgress(null);
    }
  };

  const handleExportInteractiveBook = async () => {
    if (isExportingBook || isExportingPng) return;
    setFeedback(null);
    setLastExportedPng(null);
    setIsExportingBook(true);
    try {
      const result = await exportInteractiveBookHtml(sheet);
      const sizeLabel =
        result.sizeBytes >= 1024 * 1024
          ? `${(result.sizeBytes / (1024 * 1024)).toFixed(1)} Mo`
          : `${Math.max(1, Math.round(result.sizeBytes / 1024))} Ko`;
      setFeedback({
        kind: 'success',
        message: `Livre interactif exporté (${result.filename} · ${sizeLabel} · ${result.pageCount} p.)`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message:
          err instanceof ExportInteractiveBookError
            ? err.message
            : "Impossible de générer le livre interactif HTML.",
      });
    } finally {
      setIsExportingBook(false);
    }
  };

  const handleExportJson = () => {
    try {
      const result = downloadSheetAsJson(sheet);
      setLastExportedPng(null);
      setFeedback({
        kind: 'success',
        message: `JSON sauvegardé (${result.filename})`,
      });
    } catch {
      setFeedback({
        kind: 'error',
        message: 'Impossible de générer le fichier JSON.',
      });
    }
  };

  const handleImportJsonChange = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;

    setLastExportedPng(null);
    const parsed = await readAndValidateJsonFile(file);
    if (!parsed.ok) {
      setFeedback({ kind: 'error', message: parsed.error });
      return;
    }

    const storeResult = loadSheetFromJson(parsed.sheet, 'add-new');
    if (!storeResult.ok) {
      setFeedback({ kind: 'error', message: storeResult.error });
      return;
    }

    const label =
      storeResult.sheet.characterName?.trim() ||
      storeResult.sheet.sheetTitle ||
      'Fiche importée';
    setFeedback({
      kind: 'success',
      message: `Fiche « ${label} » importée.`,
    });
  };

  const handleSaveToDisk = async () => {
    if (!isLocalDiskAvailable || isDiskBusy) return;
    setIsDiskBusy(true);
    setLastExportedPng(null);
    try {
      const sheetRes = await saveSheetToLocalDisk(sheet);
      if (!sheetRes.ok) {
        setFeedback({ kind: 'error', message: sheetRes.error });
        return;
      }

      const libRes = await saveLibraryToLocalDisk(savedSkills);
      if (!libRes.ok) {
        setFeedback({
          kind: 'error',
          message: `Fiche enregistrée (${sheetRes.filename}), mais erreur bibliothèque : ${libRes.error}`,
        });
        return;
      }

      setFeedback({
        kind: 'success',
        message: `Sauvegardé dans local-sheets/${sheetRes.filename} (+ bibliothèque : ${savedSkills.length}).`,
      });
    } finally {
      setIsDiskBusy(false);
    }
  };

  const handleSyncDiskClick = async () => {
    if (!isLocalDiskAvailable || isDiskBusy) return;
    setIsDiskBusy(true);
    setLastExportedPng(null);
    try {
      const result = await onSyncFromDisk();
      setFeedback({
        kind: 'success',
        message: `Disque synchronisé (${result.sheetsCount} fiche(s) et ${result.skillsCount} comp. biblio).`,
      });
    } catch {
      setFeedback({
        kind: 'error',
        message: 'Impossible de synchroniser depuis local-sheets/.',
      });
    } finally {
      setIsDiskBusy(false);
    }
  };

  const handleExportLibrary = () => {
    try {
      const res = downloadSkillLibraryAsJson(savedSkills);
      setLastExportedPng(null);
      setFeedback({
        kind: 'success',
        message: `Bibliothèque exportée (${savedSkills.length} comp. · ${res.filename})`,
      });
    } catch {
      setFeedback({
        kind: 'error',
        message: "Impossible d'exporter la bibliothèque.",
      });
    }
  };

  const handleImportLibraryChange = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;

    setLastExportedPng(null);
    const parsed = await readAndValidateLibraryJsonFile(file);
    if (!parsed.ok) {
      setFeedback({ kind: 'error', message: parsed.error });
      return;
    }

    const added = mergeSavedSkills(parsed.savedSkills);
    setFeedback({
      kind: 'success',
      message: `${added} compétence(s) ajoutée(s) à la bibliothèque.`,
    });
  };

  const handleExportPack = () => {
    try {
      const res = downloadSheetsPackAsJson(sheets, savedSkills);
      setLastExportedPng(null);
      setFeedback({
        kind: 'success',
        message: `Pack complet exporté (${sheets.length} fiches · ${res.filename})`,
      });
    } catch {
      setFeedback({
        kind: 'error',
        message: "Impossible d'exporter le pack complet.",
      });
    }
  };

  const handleImportPackChange = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;

    setLastExportedPng(null);
    const parsed = await readAndValidatePackJsonFile(file);
    if (!parsed.ok) {
      setFeedback({ kind: 'error', message: parsed.error });
      return;
    }

    const addedSheets = mergeExternalSheets(parsed.sheets, {
      overwriteExisting: false,
      selectFirstAdded: true,
    });
    const addedSkills = mergeSavedSkills(parsed.savedSkills);
    setFeedback({
      kind: 'success',
      message: `Pack importé : ${addedSheets} fiche(s) et ${addedSkills} comp. biblio ajoutée(s).`,
    });
  };

  return (
    <>
      <aside
        aria-label="Panneau d'édition de la fiche"
        className="w-[400px] max-w-full h-full shrink-0 flex flex-col bg-[#0d1017] text-slate-100 select-none"
      >
        {/* En-tête fixe : marque + multi-fiches + onglets */}
        <div className="shrink-0 border-b border-slate-800/90 bg-slate-950/90">
          {/* Barre titre & bouton replier */}
          <div className="px-4 py-2.5 flex items-center justify-between border-b border-slate-800/70">
            <div className="flex items-center gap-2">
              {sheet.theme === 'scroll' ? (
                <ScrollText className="w-4 h-4 text-amber-400" />
              ) : sheet.theme === 'system' ? (
                <Monitor className="w-4 h-4 text-sky-400" />
              ) : sheet.theme === 'comic' ? (
                <MessageSquare className="w-4 h-4 text-yellow-400" />
              ) : (
                <BookOpen className="w-4 h-4 text-purple-400" />
              )}
              <span className="font-display text-xs font-bold tracking-[0.12em] text-parchment-200 uppercase">
                JDR Skill Sheet
              </span>
            </div>

            <button
              type="button"
              onClick={onCollapse}
              title="Masquer l'éditeur"
              aria-label="Masquer le panneau d'édition"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors"
            >
              <PanelLeftClose className="w-4 h-4" />
              <span>Plier</span>
            </button>
          </div>

          {/* Sélecteur multi-fiches + actions CRUD personnage */}
          <div className="px-4 py-3 space-y-2 border-b border-slate-800/70">
            <div className="flex items-center justify-between">
              <label
                htmlFor="editor-sheet-selector"
                className="text-[11px] font-medium text-slate-400"
              >
                Personnage actif
              </label>
              <span className="text-[10px] font-mono text-slate-500">
                {sheets.length} fiche{sheets.length > 1 ? 's' : ''}
              </span>
            </div>

            <select
              id="editor-sheet-selector"
              value={sheet.id}
              onChange={(e) => selectSheet(e.target.value)}
              className="w-full rounded-md border border-slate-700/90 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-amber-500/70 focus:outline-none focus:ring-1 focus:ring-amber-500/40"
            >
              {sheets.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.characterName?.trim() ||
                    item.sheetTitle ||
                    'Fiche sans nom'}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  createSheet({
                    characterName: `Personnage ${sheets.length + 1}`,
                  })
                }
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-800 bg-slate-900/90 px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:border-amber-500/45 hover:text-amber-200 hover:bg-slate-800/90 transition-colors"
              >
                <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                <span>Nouvelle</span>
              </button>

              <button
                type="button"
                onClick={() => duplicateSheet(sheet.id)}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-800 bg-slate-900/90 px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:border-slate-600 hover:text-white hover:bg-slate-800/90 transition-colors"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" />
                <span>Dupliquer</span>
              </button>

              <button
                type="button"
                onClick={handleDeleteClick}
                disabled={!canDeleteSheet}
                title={
                  canDeleteSheet
                    ? confirmDeleteId === sheet.id
                      ? 'Cliquer à nouveau pour confirmer la suppression'
                      : 'Supprimer cette fiche'
                    : 'Impossible de supprimer la dernière fiche'
                }
                className={[
                  'inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors',
                  !canDeleteSheet
                    ? 'border-slate-800/60 bg-slate-950/40 text-slate-600 cursor-not-allowed'
                    : confirmDeleteId === sheet.id
                      ? 'border-rose-500 bg-rose-600/25 text-rose-200 hover:bg-rose-600/35'
                      : 'border-slate-800 bg-slate-900/90 text-slate-400 hover:border-rose-500/45 hover:text-rose-300 hover:bg-rose-950/30',
                ].join(' ')}
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {confirmDeleteId === sheet.id ? 'Confirmer ?' : 'Supprimer'}
                </span>
              </button>
            </div>
          </div>

          {/* Navigation par 2 onglets clairs */}
          <div role="tablist" className="grid grid-cols-2 px-3 pt-2 gap-1.5">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'appearance'}
              onClick={() => setActiveTab('appearance')}
              className={[
                'flex items-center justify-center gap-1.5 rounded-t-md border-b-2 px-2 py-2 text-xs font-medium transition-colors',
                activeTab === 'appearance'
                  ? 'border-amber-400 bg-[#0d1017] text-amber-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/60',
              ].join(' ')}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>Apparence &amp; Stats</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'sections'}
              onClick={() => setActiveTab('sections')}
              className={[
                'flex items-center justify-center gap-1.5 rounded-t-md border-b-2 px-2 py-2 text-xs font-medium transition-colors',
                activeTab === 'sections'
                  ? 'border-amber-400 bg-[#0d1017] text-amber-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/60',
              ].join(' ')}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>Sections &amp; Comp.</span>
              <span className="rounded-full bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
                {totalSkills}
              </span>
            </button>
          </div>
        </div>

        {/* Corps scrollable indépendamment */}
        <div className="flex-1 min-h-0 overflow-y-auto editor-scrollbar px-4 py-4">
          {activeTab === 'appearance' ? (
            <div className="space-y-5">
              <ThemeEditor onFocusPage={onFocusPage} />
              <StatsEditor
                onFocusPage={onFocusPage}
                focusNonce={
                  navigationTarget?.kind === 'stats'
                    ? navigationTarget.nonce
                    : undefined
                }
              />
            </div>
          ) : (
            <SectionsEditor
              localCapabilities={localCapabilities}
              activePageIndex={activePageIndex}
              onFocusPage={onFocusPage}
              focusRequest={
                navigationTarget?.kind === 'skill' ? navigationTarget : null
              }
            />
          )}
        </div>

        {/* Pied fixe : Actions Export PNG (1x/2x/3x), JSON, Disque local & Bibliothèque/Packs */}
        <footer className="shrink-0 border-t border-slate-800/90 bg-slate-950/95 px-3.5 py-3 space-y-2">
          {feedback && (
            <div
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              className={[
                'rounded-md border px-2.5 py-1.5 text-[11px] flex items-start justify-between gap-2',
                feedback.kind === 'error'
                  ? 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                  : 'border-emerald-500/35 bg-emerald-950/35 text-emerald-200',
              ].join(' ')}
            >
              <div className="flex items-start gap-1.5 min-w-0 flex-1">
                {feedback.kind === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-400" />
                )}
                <span className="leading-snug break-words">
                  {feedback.message}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {feedback.kind === 'success' && lastExportedPng && (
                  <button
                    type="button"
                    onClick={() => setIsPreviewOpen(true)}
                    className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-900/50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-100 hover:bg-emerald-800/60 transition-colors"
                    title="Inspecter l'image PNG générée"
                  >
                    <Eye className="w-3 h-3" />
                    Aperçu
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFeedback(null)}
                  aria-label="Fermer la notification"
                  className="p-0.5 rounded opacity-70 hover:opacity-100 transition-opacity"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          {/* Export PNG principal + sélecteur 1x / 2x / 3x + portée multi-pages */}
          {totalViews > 1 && (
            <div
              role="group"
              aria-label="Portée de l'export PNG"
              className="grid grid-cols-2 gap-1 rounded-md border border-slate-800 bg-slate-900/90 p-0.5"
            >
              <button
                type="button"
                onClick={() => setPngScope('current')}
                className={[
                  'rounded py-1 text-[10.5px] transition-colors',
                  pngScope === 'current'
                    ? 'bg-slate-700 text-amber-200 font-medium'
                    : 'text-slate-400 hover:text-slate-200',
                ].join(' ')}
              >
                Feuillet actuel
              </button>
              <button
                type="button"
                onClick={() => setPngScope('all')}
                className={[
                  'rounded py-1 text-[10.5px] transition-colors',
                  pngScope === 'all'
                    ? 'bg-slate-700 text-amber-200 font-medium'
                    : 'text-slate-400 hover:text-slate-200',
                ].join(' ')}
              >
                Toutes les pages ({totalViews})
              </button>
            </div>
          )}

          <div className="flex items-stretch gap-1.5">
            <button
              type="button"
              onClick={() => void handleExportPng()}
              disabled={isExportingPng || isExportingBook}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-md border border-amber-500/60 bg-amber-500/20 px-3 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/30 hover:border-amber-400 disabled:opacity-60 disabled:cursor-wait transition-colors"
            >
              {isExportingPng ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                  <span>
                    {pngProgress ? `PNG ${pngProgress}…` : 'Génération PNG…'}
                  </span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-amber-300" />
                  <span>Exporter PNG</span>
                </>
              )}
            </button>

            <div
              role="group"
              aria-label="Résolution d'export PNG"
              className="inline-flex items-center rounded-md border border-slate-800 bg-slate-900 p-0.5 shrink-0"
            >
              {PIXEL_RATIO_OPTIONS.map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  disabled={isExportingPng || isExportingBook}
                  onClick={() => setPixelRatio(ratio)}
                  className={[
                    'px-2 py-1 text-[11px] font-mono rounded transition-colors',
                    pixelRatio === ratio
                      ? 'bg-slate-700 text-amber-200 font-semibold'
                      : 'text-slate-400 hover:text-slate-200',
                  ].join(' ')}
                >
                  {ratio}x
                </button>
              ))}
            </div>
          </div>

          {/* Export Livre Interactif autonome (.html) */}
          <button
            type="button"
            data-export-interactive-book="true"
            onClick={() => void handleExportInteractiveBook()}
            disabled={isExportingBook || isExportingPng}
            className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-purple-500/50 bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-100 hover:bg-purple-500/25 hover:border-purple-400 disabled:opacity-60 disabled:cursor-wait transition-colors"
          >
            {isExportingBook ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-300" />
                <span>Préparation du livre HTML…</span>
              </>
            ) : (
              <>
                <FileCode2 className="w-3.5 h-3.5 text-purple-300" />
                <span>Livre interactif (.html)</span>
              </>
            )}
          </button>

          {/* Synchronisation disque local (visible uniquement en dev local) */}
          {isLocalDiskAvailable && (
            <div className="flex items-stretch gap-1.5">
              <button
                type="button"
                onClick={() => void handleSaveToDisk()}
                disabled={isDiskBusy}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 hover:border-emerald-400 disabled:opacity-60 transition-colors"
              >
                {isDiskBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <HardDrive className="w-3.5 h-3.5" />
                )}
                <span>Sauvegarder sur le disque</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSyncDiskClick()}
                disabled={isDiskBusy}
                title="Synchroniser depuis le disque (local-sheets/)"
                aria-label="Synchroniser depuis le disque"
                className="inline-flex items-center justify-center rounded-md border border-slate-800 bg-slate-900 px-2.5 text-slate-300 hover:border-emerald-500/40 hover:text-emerald-200 hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isDiskBusy ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
          )}

          {/* Sauvegarder & Importer JSON (fiche active) */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-800 bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-slate-600 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <FileDown className="w-3.5 h-3.5 text-slate-400" />
              <span>Sauvegarder JSON</span>
            </button>

            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-800 bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-slate-600 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <FileUp className="w-3.5 h-3.5 text-slate-400" />
              <span>Importer JSON</span>
            </button>

            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleImportJsonChange(e)}
              className="hidden"
            />
          </div>

          {/* Tiroir compact : Export/Import Bibliothèque & Pack complet */}
          <div className="border-t border-slate-800/70 pt-1.5">
            <button
              type="button"
              onClick={() => setIsAdvancedOpen((prev) => !prev)}
              aria-expanded={isAdvancedOpen}
              className="w-full flex items-center justify-between text-[11px] text-slate-400 hover:text-slate-200 py-0.5 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-slate-500" />
                <span>Bibliothèque ({savedSkills.length}) &amp; Pack complet</span>
              </span>
              {isAdvancedOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {isAdvancedOpen && (
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleExportLibrary}
                  className="inline-flex items-center justify-center gap-1 rounded border border-slate-800 bg-slate-900/80 px-2 py-1 text-[10.5px] text-slate-300 hover:border-amber-500/40 hover:text-amber-200 transition-colors"
                >
                  <BookMarked className="w-3 h-3 shrink-0" />
                  <span>Exporter biblio</span>
                </button>
                <button
                  type="button"
                  onClick={() => libraryInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1 rounded border border-slate-800 bg-slate-900/80 px-2 py-1 text-[10.5px] text-slate-300 hover:border-amber-500/40 hover:text-amber-200 transition-colors"
                >
                  <FileUp className="w-3 h-3 shrink-0" />
                  <span>Importer biblio</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPack}
                  className="inline-flex items-center justify-center gap-1 rounded border border-slate-800 bg-slate-900/80 px-2 py-1 text-[10.5px] text-slate-300 hover:border-slate-600 hover:text-white transition-colors"
                >
                  <Package className="w-3 h-3 shrink-0" />
                  <span>Exporter pack ({sheets.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => packInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1 rounded border border-slate-800 bg-slate-900/80 px-2 py-1 text-[10.5px] text-slate-300 hover:border-slate-600 hover:text-white transition-colors"
                >
                  <FileUp className="w-3 h-3 shrink-0" />
                  <span>Importer pack</span>
                </button>

                <input
                  ref={libraryInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleImportLibraryChange(e)}
                  className="hidden"
                />
                <input
                  ref={packInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleImportPackChange(e)}
                  className="hidden"
                />
              </div>
            )}
          </div>

          {/* Ligne discrète de statut */}
          <div className="flex items-center justify-between text-[10px] text-slate-500 pt-0.5">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/80" />
              {isLocalDiskAvailable
                ? 'Mode local (disque + localStorage)'
                : 'Sauvegarde auto locale'}
            </span>
            <span className="font-mono text-slate-600">
              {sheet.sections.length} sec. · {totalSkills} comp.
            </span>
          </div>
        </footer>
      </aside>

      {/* Modale d'aperçu du PNG réellement généré */}
      {isPreviewOpen && lastExportedPng && (
        <div
          data-png-preview-modal="true"
          role="dialog"
          aria-modal="true"
          aria-label="Aperçu du PNG exporté"
          onClick={() => setIsPreviewOpen(false)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm p-6 flex items-center justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-[92vw] max-h-[92vh] flex flex-col rounded-xl border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden"
          >
            <div className="shrink-0 flex items-center justify-between gap-4 border-b border-slate-800 px-4 py-2.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-100 truncate">
                  {lastExportedPng.filename}
                </p>
                <p className="text-[11px] font-mono text-slate-400">
                  Résolution réelle : {lastExportedPng.width} ×{' '}
                  {lastExportedPng.height} px ({lastExportedPng.pixelRatio}x ·
                  base {lastExportedPng.naturalWidth}×
                  {lastExportedPng.naturalHeight})
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={lastExportedPng.dataUrl}
                  download={lastExportedPng.filename}
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/50 bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-100 hover:bg-amber-500/30 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Télécharger
                </a>
                <button
                  type="button"
                  onClick={() => setIsPreviewOpen(false)}
                  aria-label="Fermer l'aperçu PNG"
                  className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 bg-[#07090e] flex items-center justify-center">
              <img
                src={lastExportedPng.dataUrl}
                alt={`Export PNG ${lastExportedPng.filename}`}
                className="max-w-full max-h-[78vh] w-auto h-auto rounded border border-slate-800 shadow-2xl block"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
