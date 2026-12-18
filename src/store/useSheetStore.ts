import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createBlankSheet, createDemoSheet } from '../data/demoSheet';
import {
  getMinPageCountForSheet,
  getSheetPages,
  isDoublePageTheme,
  resolveStatsPageIndex,
} from '../themes/layoutHelpers';
import {
  DEFAULT_CUSTOM_THEME_CONFIG,
  clampFontScale,
  resolveSkillCompact,
  type BackgroundFitMode,
  type CharacterSheet,
  type ColumnTarget,
  type ColumnsCount,
  type ContrastVeilTone,
  type CustomThemeConfig,
  type JsonImportMode,
  type JsonImportResult,
  type LayoutDensity,
  type LibraryImportResult,
  type OrphanAlign,
  type ReorderDirection,
  type RuneAccent,
  type SavedSkill,
  type Section,
  type SectionOrphanAlign,
  type SectionPatch,
  type SheetMetaPatch,
  type SheetPage,
  type SheetTheme,
  type Skill,
  type SkillPatch,
  type StatItem,
  type StatPatch,
  type StatsPlacement,
  type ThemeVersion,
} from '../types/sheet';

const STORAGE_KEY = 'jdr-skill-sheet-builder-v1';

const VALID_THEMES: readonly SheetTheme[] = [
  'grimoire',
  'scroll',
  'system',
  'comic',
  'custom',
];
const VALID_DENSITIES: readonly LayoutDensity[] = [
  'comfortable',
  'compact',
  'ultra-compact',
];
const VALID_STATS_PLACEMENTS: readonly StatsPlacement[] = [
  'left',
  'right',
  'bottom',
];
const VALID_COLUMN_TARGETS: readonly ColumnTarget[] = ['left', 'right', 'auto'];
const VALID_COLUMNS_COUNTS: readonly ColumnsCount[] = [1, 2, 3, 4];
const VALID_RUNE_ACCENTS: readonly RuneAccent[] = [
  'cyan',
  'violet',
  'gold',
  'crimson',
  'emerald',
];
const VALID_FIT_MODES: readonly BackgroundFitMode[] = [
  'cover',
  'stretch',
  'contain',
];
const VALID_VEIL_TONES: readonly ContrastVeilTone[] = ['light', 'dark'];
const VALID_THEME_VERSIONS: readonly ThemeVersion[] = ['v1', 'v2'];
const VALID_ORPHAN_ALIGNS: readonly OrphanAlign[] = ['center', 'left'];
const VALID_SECTION_ORPHAN_ALIGNS: readonly SectionOrphanAlign[] = [
  'inherit',
  'center',
  'left',
];

function normalizeOptionalScale(scale: number | undefined): number | undefined {
  if (scale === undefined) return undefined;
  const clamped = clampFontScale(scale);
  return Math.abs(clamped - 1) < 0.001 ? undefined : clamped;
}

function generateId(prefix: string): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${randomPart}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOneOf<T extends string | number>(
  value: unknown,
  allowed: readonly T[]
): value is T {
  return allowed.includes(value as T);
}

function reorderList<T>(
  list: readonly T[],
  fromIndex: number,
  toIndex: number
): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= list.length ||
    toIndex < 0 ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return [...list];
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined) {
    return [...list];
  }
  next.splice(toIndex, 0, moved);
  return next;
}

function getDirectionalTargetIndex(
  currentIndex: number,
  direction: ReorderDirection,
  length: number
): number {
  if (currentIndex < 0) return -1;
  const target = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
  if (target < 0 || target >= length) return -1;
  return target;
}

function cloneSheetWithNewIds(source: CharacterSheet): CharacterSheet {
  const baseName = source.characterName?.trim() || source.sheetTitle.trim();
  return {
    ...source,
    id: generateId('sheet'),
    characterName: `${baseName} (Copie)`,
    customThemeConfig: source.customThemeConfig
      ? {
          ...source.customThemeConfig,
          padding: { ...source.customThemeConfig.padding },
        }
      : undefined,
    ...(source.pages
      ? {
          pages: source.pages.map((page) => ({
            ...page,
            id: generateId('page'),
          })),
        }
      : {}),
    stats: source.stats.map((stat) => ({
      ...stat,
      id: generateId('stat'),
    })),
    sections: source.sections.map((section) => ({
      ...section,
      id: generateId('sec'),
      skills: section.skills.map((skill) => ({
        ...skill,
        id: generateId('skill'),
      })),
    })),
  };
}

function parseCustomThemeConfig(
  raw: unknown
): CustomThemeConfig | undefined {
  if (!isRecord(raw)) return undefined;
  const rawPadding = isRecord(raw.padding) ? raw.padding : {};
  const toNumber = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;

  return {
    padding: {
      top: toNumber(rawPadding.top, DEFAULT_CUSTOM_THEME_CONFIG.padding.top),
      right: toNumber(
        rawPadding.right,
        DEFAULT_CUSTOM_THEME_CONFIG.padding.right
      ),
      bottom: toNumber(
        rawPadding.bottom,
        DEFAULT_CUSTOM_THEME_CONFIG.padding.bottom
      ),
      left: toNumber(rawPadding.left, DEFAULT_CUSTOM_THEME_CONFIG.padding.left),
    },
    brightness: toNumber(
      raw.brightness,
      DEFAULT_CUSTOM_THEME_CONFIG.brightness
    ),
    opacity: toNumber(raw.opacity, DEFAULT_CUSTOM_THEME_CONFIG.opacity),
    fitMode: isOneOf(raw.fitMode, VALID_FIT_MODES)
      ? raw.fitMode
      : DEFAULT_CUSTOM_THEME_CONFIG.fitMode,
    overlayOpacity: toNumber(
      raw.overlayOpacity,
      DEFAULT_CUSTOM_THEME_CONFIG.overlayOpacity ?? 20
    ),
    overlayTone: isOneOf(raw.overlayTone, VALID_VEIL_TONES)
      ? raw.overlayTone
      : (DEFAULT_CUSTOM_THEME_CONFIG.overlayTone ?? 'light'),
  };
}

export function validateCharacterSheetJson(raw: unknown): JsonImportResult {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      return {
        ok: false,
        error: 'JSON invalide : impossible de parser le fichier.',
      };
    }
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      error: 'Format invalide : la racine du JSON doit être un objet.',
    };
  }

  if (typeof parsed.sheetTitle !== 'string') {
    return {
      ok: false,
      error: 'Champ manquant ou invalide : "sheetTitle" doit être une chaîne.',
    };
  }

  if (!isOneOf(parsed.theme, VALID_THEMES)) {
    return {
      ok: false,
      error:
        'Champ invalide : "theme" doit être "grimoire", "scroll", "system", "comic" ou "custom".',
    };
  }

  if (!isOneOf(parsed.layoutDensity, VALID_DENSITIES)) {
    return {
      ok: false,
      error:
        'Champ invalide : "layoutDensity" doit être "comfortable", "compact" ou "ultra-compact".',
    };
  }

  if (!isOneOf(parsed.statsPlacement, VALID_STATS_PLACEMENTS)) {
    return {
      ok: false,
      error:
        'Champ invalide : "statsPlacement" doit être "left", "right" ou "bottom".',
    };
  }

  if (typeof parsed.statsTitle !== 'string') {
    return {
      ok: false,
      error: 'Champ manquant ou invalide : "statsTitle" doit être une chaîne.',
    };
  }

  if (!Array.isArray(parsed.stats)) {
    return {
      ok: false,
      error: 'Champ manquant ou invalide : "stats" doit être un tableau.',
    };
  }

  if (!Array.isArray(parsed.sections)) {
    return {
      ok: false,
      error: 'Champ manquant ou invalide : "sections" doit être un tableau.',
    };
  }

  const stats: StatItem[] = [];
  for (let i = 0; i < parsed.stats.length; i += 1) {
    const item = parsed.stats[i];
    if (
      !isRecord(item) ||
      typeof item.label !== 'string' ||
      typeof item.value !== 'string'
    ) {
      return {
        ok: false,
        error: `Statistique #${i + 1} invalide : "label" et "value" doivent être des chaînes.`,
      };
    }
    stats.push({
      id:
        typeof item.id === 'string' && item.id.trim().length > 0
          ? item.id
          : generateId('stat'),
      label: item.label,
      value: item.value,
    });
  }

  const sections: Section[] = [];
  for (let sIdx = 0; sIdx < parsed.sections.length; sIdx += 1) {
    const rawSection = parsed.sections[sIdx];
    if (
      !isRecord(rawSection) ||
      typeof rawSection.title !== 'string' ||
      !isOneOf(rawSection.columnTarget, VALID_COLUMN_TARGETS) ||
      !isOneOf(rawSection.columnsCount, VALID_COLUMNS_COUNTS) ||
      !Array.isArray(rawSection.skills)
    ) {
      return {
        ok: false,
        error: `Section #${sIdx + 1} invalide : vérifiez "title", "columnTarget", "columnsCount" et "skills".`,
      };
    }

    const skills: Skill[] = [];
    for (let kIdx = 0; kIdx < rawSection.skills.length; kIdx += 1) {
      const rawSkill = rawSection.skills[kIdx];
      if (
        !isRecord(rawSkill) ||
        typeof rawSkill.name !== 'string' ||
        typeof rawSkill.description !== 'string' ||
        (rawSkill.iconDataUrl !== null &&
          typeof rawSkill.iconDataUrl !== 'string')
      ) {
        return {
          ok: false,
          error: `Compétence #${kIdx + 1} de la section "${rawSection.title}" invalide.`,
        };
      }

      skills.push({
        id:
          typeof rawSkill.id === 'string' && rawSkill.id.trim().length > 0
            ? rawSkill.id
            : generateId('skill'),
        name: rawSkill.name,
        ...(typeof rawSkill.shortDescription === 'string' &&
        rawSkill.shortDescription.trim().length > 0
          ? { shortDescription: rawSkill.shortDescription }
          : {}),
        description: rawSkill.description,
        iconDataUrl: rawSkill.iconDataUrl,
        ...(typeof rawSkill.isFeatured === 'boolean'
          ? { isFeatured: rawSkill.isFeatured }
          : {}),
        ...(typeof rawSkill.isCompact === 'boolean'
          ? { isCompact: rawSkill.isCompact }
          : {}),
        ...(typeof rawSkill.fontScale === 'number' &&
        Number.isFinite(rawSkill.fontScale)
          ? { fontScale: clampFontScale(rawSkill.fontScale) }
          : {}),
        ...(typeof rawSkill.titleFontScale === 'number' &&
        Number.isFinite(rawSkill.titleFontScale)
          ? { titleFontScale: clampFontScale(rawSkill.titleFontScale) }
          : {}),
        ...(typeof rawSkill.descFontScale === 'number' &&
        Number.isFinite(rawSkill.descFontScale)
          ? { descFontScale: clampFontScale(rawSkill.descFontScale) }
          : {}),
      });
    }

    sections.push({
      id:
        typeof rawSection.id === 'string' && rawSection.id.trim().length > 0
          ? rawSection.id
          : generateId('sec'),
      title: rawSection.title,
      columnTarget: rawSection.columnTarget,
      columnsCount: rawSection.columnsCount,
      skills,
      ...(typeof rawSection.pageIndex === 'number' &&
      Number.isInteger(rawSection.pageIndex) &&
      rawSection.pageIndex >= 0
        ? { pageIndex: rawSection.pageIndex }
        : {}),
      ...(typeof rawSection.fontScale === 'number' &&
      Number.isFinite(rawSection.fontScale)
        ? { fontScale: clampFontScale(rawSection.fontScale) }
        : {}),
      ...(typeof rawSection.titleFontScale === 'number' &&
      Number.isFinite(rawSection.titleFontScale)
        ? { titleFontScale: clampFontScale(rawSection.titleFontScale) }
        : {}),
      ...(typeof rawSection.descFontScale === 'number' &&
      Number.isFinite(rawSection.descFontScale)
        ? { descFontScale: clampFontScale(rawSection.descFontScale) }
        : {}),
      ...(isOneOf(rawSection.orphanAlign, VALID_SECTION_ORPHAN_ALIGNS)
        ? { orphanAlign: rawSection.orphanAlign }
        : {}),
    });
  }

  let parsedPages: SheetPage[] | undefined;
  if (Array.isArray(parsed.pages) && parsed.pages.length > 0) {
    const validPages: SheetPage[] = [];
    for (const rawPage of parsed.pages) {
      if (isRecord(rawPage)) {
        validPages.push({
          id:
            typeof rawPage.id === 'string' && rawPage.id.trim().length > 0
              ? rawPage.id
              : generateId('page'),
          ...(typeof rawPage.title === 'string' && rawPage.title.trim().length > 0
            ? { title: rawPage.title }
            : {}),
        });
      }
    }
    if (validPages.length > 0) {
      parsedPages = validPages;
    }
  }

  const sheet: CharacterSheet = {
    id:
      typeof parsed.id === 'string' && parsed.id.trim().length > 0
        ? parsed.id
        : generateId('sheet'),
    sheetTitle: parsed.sheetTitle,
    theme: parsed.theme,
    layoutDensity: parsed.layoutDensity,
    statsPlacement: parsed.statsPlacement,
    statsTitle: parsed.statsTitle,
    stats,
    sections,
    ...(parsedPages ? { pages: parsedPages } : {}),
    ...(typeof parsed.statsPageIndex === 'number' &&
    Number.isInteger(parsed.statsPageIndex) &&
    parsed.statsPageIndex >= 0
      ? { statsPageIndex: parsed.statsPageIndex }
      : {}),
    ...(typeof parsed.compactSkillMode === 'boolean'
      ? { compactSkillMode: parsed.compactSkillMode }
      : {}),
    ...(typeof parsed.showShortDescription === 'boolean'
      ? { showShortDescription: parsed.showShortDescription }
      : {}),
    ...(typeof parsed.customBackgroundUrl === 'string'
      ? { customBackgroundUrl: parsed.customBackgroundUrl }
      : {}),
    ...(typeof parsed.characterName === 'string'
      ? { characterName: parsed.characterName }
      : {}),
    ...(typeof parsed.themeId === 'string' ? { themeId: parsed.themeId } : {}),
    ...(isOneOf(parsed.themeVersion, VALID_THEME_VERSIONS)
      ? { themeVersion: parsed.themeVersion }
      : {}),
    ...(isOneOf(parsed.runeAccent, VALID_RUNE_ACCENTS)
      ? { runeAccent: parsed.runeAccent }
      : {}),
    ...(parseCustomThemeConfig(parsed.customThemeConfig)
      ? { customThemeConfig: parseCustomThemeConfig(parsed.customThemeConfig) }
      : {}),
    ...(typeof parsed.skillFontScale === 'number' &&
    Number.isFinite(parsed.skillFontScale)
      ? { skillFontScale: clampFontScale(parsed.skillFontScale) }
      : {}),
    ...(typeof parsed.skillTitleFontScale === 'number' &&
    Number.isFinite(parsed.skillTitleFontScale)
      ? { skillTitleFontScale: clampFontScale(parsed.skillTitleFontScale) }
      : {}),
    ...(typeof parsed.skillDescFontScale === 'number' &&
    Number.isFinite(parsed.skillDescFontScale)
      ? { skillDescFontScale: clampFontScale(parsed.skillDescFontScale) }
      : {}),
    ...(isOneOf(parsed.orphanAlign, VALID_ORPHAN_ALIGNS)
      ? { orphanAlign: parsed.orphanAlign }
      : {}),
    ...(isOneOf(parsed.statsOrphanAlign, VALID_ORPHAN_ALIGNS)
      ? { statsOrphanAlign: parsed.statsOrphanAlign }
      : {}),
  };

  return { ok: true, sheet };
}

export function validateSavedSkillsJson(raw: unknown): LibraryImportResult {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      return {
        ok: false,
        error: 'JSON invalide : impossible de parser la bibliothèque.',
      };
    }
  }

  let items: unknown;
  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (isRecord(parsed) && Array.isArray(parsed.savedSkills)) {
    items = parsed.savedSkills;
  } else {
    return {
      ok: false,
      error:
        'Format de bibliothèque invalide : un tableau "savedSkills" est attendu.',
    };
  }

  const savedSkills: SavedSkill[] = [];
  for (let i = 0; i < (items as unknown[]).length; i += 1) {
    const item = (items as unknown[])[i];
    if (
      !isRecord(item) ||
      typeof item.name !== 'string' ||
      typeof item.description !== 'string' ||
      (item.iconDataUrl !== null && typeof item.iconDataUrl !== 'string')
    ) {
      return {
        ok: false,
        error: `Compétence sauvegardée #${i + 1} invalide dans la bibliothèque.`,
      };
    }

    const tags = Array.isArray(item.tags)
      ? item.tags.filter((tag): tag is string => typeof tag === 'string')
      : undefined;

    savedSkills.push({
      id:
        typeof item.id === 'string' && item.id.trim().length > 0
          ? item.id
          : generateId('lib'),
      name: item.name,
      description: item.description,
      iconDataUrl: item.iconDataUrl,
      ...(tags && tags.length > 0 ? { tags } : {}),
      savedAt:
        typeof item.savedAt === 'string' && item.savedAt.trim().length > 0
          ? item.savedAt
          : new Date().toISOString(),
    });
  }

  return { ok: true, savedSkills };
}

export interface CreateSheetInput {
  characterName?: string;
  sheetTitle?: string;
  theme?: SheetTheme;
}

export interface SheetStoreState {
  sheets: CharacterSheet[];
  activeSheetId: string;
  savedSkills: SavedSkill[];
}

export interface SheetStoreActions {
  // Multi-fiches
  selectSheet: (sheetId: string) => void;
  createSheet: (input?: CreateSheetInput) => string;
  duplicateSheet: (sheetId: string) => string | null;
  deleteSheet: (sheetId: string) => void;
  mergeExternalSheets: (
    incoming: CharacterSheet[],
    options?: { overwriteExisting?: boolean; selectFirstAdded?: boolean }
  ) => number;

  // Bibliothèque de compétences réutilisables
  saveSkillToLibrary: (
    skill: Pick<Skill, 'name' | 'description' | 'iconDataUrl'>,
    tags?: string[]
  ) => SavedSkill;
  deleteSavedSkill: (savedSkillId: string) => void;
  insertSavedSkillIntoSection: (
    sectionId: string,
    savedSkillId: string
  ) => string | null;
  mergeSavedSkills: (incoming: SavedSkill[]) => number;

  // Métadonnées & Thème de la fiche active
  updateSheetMeta: (patch: SheetMetaPatch) => void;
  setSheetTitle: (sheetTitle: string) => void;
  setTheme: (theme: SheetTheme, themeId?: string) => void;
  setThemeVersion: (version: ThemeVersion) => void;
  setCompactSkillMode: (enabled: boolean) => void;
  setAllSkillsCompact: (enabled: boolean) => void;
  toggleSkillCompact: (
    sectionId: string,
    skillId: string,
    value?: boolean
  ) => void;
  setShowShortDescription: (show: boolean) => void;
  setLayoutDensity: (density: LayoutDensity) => void;
  setStatsPlacement: (placement: StatsPlacement) => void;
  setStatsTitle: (statsTitle: string) => void;
  setRuneAccent: (accent: RuneAccent) => void;
  setCustomBackgroundUrl: (url: string | undefined) => void;
  updateCustomThemeConfig: (patch: Partial<CustomThemeConfig>) => void;
  setSheetOrphanAlign: (align: OrphanAlign) => void;
  setStatsOrphanAlign: (align: OrphanAlign) => void;
  setSectionOrphanAlign: (sectionId: string, align: SectionOrphanAlign) => void;
  setSheetSkillFontScale: (scale: number | undefined) => void;
  setSheetSkillTitleFontScale: (scale: number | undefined) => void;
  setSheetSkillDescFontScale: (scale: number | undefined) => void;
  setSectionFontScale: (sectionId: string, scale: number | undefined) => void;
  setSectionTitleFontScale: (
    sectionId: string,
    scale: number | undefined
  ) => void;
  setSectionDescFontScale: (
    sectionId: string,
    scale: number | undefined
  ) => void;
  setSkillFontScale: (
    sectionId: string,
    skillId: string,
    scale: number | undefined
  ) => void;
  setSkillTitleFontScale: (
    sectionId: string,
    skillId: string,
    scale: number | undefined
  ) => void;
  setSkillDescFontScale: (
    sectionId: string,
    skillId: string,
    scale: number | undefined
  ) => void;
  stepSkillFontScale: (
    sectionId: string,
    skillId: string,
    delta: number
  ) => void;
  stepSkillTitleFontScale: (
    sectionId: string,
    skillId: string,
    delta: number
  ) => void;
  stepSkillDescFontScale: (
    sectionId: string,
    skillId: string,
    delta: number
  ) => void;

  // Multi-pages (Grimoire / Parchemin / Custom)
  addPage: (count?: 1 | 2) => number;
  removePage: (pageIndex: number) => void;
  renamePage: (pageIndex: number, title: string) => void;
  reorderPages: (fromIndex: number, toIndex: number) => void;
  moveSectionToPage: (sectionId: string, pageIndex: number | undefined) => void;
  setStatsPageIndex: (pageIndex: number | undefined) => void;

  // Sections (CRUD + réordonnancement)
  addSection: (section?: Partial<Omit<Section, 'id' | 'skills'>>) => string;
  updateSection: (sectionId: string, patch: SectionPatch) => void;
  deleteSection: (sectionId: string) => void;
  reorderSection: (sectionId: string, direction: ReorderDirection) => void;
  moveSectionToIndex: (fromIndex: number, toIndex: number) => void;

  // Compétences (CRUD + réordonnancement)
  addSkill: (
    sectionId: string,
    skill?: Partial<Omit<Skill, 'id'>>
  ) => string | null;
  updateSkill: (
    sectionId: string,
    skillId: string,
    patch: SkillPatch
  ) => void;
  duplicateSkill: (sectionId: string, skillId: string) => string | null;
  deleteSkill: (sectionId: string, skillId: string) => void;
  reorderSkill: (
    sectionId: string,
    skillId: string,
    direction: ReorderDirection
  ) => void;
  moveSkillToIndex: (
    sectionId: string,
    fromIndex: number,
    toIndex: number
  ) => void;
  moveSkillToSection: (
    fromSectionId: string,
    toSectionId: string,
    skillId: string,
    targetIndex?: number
  ) => void;

  // Statistiques (CRUD + réordonnancement)
  addStat: (stat?: Partial<Omit<StatItem, 'id'>>) => string;
  updateStat: (statId: string, patch: StatPatch) => void;
  deleteStat: (statId: string) => void;
  reorderStat: (statId: string, direction: ReorderDirection) => void;
  moveStatToIndex: (fromIndex: number, toIndex: number) => void;

  // Import JSON & Réinitialisation
  loadSheetFromJson: (raw: unknown, mode?: JsonImportMode) => JsonImportResult;
  resetActiveSheet: () => void;
  resetAllSheets: () => void;
}

export type SheetStore = SheetStoreState & SheetStoreActions;

function mapActiveSheet(
  state: SheetStoreState,
  updater: (sheet: CharacterSheet) => CharacterSheet
): Pick<SheetStoreState, 'sheets'> {
  const hasActive = state.sheets.some((s) => s.id === state.activeSheetId);
  const targetId = hasActive ? state.activeSheetId : state.sheets[0]?.id;

  return {
    sheets: state.sheets.map((sheet) =>
      sheet.id === targetId ? updater(sheet) : sheet
    ),
  };
}

function createInitialDemoSheets(): CharacterSheet[] {
  return [createDemoSheet()];
}

const initialDemoSheets = createInitialDemoSheets();

export const useSheetStore = create<SheetStore>()(
  persist(
    (set, get) => ({
      sheets: initialDemoSheets,
      activeSheetId: initialDemoSheets[0].id,
      savedSkills: [],

      // ─── Multi-fiches ───────────────────────────────────────────────────────
      selectSheet: (sheetId) => {
        set((state) => {
          const exists = state.sheets.some((s) => s.id === sheetId);
          return exists ? { activeSheetId: sheetId } : state;
        });
      },

      createSheet: (input) => {
        const newId = generateId('sheet');
        const newSheet = createBlankSheet({
          id: newId,
          characterName: input?.characterName,
          sheetTitle: input?.sheetTitle,
          theme: input?.theme,
          generateId,
        });

        set((state) => ({
          sheets: [...state.sheets, newSheet],
          activeSheetId: newId,
        }));

        return newId;
      },

      duplicateSheet: (sheetId) => {
        const source = get().sheets.find((s) => s.id === sheetId);
        if (!source) return null;

        const copy = cloneSheetWithNewIds(source);
        set((state) => {
          const sourceIndex = state.sheets.findIndex((s) => s.id === sheetId);
          const nextSheets = [...state.sheets];
          if (sourceIndex >= 0) {
            nextSheets.splice(sourceIndex + 1, 0, copy);
          } else {
            nextSheets.push(copy);
          }
          return {
            sheets: nextSheets,
            activeSheetId: copy.id,
          };
        });

        return copy.id;
      },

      deleteSheet: (sheetId) => {
        set((state) => {
          const index = state.sheets.findIndex((s) => s.id === sheetId);
          if (index < 0) return state;

          const remaining = state.sheets.filter((s) => s.id !== sheetId);
          if (remaining.length === 0) {
            const fallback = createBlankSheet({
              id: generateId('sheet'),
              generateId,
            });
            return {
              sheets: [fallback],
              activeSheetId: fallback.id,
            };
          }

          if (state.activeSheetId !== sheetId) {
            return { sheets: remaining };
          }

          const nextActive =
            remaining[Math.min(index, remaining.length - 1)] ?? remaining[0];
          return {
            sheets: remaining,
            activeSheetId: nextActive.id,
          };
        });
      },

      mergeExternalSheets: (incoming, options) => {
        if (incoming.length === 0) return 0;

        const overwriteExisting = options?.overwriteExisting ?? false;
        const selectFirstAdded = options?.selectFirstAdded ?? false;
        let touchedCount = 0;
        let firstAddedId: string | null = null;

        set((state) => {
          const nextSheets = [...state.sheets];

          for (const candidate of incoming) {
            const existingIndex = nextSheets.findIndex(
              (s) => s.id === candidate.id
            );

            if (existingIndex >= 0) {
              if (overwriteExisting) {
                nextSheets[existingIndex] = candidate;
                touchedCount += 1;
              }
            } else {
              nextSheets.push(candidate);
              if (!firstAddedId) {
                firstAddedId = candidate.id;
              }
              touchedCount += 1;
            }
          }

          if (touchedCount === 0) {
            return state;
          }

          return {
            sheets: nextSheets,
            ...(selectFirstAdded && firstAddedId
              ? { activeSheetId: firstAddedId }
              : {}),
          };
        });

        return touchedCount;
      },

      // ─── Bibliothèque de compétences réutilisables ──────────────────────────
      saveSkillToLibrary: (skill, tags) => {
        const existing = get().savedSkills.find(
          (item) =>
            item.name === skill.name &&
            item.description === skill.description &&
            item.iconDataUrl === skill.iconDataUrl
        );
        if (existing) {
          return existing;
        }

        const entry: SavedSkill = {
          id: generateId('lib'),
          name: skill.name,
          description: skill.description,
          iconDataUrl: skill.iconDataUrl,
          ...(tags && tags.length > 0 ? { tags } : {}),
          savedAt: new Date().toISOString(),
        };

        set((state) => ({
          savedSkills: [entry, ...state.savedSkills],
        }));

        return entry;
      },

      deleteSavedSkill: (savedSkillId) => {
        set((state) => ({
          savedSkills: state.savedSkills.filter(
            (item) => item.id !== savedSkillId
          ),
        }));
      },

      insertSavedSkillIntoSection: (sectionId, savedSkillId) => {
        const saved = get().savedSkills.find(
          (item) => item.id === savedSkillId
        );
        if (!saved) return null;

        return get().addSkill(sectionId, {
          name: saved.name,
          description: saved.description,
          iconDataUrl: saved.iconDataUrl,
        });
      },

      mergeSavedSkills: (incoming) => {
        if (incoming.length === 0) return 0;
        let added = 0;

        set((state) => {
          const next = [...state.savedSkills];
          for (const candidate of incoming) {
            const exists = next.some(
              (item) =>
                item.id === candidate.id ||
                (item.name === candidate.name &&
                  item.description === candidate.description &&
                  item.iconDataUrl === candidate.iconDataUrl)
            );
            if (!exists) {
              next.push(candidate);
              added += 1;
            }
          }
          return added > 0 ? { savedSkills: next } : state;
        });

        return added;
      },

      // ─── Métadonnées & Thème ────────────────────────────────────────────────
      updateSheetMeta: (patch) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            ...patch,
          }))
        );
      },

      setSheetTitle: (sheetTitle) => {
        get().updateSheetMeta({ sheetTitle });
      },

      setTheme: (theme, themeId) => {
        const resolvedThemeId =
          themeId ??
          (theme === 'scroll'
            ? 'procedural-scroll'
            : theme === 'system'
              ? 'procedural-system'
              : theme === 'comic'
                ? 'procedural-comic'
                : theme === 'custom'
                  ? 'asset-custom'
                  : 'procedural-grimoire');

        const active = selectActiveSheet(get());
        const shouldSetCyanDefault =
          theme === 'system' && active.theme !== 'system';
        const shouldSetCrimsonDefault =
          theme === 'comic' && active.theme !== 'comic';

        get().updateSheetMeta({
          theme,
          themeId: resolvedThemeId,
          ...(shouldSetCyanDefault
            ? { runeAccent: 'cyan' }
            : shouldSetCrimsonDefault
              ? { runeAccent: 'crimson' }
              : {}),
        });
      },

      setThemeVersion: (themeVersion) => {
        get().updateSheetMeta({ themeVersion });
      },

      setCompactSkillMode: (compactSkillMode) => {
        get().setAllSkillsCompact(compactSkillMode);
      },

      setAllSkillsCompact: (enabled) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            compactSkillMode: enabled,
            sections: sheet.sections.map((section) => ({
              ...section,
              skills: section.skills.map((skill) => ({
                ...skill,
                isCompact: enabled,
              })),
            })),
          }))
        );
      },

      toggleSkillCompact: (sectionId, skillId, value) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            sections: sheet.sections.map((section) =>
              section.id === sectionId
                ? {
                    ...section,
                    skills: section.skills.map((skill) => {
                      if (skill.id !== skillId) return skill;
                      const current = resolveSkillCompact(skill, sheet);
                      return {
                        ...skill,
                        isCompact: value !== undefined ? value : !current,
                      };
                    }),
                  }
                : section
            ),
          }))
        );
      },

      setShowShortDescription: (showShortDescription) => {
        get().updateSheetMeta({ showShortDescription });
      },

      setLayoutDensity: (layoutDensity) => {
        get().updateSheetMeta({ layoutDensity });
      },

      setStatsPlacement: (statsPlacement) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => {
            if (!isDoublePageTheme(sheet) || statsPlacement === 'bottom') {
              return { ...sheet, statsPlacement };
            }
            const pages = getSheetPages(sheet);
            const currentIdx = resolveStatsPageIndex(sheet, pages.length);
            const spreadBase = Math.floor(currentIdx / 2) * 2;
            const targetIdx =
              statsPlacement === 'right'
                ? Math.min(spreadBase + 1, pages.length - 1)
                : spreadBase;
            return {
              ...sheet,
              statsPlacement,
              ...(sheet.statsPageIndex !== undefined || spreadBase > 0
                ? { statsPageIndex: targetIdx }
                : {}),
            };
          })
        );
      },

      setStatsTitle: (statsTitle) => {
        get().updateSheetMeta({ statsTitle });
      },

      setRuneAccent: (runeAccent) => {
        get().updateSheetMeta({ runeAccent });
      },

      setCustomBackgroundUrl: (customBackgroundUrl) => {
        get().updateSheetMeta({ customBackgroundUrl });
      },

      updateCustomThemeConfig: (patch) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => {
            const current =
              sheet.customThemeConfig ?? DEFAULT_CUSTOM_THEME_CONFIG;
            return {
              ...sheet,
              customThemeConfig: {
                ...current,
                ...patch,
                padding: patch.padding
                  ? { ...current.padding, ...patch.padding }
                  : { ...current.padding },
              },
            };
          })
        );
      },

      setSheetOrphanAlign: (orphanAlign) => {
        get().updateSheetMeta({ orphanAlign });
      },

      setStatsOrphanAlign: (statsOrphanAlign) => {
        get().updateSheetMeta({ statsOrphanAlign });
      },

      setSectionOrphanAlign: (sectionId, orphanAlign) => {
        get().updateSection(sectionId, {
          orphanAlign: orphanAlign === 'inherit' ? undefined : orphanAlign,
        });
      },

      setSheetSkillFontScale: (scale) => {
        get().updateSheetMeta({
          skillFontScale: normalizeOptionalScale(scale),
        });
      },

      setSheetSkillTitleFontScale: (scale) => {
        const active = selectActiveSheet(get());
        const normalized = normalizeOptionalScale(scale);
        if (active.skillFontScale !== undefined) {
          get().updateSheetMeta({
            skillTitleFontScale: normalized,
            skillDescFontScale:
              active.skillDescFontScale ?? active.skillFontScale,
            skillFontScale: undefined,
          });
          return;
        }
        get().updateSheetMeta({ skillTitleFontScale: normalized });
      },

      setSheetSkillDescFontScale: (scale) => {
        const active = selectActiveSheet(get());
        const normalized = normalizeOptionalScale(scale);
        if (active.skillFontScale !== undefined) {
          get().updateSheetMeta({
            skillTitleFontScale:
              active.skillTitleFontScale ?? active.skillFontScale,
            skillDescFontScale: normalized,
            skillFontScale: undefined,
          });
          return;
        }
        get().updateSheetMeta({ skillDescFontScale: normalized });
      },

      setSectionFontScale: (sectionId, scale) => {
        get().updateSection(sectionId, {
          fontScale: normalizeOptionalScale(scale),
        });
      },

      setSectionTitleFontScale: (sectionId, scale) => {
        const active = selectActiveSheet(get());
        const section = active.sections.find((s) => s.id === sectionId);
        if (!section) return;
        const normalized = normalizeOptionalScale(scale);
        if (section.fontScale !== undefined) {
          get().updateSection(sectionId, {
            titleFontScale: normalized,
            descFontScale: section.descFontScale ?? section.fontScale,
            fontScale: undefined,
          });
          return;
        }
        get().updateSection(sectionId, { titleFontScale: normalized });
      },

      setSectionDescFontScale: (sectionId, scale) => {
        const active = selectActiveSheet(get());
        const section = active.sections.find((s) => s.id === sectionId);
        if (!section) return;
        const normalized = normalizeOptionalScale(scale);
        if (section.fontScale !== undefined) {
          get().updateSection(sectionId, {
            titleFontScale: section.titleFontScale ?? section.fontScale,
            descFontScale: normalized,
            fontScale: undefined,
          });
          return;
        }
        get().updateSection(sectionId, { descFontScale: normalized });
      },

      setSkillFontScale: (sectionId, skillId, scale) => {
        get().updateSkill(sectionId, skillId, {
          fontScale: normalizeOptionalScale(scale),
        });
      },

      setSkillTitleFontScale: (sectionId, skillId, scale) => {
        const active = selectActiveSheet(get());
        const section = active.sections.find((s) => s.id === sectionId);
        const skill = section?.skills.find((k) => k.id === skillId);
        if (!skill) return;
        const normalized = normalizeOptionalScale(scale);
        if (skill.fontScale !== undefined) {
          get().updateSkill(sectionId, skillId, {
            titleFontScale: normalized,
            descFontScale: skill.descFontScale ?? skill.fontScale,
            fontScale: undefined,
          });
          return;
        }
        get().updateSkill(sectionId, skillId, { titleFontScale: normalized });
      },

      setSkillDescFontScale: (sectionId, skillId, scale) => {
        const active = selectActiveSheet(get());
        const section = active.sections.find((s) => s.id === sectionId);
        const skill = section?.skills.find((k) => k.id === skillId);
        if (!skill) return;
        const normalized = normalizeOptionalScale(scale);
        if (skill.fontScale !== undefined) {
          get().updateSkill(sectionId, skillId, {
            titleFontScale: skill.titleFontScale ?? skill.fontScale,
            descFontScale: normalized,
            fontScale: undefined,
          });
          return;
        }
        get().updateSkill(sectionId, skillId, { descFontScale: normalized });
      },

      stepSkillFontScale: (sectionId, skillId, delta) => {
        const activeSheet = selectActiveSheet(get());
        const section = activeSheet.sections.find((s) => s.id === sectionId);
        const skill = section?.skills.find((k) => k.id === skillId);
        if (!skill) return;
        const nextScale = clampFontScale((skill.fontScale ?? 1) + delta);
        get().setSkillFontScale(sectionId, skillId, nextScale);
      },

      stepSkillTitleFontScale: (sectionId, skillId, delta) => {
        const activeSheet = selectActiveSheet(get());
        const section = activeSheet.sections.find((s) => s.id === sectionId);
        const skill = section?.skills.find((k) => k.id === skillId);
        if (!skill) return;
        const current = skill.titleFontScale ?? skill.fontScale ?? 1;
        const nextScale = clampFontScale(current + delta);
        get().setSkillTitleFontScale(sectionId, skillId, nextScale);
      },

      stepSkillDescFontScale: (sectionId, skillId, delta) => {
        const activeSheet = selectActiveSheet(get());
        const section = activeSheet.sections.find((s) => s.id === sectionId);
        const skill = section?.skills.find((k) => k.id === skillId);
        if (!skill) return;
        const current = skill.descFontScale ?? skill.fontScale ?? 1;
        const nextScale = clampFontScale(current + delta);
        get().setSkillDescFontScale(sectionId, skillId, nextScale);
      },

      // ─── Multi-pages ────────────────────────────────────────────────────────
      addPage: (count = 1) => {
        const activeSheet = selectActiveSheet(get());
        const existingPages = getSheetPages(activeSheet).map((p, idx) => ({
          id: p.id.startsWith('default-page-') ? generateId('page') : p.id,
          ...(p.title !== undefined
            ? { title: p.title }
            : idx < 2 && activeSheet.pages === undefined
              ? {}
              : {}),
        }));
        const firstNewIndex = existingPages.length;
        const added: SheetPage[] = Array.from({ length: count }, () => ({
          id: generateId('page'),
        }));

        get().updateSheetMeta({ pages: [...existingPages, ...added] });
        return firstNewIndex;
      },

      removePage: (pageIndex) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => {
            const pages = getSheetPages(sheet).map((p) => ({
              ...p,
              id: p.id.startsWith('default-page-') ? generateId('page') : p.id,
            }));
            const minCount = getMinPageCountForSheet(sheet);
            if (
              pages.length <= minCount ||
              pageIndex < 0 ||
              pageIndex >= pages.length
            ) {
              return sheet;
            }

            const nextPages = pages.filter((_, idx) => idx !== pageIndex);
            const fallbackTarget = Math.max(0, pageIndex - 1);

            const remapIndex = (idx: number): number => {
              if (idx === pageIndex) return fallbackTarget;
              if (idx > pageIndex) return idx - 1;
              return idx;
            };

            const nextSections = sheet.sections.map((section) => {
              if (section.pageIndex === undefined) {
                if (pageIndex <= 1) {
                  const legacyIdx =
                    section.columnTarget === 'right'
                      ? 1
                      : section.columnTarget === 'left'
                        ? 0
                        : undefined;
                  if (legacyIdx !== undefined && legacyIdx >= pageIndex) {
                    const nextIdx = remapIndex(legacyIdx);
                    return {
                      ...section,
                      pageIndex: nextIdx,
                      columnTarget: nextIdx % 2 === 0 ? ('left' as const) : ('right' as const),
                    };
                  }
                }
                return section;
              }

              const nextIdx = remapIndex(section.pageIndex);
              return {
                ...section,
                pageIndex: nextIdx,
                columnTarget:
                  nextIdx % 2 === 0 ? ('left' as const) : ('right' as const),
              };
            });

            const currentStatsIdx = resolveStatsPageIndex(sheet, pages.length);
            const nextStatsIdx = remapIndex(currentStatsIdx);
            const nextStatsPlacement =
              sheet.statsPlacement === 'bottom' || !isDoublePageTheme(sheet)
                ? sheet.statsPlacement
                : nextStatsIdx % 2 === 0
                  ? ('left' as const)
                  : ('right' as const);

            return {
              ...sheet,
              pages: nextPages,
              sections: nextSections,
              statsPageIndex: nextStatsIdx,
              statsPlacement: nextStatsPlacement,
            };
          })
        );
      },

      renamePage: (pageIndex, title) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => {
            const pages = getSheetPages(sheet).map((p) => ({
              ...p,
              id: p.id.startsWith('default-page-') ? generateId('page') : p.id,
            }));
            if (pageIndex < 0 || pageIndex >= pages.length) return sheet;

            const trimmed = title;
            pages[pageIndex] = {
              id: pages[pageIndex].id,
              ...(trimmed.trim().length > 0 ? { title: trimmed } : {}),
            };
            return { ...sheet, pages };
          })
        );
      },

      reorderPages: (fromIndex, toIndex) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => {
            const pages = getSheetPages(sheet).map((p) => ({
              ...p,
              id: p.id.startsWith('default-page-') ? generateId('page') : p.id,
            }));
            if (
              fromIndex < 0 ||
              fromIndex >= pages.length ||
              toIndex < 0 ||
              toIndex >= pages.length ||
              fromIndex === toIndex
            ) {
              return sheet;
            }

            const indexedPages = pages.map((page, idx) => ({ page, oldIdx: idx }));
            const reordered = reorderList(indexedPages, fromIndex, toIndex);
            const oldToNew = new Map<number, number>();
            reordered.forEach((entry, newIdx) => {
              oldToNew.set(entry.oldIdx, newIdx);
            });

            const nextSections = sheet.sections.map((section) => {
              if (section.pageIndex === undefined) {
                if (section.columnTarget === 'auto') return section;
                const oldIdx = section.columnTarget === 'right' ? 1 : 0;
                const nextIdx = oldToNew.get(oldIdx) ?? oldIdx;
                return {
                  ...section,
                  pageIndex: nextIdx,
                  columnTarget:
                    nextIdx % 2 === 0 ? ('left' as const) : ('right' as const),
                };
              }
              const nextIdx = oldToNew.get(section.pageIndex) ?? section.pageIndex;
              return {
                ...section,
                pageIndex: nextIdx,
                columnTarget:
                  nextIdx % 2 === 0 ? ('left' as const) : ('right' as const),
              };
            });

            const oldStatsIdx = resolveStatsPageIndex(sheet, pages.length);
            const nextStatsIdx = oldToNew.get(oldStatsIdx) ?? oldStatsIdx;
            const nextStatsPlacement =
              sheet.statsPlacement === 'bottom' || !isDoublePageTheme(sheet)
                ? sheet.statsPlacement
                : nextStatsIdx % 2 === 0
                  ? ('left' as const)
                  : ('right' as const);

            return {
              ...sheet,
              pages: reordered.map((entry) => entry.page),
              sections: nextSections,
              statsPageIndex: nextStatsIdx,
              statsPlacement: nextStatsPlacement,
            };
          })
        );
      },

      moveSectionToPage: (sectionId, pageIndex) => {
        if (pageIndex === undefined) {
          get().updateSection(sectionId, {
            pageIndex: undefined,
            columnTarget: 'auto',
          });
          return;
        }
        const safeIdx = Math.max(0, Math.floor(pageIndex));
        get().updateSection(sectionId, {
          pageIndex: safeIdx,
          columnTarget: safeIdx % 2 === 0 ? 'left' : 'right',
        });
      },

      setStatsPageIndex: (pageIndex) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => {
            if (pageIndex === undefined) {
              return { ...sheet, statsPageIndex: undefined };
            }
            const safeIdx = Math.max(0, Math.floor(pageIndex));
            const nextPlacement =
              sheet.statsPlacement === 'bottom' || !isDoublePageTheme(sheet)
                ? sheet.statsPlacement
                : safeIdx % 2 === 0
                  ? ('left' as const)
                  : ('right' as const);
            return {
              ...sheet,
              statsPageIndex: safeIdx,
              statsPlacement: nextPlacement,
            };
          })
        );
      },

      // ─── Sections ───────────────────────────────────────────────────────────
      addSection: (sectionInput) => {
        const newId = generateId('sec');
        const newSection: Section = {
          id: newId,
          title: sectionInput?.title ?? 'Nouvelle section :',
          columnTarget: sectionInput?.columnTarget ?? 'auto',
          columnsCount: sectionInput?.columnsCount ?? 2,
          ...(sectionInput?.pageIndex !== undefined
            ? { pageIndex: sectionInput.pageIndex }
            : {}),
          skills: [],
        };

        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            sections: [...sheet.sections, newSection],
          }))
        );

        return newId;
      },

      updateSection: (sectionId, patch) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            sections: sheet.sections.map((section) =>
              section.id === sectionId ? { ...section, ...patch } : section
            ),
          }))
        );
      },

      deleteSection: (sectionId) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            sections: sheet.sections.filter(
              (section) => section.id !== sectionId
            ),
          }))
        );
      },

      reorderSection: (sectionId, direction) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => {
            const currentIndex = sheet.sections.findIndex(
              (section) => section.id === sectionId
            );
            const targetIndex = getDirectionalTargetIndex(
              currentIndex,
              direction,
              sheet.sections.length
            );
            if (targetIndex < 0) return sheet;
            return {
              ...sheet,
              sections: reorderList(sheet.sections, currentIndex, targetIndex),
            };
          })
        );
      },

      moveSectionToIndex: (fromIndex, toIndex) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            sections: reorderList(sheet.sections, fromIndex, toIndex),
          }))
        );
      },

      // ─── Compétences ────────────────────────────────────────────────────────
      addSkill: (sectionId, skillInput) => {
        const activeSheet = selectActiveSheet(get());
        const targetSection = activeSheet.sections.find(
          (section) => section.id === sectionId
        );
        if (!targetSection) return null;

        const newId = generateId('skill');
        const newSkill: Skill = {
          id: newId,
          name: skillInput?.name ?? 'Nouvelle compétence',
          ...(skillInput?.shortDescription !== undefined
            ? { shortDescription: skillInput.shortDescription }
            : {}),
          description: skillInput?.description ?? 'Description de la compétence.',
          iconDataUrl: skillInput?.iconDataUrl ?? null,
          isCompact:
            skillInput?.isCompact ?? Boolean(activeSheet.compactSkillMode),
          ...(skillInput?.isFeatured !== undefined
            ? { isFeatured: skillInput.isFeatured }
            : {}),
        };

        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            sections: sheet.sections.map((section) =>
              section.id === sectionId
                ? { ...section, skills: [...section.skills, newSkill] }
                : section
            ),
          }))
        );

        return newId;
      },

      updateSkill: (sectionId, skillId, patch) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            sections: sheet.sections.map((section) =>
              section.id === sectionId
                ? {
                    ...section,
                    skills: section.skills.map((skill) =>
                      skill.id === skillId ? { ...skill, ...patch } : skill
                    ),
                  }
                : section
            ),
          }))
        );
      },

      duplicateSkill: (sectionId, skillId) => {
        const activeSheet = selectActiveSheet(get());
        const targetSection = activeSheet.sections.find(
          (section) => section.id === sectionId
        );
        if (!targetSection) return null;

        const sourceIndex = targetSection.skills.findIndex(
          (skill) => skill.id === skillId
        );
        if (sourceIndex < 0) return null;

        const sourceSkill = targetSection.skills[sourceIndex];
        const newId = generateId('skill');
        const copy: Skill = {
          ...sourceSkill,
          id: newId,
          name: `${sourceSkill.name} (Copie)`,
        };

        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            sections: sheet.sections.map((section) => {
              if (section.id !== sectionId) return section;
              const nextSkills = [...section.skills];
              nextSkills.splice(sourceIndex + 1, 0, copy);
              return { ...section, skills: nextSkills };
            }),
          }))
        );

        return newId;
      },

      deleteSkill: (sectionId, skillId) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            sections: sheet.sections.map((section) =>
              section.id === sectionId
                ? {
                    ...section,
                    skills: section.skills.filter(
                      (skill) => skill.id !== skillId
                    ),
                  }
                : section
            ),
          }))
        );
      },

      reorderSkill: (sectionId, skillId, direction) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            sections: sheet.sections.map((section) => {
              if (section.id !== sectionId) return section;
              const currentIndex = section.skills.findIndex(
                (skill) => skill.id === skillId
              );
              const targetIndex = getDirectionalTargetIndex(
                currentIndex,
                direction,
                section.skills.length
              );
              if (targetIndex < 0) return section;
              return {
                ...section,
                skills: reorderList(section.skills, currentIndex, targetIndex),
              };
            }),
          }))
        );
      },

      moveSkillToIndex: (sectionId, fromIndex, toIndex) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            sections: sheet.sections.map((section) =>
              section.id === sectionId
                ? {
                    ...section,
                    skills: reorderList(section.skills, fromIndex, toIndex),
                  }
                : section
            ),
          }))
        );
      },

      moveSkillToSection: (fromSectionId, toSectionId, skillId, targetIndex) => {
        if (fromSectionId === toSectionId) return;

        set((state) =>
          mapActiveSheet(state, (sheet) => {
            const sourceSection = sheet.sections.find(
              (s) => s.id === fromSectionId
            );
            const destinationSection = sheet.sections.find(
              (s) => s.id === toSectionId
            );
            if (!sourceSection || !destinationSection) return sheet;

            const movingSkill = sourceSection.skills.find(
              (k) => k.id === skillId
            );
            if (!movingSkill) return sheet;

            return {
              ...sheet,
              sections: sheet.sections.map((section) => {
                if (section.id === fromSectionId) {
                  return {
                    ...section,
                    skills: section.skills.filter((k) => k.id !== skillId),
                  };
                }
                if (section.id === toSectionId) {
                  const nextSkills = [...section.skills];
                  const insertAt =
                    targetIndex !== undefined
                      ? Math.max(0, Math.min(targetIndex, nextSkills.length))
                      : nextSkills.length;
                  nextSkills.splice(insertAt, 0, movingSkill);
                  return {
                    ...section,
                    skills: nextSkills,
                  };
                }
                return section;
              }),
            };
          })
        );
      },

      // ─── Statistiques ───────────────────────────────────────────────────────
      addStat: (statInput) => {
        const newId = generateId('stat');
        const newStat: StatItem = {
          id: newId,
          label: statInput?.label ?? 'Statistique',
          value: statInput?.value ?? '0',
        };

        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            stats: [...sheet.stats, newStat],
          }))
        );

        return newId;
      },

      updateStat: (statId, patch) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            stats: sheet.stats.map((stat) =>
              stat.id === statId ? { ...stat, ...patch } : stat
            ),
          }))
        );
      },

      deleteStat: (statId) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            stats: sheet.stats.filter((stat) => stat.id !== statId),
          }))
        );
      },

      reorderStat: (statId, direction) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => {
            const currentIndex = sheet.stats.findIndex(
              (stat) => stat.id === statId
            );
            const targetIndex = getDirectionalTargetIndex(
              currentIndex,
              direction,
              sheet.stats.length
            );
            if (targetIndex < 0) return sheet;
            return {
              ...sheet,
              stats: reorderList(sheet.stats, currentIndex, targetIndex),
            };
          })
        );
      },

      moveStatToIndex: (fromIndex, toIndex) => {
        set((state) =>
          mapActiveSheet(state, (sheet) => ({
            ...sheet,
            stats: reorderList(sheet.stats, fromIndex, toIndex),
          }))
        );
      },

      // ─── Import JSON & Réinitialisation ─────────────────────────────────────
      loadSheetFromJson: (raw, mode = 'replace-active') => {
        const result = validateCharacterSheetJson(raw);
        if (!result.ok) {
          return result;
        }

        let importedSheet = result.sheet;

        set((state) => {
          if (mode === 'add-new') {
            const idConflict = state.sheets.some(
              (s) => s.id === importedSheet.id
            );
            if (idConflict) {
              importedSheet = {
                ...importedSheet,
                id: generateId('sheet'),
              };
            }
            return {
              sheets: [...state.sheets, importedSheet],
              activeSheetId: importedSheet.id,
            };
          }

          const hasOtherConflict = state.sheets.some(
            (s) => s.id !== state.activeSheetId && s.id === importedSheet.id
          );
          if (hasOtherConflict) {
            importedSheet = {
              ...importedSheet,
              id: generateId('sheet'),
            };
          }

          const hasActive = state.sheets.some(
            (s) => s.id === state.activeSheetId
          );
          const targetId = hasActive
            ? state.activeSheetId
            : state.sheets[0]?.id;

          return {
            sheets: state.sheets.map((s) =>
              s.id === targetId ? importedSheet : s
            ),
            activeSheetId: importedSheet.id,
          };
        });

        return { ok: true, sheet: importedSheet };
      },

      resetActiveSheet: () => {
        set((state) => {
          const activeId = state.activeSheetId;
          const freshDemo = createDemoSheet(activeId);
          return {
            sheets: state.sheets.map((sheet) =>
              sheet.id === activeId ? freshDemo : sheet
            ),
          };
        });
      },

      resetAllSheets: () => {
        const freshDemos = createInitialDemoSheets();
        set({
          sheets: freshDemos,
          activeSheetId: freshDemos[0].id,
        });
      },
    }),
    {
      name: STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        sheets: state.sheets,
        activeSheetId: state.activeSheetId,
        savedSkills: state.savedSkills,
      }),
      merge: (persistedState, currentState) => {
        if (!isRecord(persistedState)) {
          return currentState;
        }

        const persistedSheets = Array.isArray(persistedState.sheets)
          ? (persistedState.sheets as CharacterSheet[])
          : [];

        const persistedSavedSkills = Array.isArray(persistedState.savedSkills)
          ? (persistedState.savedSkills as SavedSkill[])
          : currentState.savedSkills;

        if (persistedSheets.length === 0) {
          return {
            ...currentState,
            savedSkills: persistedSavedSkills,
          };
        }

        const persistedActiveId =
          typeof persistedState.activeSheetId === 'string'
            ? persistedState.activeSheetId
            : persistedSheets[0].id;

        const validActiveId = persistedSheets.some(
          (sheet) => sheet.id === persistedActiveId
        )
          ? persistedActiveId
          : persistedSheets[0].id;

        return {
          ...currentState,
          sheets: persistedSheets,
          activeSheetId: validActiveId,
          savedSkills: persistedSavedSkills,
        };
      },
    }
  )
);

export function selectActiveSheet(state: SheetStore): CharacterSheet {
  return (
    state.sheets.find((sheet) => sheet.id === state.activeSheetId) ??
    state.sheets[0]
  );
}

export function useActiveSheet(): CharacterSheet {
  return useSheetStore(selectActiveSheet);
}
