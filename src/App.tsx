import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  BookOpen,
  FileUp,
  Maximize2,
  PanelLeftClose,
  PanelLeftOpen,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { SheetCanvas } from './components/canvas/SheetCanvas';
import {
  EditorPanel,
  type EditorNavigationTarget,
} from './components/editor/EditorPanel';
import { BookViewMode } from './components/viewer/BookViewMode';
import { useActiveSheet, useSheetStore } from './store/useSheetStore';
import { getSheetPages } from './themes/layoutHelpers';
import { getThemeDefinition } from './themes/registry';
import {
  fetchLocalDiskSnapshot,
  type LocalCapabilities,
} from './utils/localDiskSync';
import { readAndValidateJsonFile } from './utils/sheetSerializer';

function clampZoom(value: number): number {
  return Math.round(Math.max(0.5, Math.min(1.5, value)) * 100) / 100;
}

function App() {
  const sheet = useActiveSheet();
  const mergeExternalSheets = useSheetStore(
    (state) => state.mergeExternalSheets
  );
  const mergeSavedSkills = useSheetStore((state) => state.mergeSavedSkills);
  const loadSheetFromJson = useSheetStore((state) => state.loadSheetFromJson);
  const setThemeVersion = useSheetStore((state) => state.setThemeVersion);

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 900 : false
  );
  const [isSmallMobile, setIsSmallMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [isViewMode, setIsViewMode] = useState<boolean>(false);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [navTarget, setNavTarget] = useState<EditorNavigationTarget | null>(
    null
  );
  const [zoom, setZoom] = useState<number>(1);
  const [fitToScreen, setFitToScreen] = useState<boolean>(true);
  const [effectiveZoom, setEffectiveZoom] = useState<number>(1);
  const [mobileImportNotice, setMobileImportNotice] = useState<string | null>(
    null
  );
  const [localCapabilities, setLocalCapabilities] = useState<LocalCapabilities>(
    {
      available: false,
      aiAvailable: false,
      aiProvider: 'gemini',
    }
  );
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const mobileJsonInputRef = useRef<HTMLInputElement | null>(null);

  const pages = useMemo(() => getSheetPages(sheet), [sheet]);
  const themeDef = useMemo(() => getThemeDefinition(sheet), [sheet]);
  const isProceduralTheme =
    themeDef.kind === 'procedural-grimoire' ||
    themeDef.kind === 'procedural-scroll' ||
    themeDef.kind === 'procedural-system' ||
    themeDef.kind === 'procedural-comic';
  const activeThemeVersion = sheet.themeVersion ?? 'v2';

  // Suivi responsive desktop / mobile (< 900px = 1 page, < 768px = barre mobile rapide)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateMedia = () => {
      setIsMobileViewport(window.innerWidth < 900);
      setIsSmallMobile(window.innerWidth < 768);
    };
    updateMedia();
    window.addEventListener('resize', updateMedia);
    return () => window.removeEventListener('resize', updateMedia);
  }, []);

  // Revenir en page 1 lors d'un changement de personnage
  useEffect(() => {
    setActivePageIndex(0);
  }, [sheet.id]);

  // Borner activePageIndex si des pages ont été supprimées
  useEffect(() => {
    if (activePageIndex >= pages.length) {
      setActivePageIndex(Math.max(0, pages.length - 1));
    }
  }, [activePageIndex, pages.length]);

  // Détection silencieuse du serveur local dev (`local-sheets/` + IA) au démarrage
  useEffect(() => {
    let cancelled = false;

    const loadInitialLocalDisk = async () => {
      const snapshot = await fetchLocalDiskSnapshot();
      if (cancelled || !snapshot.available) return;

      setLocalCapabilities({
        available: snapshot.available,
        aiAvailable: snapshot.aiAvailable,
        aiProvider: snapshot.aiProvider,
        aiModel: snapshot.aiModel,
        providers: snapshot.providers,
      });
      if (snapshot.sheets.length > 0) {
        mergeExternalSheets(snapshot.sheets, { overwriteExisting: false });
      }
      if (snapshot.savedSkills.length > 0) {
        mergeSavedSkills(snapshot.savedSkills);
      }
    };

    void loadInitialLocalDisk();
    return () => {
      cancelled = true;
    };
  }, [mergeExternalSheets, mergeSavedSkills]);

  const handleSyncFromDisk = useCallback(async () => {
    const snapshot = await fetchLocalDiskSnapshot();
    setLocalCapabilities({
      available: snapshot.available,
      aiAvailable: snapshot.aiAvailable,
      aiProvider: snapshot.aiProvider,
      aiModel: snapshot.aiModel,
      providers: snapshot.providers,
    });
    if (!snapshot.available) {
      return { sheetsCount: 0, skillsCount: 0 };
    }
    if (snapshot.sheets.length > 0) {
      mergeExternalSheets(snapshot.sheets, { overwriteExisting: true });
    }
    if (snapshot.savedSkills.length > 0) {
      mergeSavedSkills(snapshot.savedSkills);
    }
    return {
      sheetsCount: snapshot.sheets.length,
      skillsCount: snapshot.savedSkills.length,
    };
  }, [mergeExternalSheets, mergeSavedSkills]);

  const handleEffectiveZoomChange = useCallback((scale: number) => {
    setEffectiveZoom(scale);
  }, []);

  const handleFocusPage = useCallback((pageIndex: number) => {
    setActivePageIndex(Math.max(0, Math.floor(pageIndex)));
  }, []);

  const handleSelectSkillFromCanvas = useCallback(
    (sectionId: string, skillId: string) => {
      setIsEditorOpen(true);
      setNavTarget({
        kind: 'skill',
        sectionId,
        skillId,
        nonce: Date.now() + Math.random(),
      });
    },
    []
  );

  const handleSelectStatsFromCanvas = useCallback(() => {
    setIsEditorOpen(true);
    setNavTarget({
      kind: 'stats',
      nonce: Date.now() + Math.random(),
    });
  }, []);

  const handleManualZoom = (nextZoom: number) => {
    setFitToScreen(false);
    setZoom(clampZoom(nextZoom));
  };

  const handleMobileImportJson = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;

    const parsed = await readAndValidateJsonFile(file);
    if (!parsed.ok) {
      setMobileImportNotice(parsed.error);
      window.setTimeout(() => setMobileImportNotice(null), 4000);
      return;
    }

    const res = loadSheetFromJson(parsed.sheet, 'add-new');
    if (res.ok) {
      const label =
        res.sheet.characterName?.trim() || res.sheet.sheetTitle || 'Fiche';
      setMobileImportNotice(`Fiche « ${label} » chargée.`);
      window.setTimeout(() => setMobileImportNotice(null), 3000);
    }
  };

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[#070609] text-slate-100">
      {/* Panneau latéral d'édition pliable (~400px, plein écran en tiroir sur mobile) */}
      <div
        className={[
          'h-full shrink-0 overflow-hidden transition-[width] duration-200 ease-out',
          isSmallMobile && isEditorOpen
            ? 'fixed inset-0 z-40 w-full bg-[#0d1017] flex justify-center'
            : isEditorOpen
              ? 'w-[400px] border-r border-slate-800/90'
              : 'w-0 border-r-0',
        ].join(' ')}
      >
        <EditorPanel
          onCollapse={() => setIsEditorOpen(false)}
          sheetRef={sheetRef}
          localCapabilities={localCapabilities}
          onSyncFromDisk={handleSyncFromDisk}
          navigationTarget={navTarget}
          activePageIndex={activePageIndex}
          onFocusPage={handleFocusPage}
        />
      </div>

      {/* Zone d'aperçu WYSIWYG + contrôles flottants discrets */}
      <main className="relative flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Bandeau mobile rapide (< 768px) : Mode Vue direct + Charger JSON + Éditeur */}
        {isSmallMobile && !isViewMode && (
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-800/90 bg-slate-950/95 z-30">
            <button
              type="button"
              onClick={() => setIsEditorOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200"
            >
              <PanelLeftOpen className="w-3.5 h-3.5 text-amber-400" />
              <span>Éditeur</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => mobileJsonInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200"
              >
                <FileUp className="w-3.5 h-3.5 text-slate-300" />
                <span>Charger .json</span>
              </button>

              <button
                type="button"
                data-open-view-mode="true"
                onClick={() => setIsViewMode(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/60 bg-amber-500/20 px-2.5 py-1.5 text-xs font-semibold text-amber-100"
              >
                <BookOpen className="w-3.5 h-3.5 text-amber-300" />
                <span>Mode Vue</span>
              </button>
            </div>

            <input
              ref={mobileJsonInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleMobileImportJson(e)}
              className="hidden"
            />
          </div>
        )}

        {mobileImportNotice && isSmallMobile && (
          <div className="px-3 py-1.5 text-center text-xs bg-amber-950/60 border-b border-amber-500/40 text-amber-100">
            {mobileImportNotice}
          </div>
        )}

        {/* Boutons flottants haut-gauche sur desktop quand l'éditeur est replié */}
        {!isSmallMobile && !isEditorOpen && (
          <div className="absolute top-3 left-3 z-30 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsEditorOpen(true)}
              aria-label="Afficher le panneau d'édition"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-950/90 backdrop-blur-md px-3 py-1.5 text-xs font-medium text-slate-200 shadow-xl hover:border-amber-500/50 hover:text-amber-200 transition-colors"
            >
              <PanelLeftOpen className="w-4 h-4 text-amber-400" />
              <span>Éditeur</span>
            </button>

            <button
              type="button"
              onClick={() => setIsViewMode(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-slate-950/90 backdrop-blur-md px-3 py-1.5 text-xs font-semibold text-amber-200 shadow-xl hover:bg-amber-500/20 hover:border-amber-400 transition-colors"
            >
              <BookOpen className="w-4 h-4 text-amber-300" />
              <span>Mode Vue</span>
            </button>
          </div>
        )}

        {/* Aperçu temps réel centré, multi-pages et zoomable */}
        <SheetCanvas
          sheet={sheet}
          zoom={zoom}
          fitToScreen={fitToScreen}
          activePageIndex={activePageIndex}
          onChangePageIndex={handleFocusPage}
          readOnly={false}
          isMobileViewport={isMobileViewport}
          onEffectiveZoomChange={handleEffectiveZoomChange}
          onSelectSkill={handleSelectSkillFromCanvas}
          onSelectStats={handleSelectStatsFromCanvas}
          sheetRef={sheetRef}
        />

        {/* Barre flottante discrète de zoom, Mode Vue & pliage en bas à droite (desktop / tablette) */}
        {!isSmallMobile && (
          <div
            aria-label="Contrôles d'affichage et de zoom"
            className="absolute bottom-4 right-4 z-30 flex items-center gap-1 rounded-lg border border-slate-800/90 bg-slate-950/90 backdrop-blur-md px-2 py-1.5 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setIsEditorOpen((prev) => !prev)}
              title={isEditorOpen ? "Masquer l'éditeur" : "Afficher l'éditeur"}
              aria-label={
                isEditorOpen
                  ? "Masquer le panneau d'édition"
                  : "Afficher le panneau d'édition"
              }
              className="p-1 rounded text-slate-300 hover:bg-slate-800 hover:text-amber-200 transition-colors"
            >
              {isEditorOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>

            <div className="w-px h-4 bg-slate-800 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              data-open-view-mode="true"
              onClick={() => setIsViewMode(true)}
              title="Ouvrir en Mode Vue plein écran (lecture seule)"
              className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-semibold text-amber-200 bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 hover:border-amber-400 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-300" />
              <span>Mode Vue</span>
            </button>

            {isProceduralTheme && (
              <>
                <div className="w-px h-4 bg-slate-800 mx-0.5" aria-hidden="true" />
                <div
                  data-export-ignore="true"
                  data-canvas-version-toggle="true"
                  role="group"
                  aria-label="Comparer style V1 ou V2"
                  className="inline-flex items-center rounded border border-slate-800 bg-slate-900 p-0.5"
                >
                  {(['v1', 'v2'] as const).map((ver) => {
                    const active = activeThemeVersion === ver;
                    return (
                      <button
                        key={ver}
                        type="button"
                        data-canvas-version-btn={ver}
                        aria-pressed={active}
                        onClick={() => setThemeVersion(ver)}
                        title={
                          ver === 'v1'
                            ? 'Style V1 (Classique)'
                            : 'Style V2 (Raffiné)'
                        }
                        className={[
                          'px-1.5 py-0.5 text-[10.5px] font-mono font-semibold uppercase rounded transition-colors',
                          active
                            ? 'bg-amber-500/25 text-amber-200'
                            : 'text-slate-400 hover:text-slate-200',
                        ].join(' ')}
                      >
                        {ver.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div className="w-px h-4 bg-slate-800 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onClick={() => handleManualZoom(effectiveZoom - 0.1)}
              aria-label="Zoom arrière"
              title="Zoom arrière"
              className="p-1 rounded text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>

            <input
              type="range"
              min={50}
              max={150}
              step={5}
              value={Math.round(clampZoom(effectiveZoom) * 100)}
              onChange={(e) => handleManualZoom(Number(e.target.value) / 100)}
              aria-label="Niveau de zoom"
              className="w-20 accent-amber-400 cursor-pointer"
            />

            <button
              type="button"
              onClick={() => handleManualZoom(effectiveZoom + 0.1)}
              aria-label="Zoom avant"
              title="Zoom avant"
              className="p-1 rounded text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => handleManualZoom(1)}
              className="px-1.5 py-0.5 text-xs font-mono text-slate-300 hover:text-white rounded hover:bg-slate-800 min-w-[44px] text-center transition-colors"
              title="Réinitialiser le zoom à 100%"
            >
              {Math.round(effectiveZoom * 100)}%
            </button>

            <button
              type="button"
              onClick={() => setFitToScreen((prev) => !prev)}
              className={[
                'inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded transition-colors',
                fitToScreen
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800',
              ].join(' ')}
              title="Ajuster la fiche à l'écran"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Ajuster</span>
            </button>
          </div>
        )}
      </main>

      {/* Mode Vue plein écran (lecture seule desktop & mobile) */}
      {isViewMode && (
        <BookViewMode
          sheet={sheet}
          activePageIndex={activePageIndex}
          onChangePageIndex={handleFocusPage}
          isMobileViewport={isMobileViewport}
          onExit={() => setIsViewMode(false)}
        />
      )}
    </div>
  );
}

export default App;
