import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  Image as ImageIcon,
  Loader2,
  Palette,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useActiveSheet, useSheetStore } from '../../store/useSheetStore';
import {
  distributeSheetByPages,
  getPageLabel,
} from '../../themes/layoutHelpers';
import { THEME_REGISTRY, getThemeDefinition } from '../../themes/registry';
import {
  DEFAULT_CUSTOM_THEME_CONFIG,
  resolveSkillCompact,
  type BackgroundFitMode,
  type ContrastVeilTone,
  type LayoutDensity,
  type OrphanAlign,
  type PaddingConfig,
  type RuneAccent,
  type StatsPlacement,
  type ThemeVersion,
} from '../../types/sheet';
import {
  ImageProcessingError,
  extractFirstImageFile,
  processCustomBackground,
} from '../../utils/imageProcessor';
import { FontScaleControl } from './FontScaleControl';

const GRIMOIRE_ACCENT_OPTIONS: readonly {
  value: RuneAccent;
  label: string;
  swatchClass: string;
}[] = [
  { value: 'cyan', label: 'Cyan Arcane', swatchClass: 'bg-sky-400' },
  { value: 'violet', label: 'Violet', swatchClass: 'bg-purple-500' },
  { value: 'gold', label: 'Or', swatchClass: 'bg-amber-400' },
  { value: 'crimson', label: 'Cramoisi', swatchClass: 'bg-rose-500' },
  { value: 'emerald', label: 'Émeraude', swatchClass: 'bg-emerald-400' },
];

const SYSTEM_ACCENT_OPTIONS: readonly {
  value: RuneAccent;
  label: string;
  swatchClass: string;
}[] = [
  { value: 'cyan', label: 'Cyan Système', swatchClass: 'bg-sky-400' },
  { value: 'violet', label: 'Violet Constellation', swatchClass: 'bg-purple-500' },
  { value: 'crimson', label: 'Cramoisi Alerte', swatchClass: 'bg-rose-500' },
  { value: 'gold', label: 'Or Mythique', swatchClass: 'bg-amber-400' },
  { value: 'emerald', label: 'Émeraude', swatchClass: 'bg-emerald-400' },
];

const COMIC_ACCENT_OPTIONS: readonly {
  value: RuneAccent;
  label: string;
  swatchClass: string;
}[] = [
  { value: 'crimson', label: 'Comics Classique', swatchClass: 'bg-red-500' },
  { value: 'cyan', label: 'Super-Héros Bleu/Or', swatchClass: 'bg-blue-500' },
  { value: 'violet', label: 'Anti-Héros / Vilain', swatchClass: 'bg-violet-500' },
  { value: 'emerald', label: 'Pulp / Aventure', swatchClass: 'bg-emerald-600' },
  { value: 'gold', label: 'Noir / Sin City', swatchClass: 'bg-amber-600' },
];

const DENSITY_OPTIONS: readonly { value: LayoutDensity; label: string }[] = [
  { value: 'comfortable', label: 'Confort' },
  { value: 'compact', label: 'Compact' },
  { value: 'ultra-compact', label: 'Ultra' },
];

const STATS_PLACEMENT_OPTIONS: readonly {
  value: StatsPlacement;
  label: string;
}[] = [
  { value: 'left', label: 'Gauche' },
  { value: 'right', label: 'Droite' },
  { value: 'bottom', label: 'Bas' },
];

const ORPHAN_ALIGN_OPTIONS: readonly {
  value: OrphanAlign;
  label: string;
}[] = [
  { value: 'center', label: 'Centré' },
  { value: 'left', label: 'À gauche' },
];

const FIT_MODE_OPTIONS: readonly { value: BackgroundFitMode; label: string }[] =
  [
    { value: 'cover', label: 'Couvrir' },
    { value: 'stretch', label: 'Étirer' },
    { value: 'contain', label: 'Contenir' },
  ];

const VEIL_TONE_OPTIONS: readonly { value: ContrastVeilTone; label: string }[] =
  [
    { value: 'light', label: 'Voile clair (encre sombre)' },
    { value: 'dark', label: 'Voile sombre (texte clair)' },
  ];

const THEME_VERSION_OPTIONS: readonly {
  value: ThemeVersion;
  label: string;
  hint: string;
}[] = [
  { value: 'v1', label: 'V1 (Classique)', hint: 'Rendu épuré d’origine' },
  { value: 'v2', label: 'V2 (Raffiné)', hint: 'Textures & détails illustrés' },
];

const PADDING_FIELDS: readonly { key: keyof PaddingConfig; label: string }[] = [
  { key: 'top', label: 'Haut' },
  { key: 'bottom', label: 'Bas' },
  { key: 'left', label: 'Gauche' },
  { key: 'right', label: 'Droite' },
];

export interface ThemeEditorProps {
  onFocusPage?: (pageIndex: number) => void;
}

export function ThemeEditor({ onFocusPage }: ThemeEditorProps = {}) {
  const sheet = useActiveSheet();
  const updateSheetMeta = useSheetStore((state) => state.updateSheetMeta);
  const setTheme = useSheetStore((state) => state.setTheme);
  const setThemeVersion = useSheetStore((state) => state.setThemeVersion);
  const setAllSkillsCompact = useSheetStore(
    (state) => state.setAllSkillsCompact
  );
  const setShowShortDescription = useSheetStore(
    (state) => state.setShowShortDescription
  );
  const setRuneAccent = useSheetStore((state) => state.setRuneAccent);
  const setLayoutDensity = useSheetStore((state) => state.setLayoutDensity);
  const setSheetSkillTitleFontScale = useSheetStore(
    (state) => state.setSheetSkillTitleFontScale
  );
  const setSheetSkillDescFontScale = useSheetStore(
    (state) => state.setSheetSkillDescFontScale
  );
  const setSheetOrphanAlign = useSheetStore(
    (state) => state.setSheetOrphanAlign
  );
  const setStatsOrphanAlign = useSheetStore(
    (state) => state.setStatsOrphanAlign
  );
  const setStatsPlacement = useSheetStore((state) => state.setStatsPlacement);
  const setStatsPageIndex = useSheetStore((state) => state.setStatsPageIndex);
  const setCustomBackgroundUrl = useSheetStore(
    (state) => state.setCustomBackgroundUrl
  );
  const updateCustomThemeConfig = useSheetStore(
    (state) => state.updateCustomThemeConfig
  );

  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const compactMasterRef = useRef<HTMLInputElement | null>(null);
  const [isBgDragging, setIsBgDragging] = useState(false);
  const [isBgLoading, setIsBgLoading] = useState(false);
  const [bgError, setBgError] = useState<string | null>(null);

  const activeThemeDef = getThemeDefinition(sheet);
  const distributed = distributeSheetByPages(sheet);
  const isProceduralTheme =
    activeThemeDef.kind === 'procedural-grimoire' ||
    activeThemeDef.kind === 'procedural-scroll' ||
    activeThemeDef.kind === 'procedural-system' ||
    activeThemeDef.kind === 'procedural-comic';
  const activeThemeVersion: ThemeVersion = sheet.themeVersion ?? 'v2';
  const isSystemTheme = activeThemeDef.kind === 'procedural-system';
  const isComicTheme = activeThemeDef.kind === 'procedural-comic';
  const activeAccent =
    sheet.runeAccent ??
    (isSystemTheme ? 'cyan' : isComicTheme ? 'crimson' : 'violet');
  const accentOptions = isSystemTheme
    ? SYSTEM_ACCENT_OPTIONS
    : isComicTheme
      ? COMIC_ACCENT_OPTIONS
      : GRIMOIRE_ACCENT_OPTIONS;

  let totalSkillsCount = 0;
  let compactSkillsCount = 0;
  for (const sec of sheet.sections) {
    for (const sk of sec.skills) {
      totalSkillsCount += 1;
      if (resolveSkillCompact(sk, sheet)) {
        compactSkillsCount += 1;
      }
    }
  }
  const allCompact =
    totalSkillsCount > 0 && compactSkillsCount === totalSkillsCount;
  const someCompact =
    compactSkillsCount > 0 && compactSkillsCount < totalSkillsCount;
  const anyCompact =
    totalSkillsCount > 0 ? compactSkillsCount > 0 : Boolean(sheet.compactSkillMode);

  useEffect(() => {
    if (compactMasterRef.current) {
      compactMasterRef.current.indeterminate = someCompact;
    }
  }, [someCompact]);

  const showShortDescription = sheet.showShortDescription ?? true;
  const customConfig = sheet.customThemeConfig ?? DEFAULT_CUSTOM_THEME_CONFIG;
  const overlayOpacity = customConfig.overlayOpacity ?? 20;
  const overlayTone = customConfig.overlayTone ?? 'light';

  const handleBackgroundFile = async (file: File | null) => {
    if (!file) {
      setBgError('Aucune image détectée.');
      return;
    }

    setBgError(null);
    setIsBgLoading(true);
    try {
      const processed = await processCustomBackground(file, {
        maxDimension: 1920,
        quality: 0.86,
      });
      setCustomBackgroundUrl(processed.dataUrl);
    } catch (err) {
      if (err instanceof ImageProcessingError) {
        setBgError(err.message);
      } else {
        setBgError("Impossible de charger l'image de fond.");
      }
    } finally {
      setIsBgLoading(false);
    }
  };

  const handleBgInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (file) {
      void handleBackgroundFile(file);
    }
  };

  const handleBgDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsBgDragging(false);
    const file = extractFirstImageFile(event.dataTransfer);
    void handleBackgroundFile(file);
  };

  return (
    <div className="space-y-5">
      {/* Identité de la fiche */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Palette className="w-3.5 h-3.5 text-amber-400" />
          <span>Identité &amp; Thème</span>
        </div>

        <div className="space-y-2.5">
          <div>
            <label
              htmlFor="editor-character-name"
              className="block text-[11px] font-medium text-slate-400 mb-1"
            >
              Nom du personnage (sélecteur interne)
            </label>
            <input
              id="editor-character-name"
              type="text"
              value={sheet.characterName ?? ''}
              onChange={(e) =>
                updateSheetMeta({ characterName: e.target.value })
              }
              placeholder="Ex : Valkyr — Lame d'Orage"
              className="w-full rounded-md border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-sm text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none focus:ring-1 focus:ring-amber-500/40"
            />
          </div>

          <div>
            <label
              htmlFor="editor-sheet-title"
              className="block text-[11px] font-medium text-slate-400 mb-1"
            >
              Titre affiché sur la fiche
            </label>
            <input
              id="editor-sheet-title"
              type="text"
              value={sheet.sheetTitle}
              onChange={(e) => updateSheetMeta({ sheetTitle: e.target.value })}
              placeholder="COMPÉTENCES JDR"
              className="w-full rounded-md border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-sm font-display tracking-wide text-parchment-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none focus:ring-1 focus:ring-amber-500/40"
            />
          </div>
        </div>

        {/* Sélecteur de thème depuis registry.ts */}
        <div className="space-y-1.5">
          <span className="block text-[11px] font-medium text-slate-400">
            Thème de la fiche
          </span>
          <div className="grid grid-cols-1 gap-1.5">
            {THEME_REGISTRY.map((themeDef) => {
              const isSelected = activeThemeDef.id === themeDef.id;
              return (
                <button
                  key={themeDef.id}
                  type="button"
                  onClick={() => setTheme(themeDef.baseTheme, themeDef.id)}
                  className={[
                    'w-full text-left rounded-md border px-3 py-2 transition-colors',
                    isSelected
                      ? 'border-amber-500/60 bg-amber-500/10 text-amber-100'
                      : 'border-slate-800/90 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:bg-slate-900/80',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">
                      {themeDef.name}
                    </span>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      {themeDef.baseTheme}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                    {themeDef.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sélecteur de version visuelle V1 / V2 sur les 3 thèmes procéduraux */}
        {isProceduralTheme && (
          <div className="space-y-1.5 pt-0.5">
            <span className="block text-[11px] font-medium text-slate-400">
              Style visuel
            </span>
            <div
              role="group"
              aria-label="Version visuelle du thème"
              className="grid grid-cols-2 gap-1 rounded-md border border-slate-800 bg-slate-950/90 p-0.5"
            >
              {THEME_VERSION_OPTIONS.map((option) => {
                const isSelected = activeThemeVersion === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    data-theme-version={option.value}
                    aria-pressed={isSelected}
                    title={option.hint}
                    onClick={() => setThemeVersion(option.value)}
                    className={[
                      'rounded py-1.5 px-2 text-xs transition-colors',
                      isSelected
                        ? 'bg-slate-800 text-amber-200 font-semibold shadow-sm'
                        : 'text-slate-400 hover:text-slate-200',
                    ].join(' ')}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Teinte des runes / accent Système */}
        {activeThemeDef.supportsRuneAccent && (
          <div className="space-y-1.5 pt-0.5">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <Sparkles className="w-3 h-3 text-sky-400" />
              {isSystemTheme
                ? 'Couleur d’accent Système'
                : isComicTheme
                  ? 'Palette BD / Comics'
                  : 'Teinte des runes'}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {accentOptions.map((rune) => {
                const isSelected = activeAccent === rune.value;
                return (
                  <button
                    key={rune.value}
                    type="button"
                    data-accent-option={rune.value}
                    onClick={() => setRuneAccent(rune.value)}
                    className={[
                      'flex items-center justify-start gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors',
                      isSelected
                        ? 'border-amber-500/60 bg-slate-800 text-white font-medium'
                        : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200',
                    ].join(' ')}
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${rune.swatchClass}`}
                    />
                    <span className="truncate">{rune.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Affichage des compétences : Mode compact maître à 3 états + Pop-up */}
        <div className="rounded-md border border-slate-800/90 bg-slate-950/60 px-2.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="block text-[11px] font-medium text-slate-300">
              Affichage des compétences
            </span>
            {compactSkillsCount > 0 && totalSkillsCount > 0 && (
              <span
                data-compact-counter="true"
                className={[
                  'rounded px-1.5 py-0.5 text-[10px] font-mono tabular-nums',
                  someCompact
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40'
                    : 'bg-amber-500/15 text-amber-200 border border-amber-500/35',
                ].join(' ')}
              >
                {compactSkillsCount} / {totalSkillsCount} compétences
              </span>
            )}
          </div>

          <label className="flex items-start gap-2 cursor-pointer text-xs text-slate-200">
            <input
              ref={compactMasterRef}
              type="checkbox"
              data-compact-mode-toggle="true"
              data-compact-state={
                allCompact ? 'all' : someCompact ? 'partial' : 'none'
              }
              checked={allCompact}
              onChange={() => setAllSkillsCompact(!allCompact)}
              className="mt-0.5 rounded border-slate-700 bg-slate-900 accent-amber-400 cursor-pointer"
            />
            <span className="leading-snug">
              Mode compact{' '}
              <span className="text-[11px] text-slate-400">
                (Icône + Nom, détail en pop-up au clic)
              </span>
            </span>
          </label>

          <label
            className={[
              'flex items-start gap-2 pl-5 text-[11px] transition-opacity',
              anyCompact
                ? 'cursor-pointer text-slate-300'
                : 'cursor-not-allowed text-slate-600 opacity-60',
            ].join(' ')}
          >
            <input
              type="checkbox"
              data-short-desc-toggle="true"
              disabled={!anyCompact}
              checked={showShortDescription}
              onChange={(e) => setShowShortDescription(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-900 accent-amber-400 cursor-pointer disabled:cursor-not-allowed"
            />
            <span className="leading-snug">
              Afficher une courte description d&apos;aperçu sur la carte
            </span>
          </label>
        </div>

        {/* Densité typographique */}
        <div className="space-y-1.5">
          <span className="block text-[11px] font-medium text-slate-400">
            Densité typographique
          </span>
          <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-800 bg-slate-950/90 p-0.5">
            {DENSITY_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setLayoutDensity(option.value)}
                className={[
                  'rounded py-1.5 text-xs transition-colors',
                  sheet.layoutDensity === option.value
                    ? 'bg-slate-800 text-amber-200 font-medium shadow-sm'
                    : 'text-slate-400 hover:text-slate-200',
                ].join(' ')}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {/* Taille globale de la police des compétences (Titre & Texte séparés) */}
        <div className="rounded-md border border-slate-800/90 bg-slate-950/60 px-2.5 py-2 space-y-2">
          <div>
            <span className="block text-[11px] font-medium text-slate-300">
              Taille police compétences (global)
            </span>
            <span className="block text-[10px] text-slate-500">
              Cumulé avec les réglages de section et de carte
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-amber-200/85 font-medium">
                Titre (Cinzel)
              </span>
              <FontScaleControl
                prefix="T"
                value={sheet.skillTitleFontScale ?? sheet.skillFontScale}
                onChange={setSheetSkillTitleFontScale}
                label="Taille globale des titres"
                compact
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300 font-medium">
                Texte (Inter)
              </span>
              <FontScaleControl
                prefix="A"
                value={sheet.skillDescFontScale ?? sheet.skillFontScale}
                onChange={setSheetSkillDescFontScale}
                label="Taille globale des descriptions"
                compact
              />
            </div>
          </div>
        </div>

        {/* Alignement des compétences & statistiques orphelines */}
        <div className="rounded-md border border-slate-800/90 bg-slate-950/60 px-2.5 py-2 space-y-2">
          <span className="block text-[11px] font-medium text-slate-300">
            Alignement des éléments restants
          </span>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <span className="block text-[10px] text-slate-400">
                Compétences orphelines
              </span>
              <div
                role="group"
                aria-label="Alignement global des compétences orphelines"
                className="grid grid-cols-2 gap-0.5 rounded border border-slate-800 bg-slate-950 p-0.5"
              >
                {ORPHAN_ALIGN_OPTIONS.map((option) => {
                  const active = (sheet.orphanAlign ?? 'center') === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setSheetOrphanAlign(option.value)}
                      className={[
                        'rounded py-1 text-[11px] transition-colors',
                        active
                          ? 'bg-slate-800 text-amber-200 font-medium'
                          : 'text-slate-400 hover:text-slate-200',
                      ].join(' ')}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <span className="block text-[10px] text-slate-400">
                Dernière statistique
              </span>
              <div
                role="group"
                aria-label="Alignement de la dernière statistique"
                className="grid grid-cols-2 gap-0.5 rounded border border-slate-800 bg-slate-950 p-0.5"
              >
                {ORPHAN_ALIGN_OPTIONS.map((option) => {
                  const active =
                    (sheet.statsOrphanAlign ?? 'center') === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setStatsOrphanAlign(option.value)}
                      className={[
                        'rounded py-1 text-[11px] transition-colors',
                        active
                          ? 'bg-slate-800 text-amber-200 font-medium'
                          : 'text-slate-400 hover:text-slate-200',
                      ].join(' ')}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Placement du bloc Statistiques */}
        <div className="space-y-2">
          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium text-slate-400">
              Position du bloc Statistiques
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-800 bg-slate-950/90 p-0.5">
              {STATS_PLACEMENT_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setStatsPlacement(option.value)}
                  className={[
                    'rounded py-1.5 text-xs transition-colors',
                    sheet.statsPlacement === option.value
                      ? 'bg-slate-800 text-amber-200 font-medium shadow-sm'
                      : 'text-slate-400 hover:text-slate-200',
                  ].join(' ')}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="theme-stats-page-select"
              className="text-[11px] font-medium text-slate-400"
            >
              Page des Statistiques
            </label>
            <select
              id="theme-stats-page-select"
              data-stats-page-select="true"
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
        </div>
      </section>

      {/* Options spécifiques au thème Fond Personnalisé (asset-custom) */}
      {activeThemeDef.kind === 'asset-custom' && (
        <section className="rounded-lg border border-slate-800 bg-slate-900/50 p-3.5 space-y-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300/90">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Réglages du fond personnalisé</span>
          </div>

          {/* Upload / aperçu image de fond */}
          <div className="space-y-1.5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsBgDragging(true);
              }}
              onDragLeave={() => setIsBgDragging(false)}
              onDrop={handleBgDrop}
              onClick={() => bgInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  bgInputRef.current?.click();
                }
              }}
              className={[
                'rounded-md border border-dashed p-3 cursor-pointer transition-colors flex items-center gap-3',
                isBgDragging
                  ? 'border-amber-400 bg-amber-500/15'
                  : 'border-slate-700 bg-slate-950/80 hover:border-slate-500',
              ].join(' ')}
            >
              {isBgLoading ? (
                <Loader2 className="w-5 h-5 text-amber-400 animate-spin shrink-0" />
              ) : sheet.customBackgroundUrl ? (
                <img
                  src={sheet.customBackgroundUrl}
                  alt="Aperçu du fond"
                  className="w-12 h-9 rounded object-cover border border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-12 h-9 rounded bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                  <ImageIcon className="w-4 h-4 text-slate-500" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">
                    {sheet.customBackgroundUrl
                      ? 'Remplacer le fond personnalisé'
                      : 'Importer une image de fond'}
                  </span>
                </p>
                <p className="text-[10px] text-slate-500">
                  Clic ou glisser-déposer (PNG, JPG, WebP)
                </p>
              </div>
            </div>

            {sheet.customBackgroundUrl && (
              <button
                type="button"
                onClick={() => {
                  setBgError(null);
                  setCustomBackgroundUrl(undefined);
                }}
                className="inline-flex items-center gap-1.5 text-[11px] text-rose-400 hover:text-rose-300 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                Retirer l&apos;image de fond
              </button>
            )}

            {bgError && (
              <p role="alert" className="text-[11px] text-rose-400">
                {bgError}
              </p>
            )}

            <input
              ref={bgInputRef}
              type="file"
              accept="image/*"
              onChange={handleBgInputChange}
              className="hidden"
            />
          </div>

          {/* Mode d'ajustement */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium text-slate-400">
              Mode d&apos;ajustement
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-800 bg-slate-950/90 p-0.5">
              {FIT_MODE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() =>
                    updateCustomThemeConfig({ fitMode: option.value })
                  }
                  className={[
                    'rounded py-1 text-xs transition-colors',
                    customConfig.fitMode === option.value
                      ? 'bg-slate-800 text-amber-200 font-medium'
                      : 'text-slate-400 hover:text-slate-200',
                  ].join(' ')}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {/* Marges intérieures (padding haut / bas / gauche / droite) */}
          <div className="space-y-2">
            <span className="block text-[11px] font-medium text-slate-400">
              Marges intérieures (px)
            </span>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              {PADDING_FIELDS.map(({ key, label }) => (
                <label key={key} className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">{label}</span>
                    <span className="font-mono text-slate-300">
                      {customConfig.padding[key]}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={160}
                    step={4}
                    value={customConfig.padding[key]}
                    onChange={(e) =>
                      updateCustomThemeConfig({
                        padding: {
                          ...customConfig.padding,
                          [key]: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Opacité & luminosité du fond + voile de contraste */}
          <div className="space-y-2.5 pt-1 border-t border-slate-800/80">
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Opacité du fond</span>
                <span className="font-mono text-slate-300">
                  {customConfig.opacity}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={customConfig.opacity}
                onChange={(e) =>
                  updateCustomThemeConfig({ opacity: Number(e.target.value) })
                }
                className="w-full accent-amber-400 cursor-pointer"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Luminosité du fond</span>
                <span className="font-mono text-slate-300">
                  {customConfig.brightness}%
                </span>
              </div>
              <input
                type="range"
                min={40}
                max={160}
                step={5}
                value={customConfig.brightness}
                onChange={(e) =>
                  updateCustomThemeConfig({
                    brightness: Number(e.target.value),
                  })
                }
                className="w-full accent-amber-400 cursor-pointer"
              />
            </label>

            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-slate-400">
                Voile de contraste &amp; lisibilité
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-800 bg-slate-950/90 p-0.5">
                {VEIL_TONE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() =>
                      updateCustomThemeConfig({ overlayTone: option.value })
                    }
                    className={[
                      'rounded px-1.5 py-1 text-[11px] transition-colors',
                      overlayTone === option.value
                        ? 'bg-slate-800 text-amber-200 font-medium'
                        : 'text-slate-400 hover:text-slate-200',
                    ].join(' ')}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              <label className="block space-y-1 pt-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Intensité du voile</span>
                  <span className="font-mono text-slate-300">
                    {overlayOpacity}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={85}
                  step={5}
                  value={overlayOpacity}
                  onChange={(e) =>
                    updateCustomThemeConfig({
                      overlayOpacity: Number(e.target.value),
                    })
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </label>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
