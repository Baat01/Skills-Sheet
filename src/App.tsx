import { useCallback, useEffect, useRef, useState } from 'react';
import {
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
import { useActiveSheet, useSheetStore } from './store/useSheetStore';
import {
  fetchLocalDiskSnapshot,
  type LocalCapabilities,
} from './utils/localDiskSync';

function clampZoom(value: number): number {
  return Math.round(Math.max(0.5, Math.min(1.5, value)) * 100) / 100;
}

function App() {
  const sheet = useActiveSheet();
  const mergeExternalSheets = useSheetStore(
    (state) => state.mergeExternalSheets
  );
  const mergeSavedSkills = useSheetStore((state) => state.mergeSavedSkills);

  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(true);
  const [navTarget, setNavTarget] = useState<EditorNavigationTarget | null>(
    null
  );
  const [zoom, setZoom] = useState<number>(1);
  const [fitToScreen, setFitToScreen] = useState<boolean>(true);
  const [effectiveZoom, setEffectiveZoom] = useState<number>(1);
  const [localCapabilities, setLocalCapabilities] = useState<LocalCapabilities>(
    {
      available: false,
      aiAvailable: false,
      aiProvider: 'gemini',
    }
  );
  const sheetRef = useRef<HTMLDivElement | null>(null);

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

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[#090b10] text-slate-100">
      {/* Panneau latéral d'édition pliable (~400px) */}
      <div
        className={[
          'h-full shrink-0 overflow-hidden transition-[width] duration-200 ease-out',
          isEditorOpen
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
        />
      </div>

      {/* Zone d'aperçu WYSIWYG + contrôles flottants discrets */}
      <main className="relative flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Bouton flottant haut-gauche pour rouvrir l'éditeur lorsqu'il est replié */}
        {!isEditorOpen && (
          <button
            type="button"
            onClick={() => setIsEditorOpen(true)}
            aria-label="Afficher le panneau d'édition"
            className="absolute top-3 left-3 z-30 inline-flex items-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-950/90 backdrop-blur-md px-3 py-1.5 text-xs font-medium text-slate-200 shadow-xl hover:border-amber-500/50 hover:text-amber-200 transition-colors"
          >
            <PanelLeftOpen className="w-4 h-4 text-amber-400" />
            <span>Éditeur</span>
          </button>
        )}

        {/* Aperçu temps réel centré et zoomable */}
        <SheetCanvas
          sheet={sheet}
          zoom={zoom}
          fitToScreen={fitToScreen}
          onEffectiveZoomChange={handleEffectiveZoomChange}
          onSelectSkill={handleSelectSkillFromCanvas}
          onSelectStats={handleSelectStatsFromCanvas}
          sheetRef={sheetRef}
        />

        {/* Barre flottante discrète de zoom & pliage en bas à droite */}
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
      </main>
    </div>
  );
}

export default App;
