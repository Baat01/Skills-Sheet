export type SheetTheme = 'grimoire' | 'scroll' | 'custom';

export type LayoutDensity = 'comfortable' | 'compact' | 'ultra-compact';

export type StatsPlacement = 'left' | 'right' | 'bottom';

export type ColumnTarget = 'left' | 'right' | 'auto';

export type ColumnsCount = 1 | 2 | 3;

export type RuneAccent = 'violet' | 'gold' | 'crimson' | 'emerald';

export type BackgroundFitMode = 'cover' | 'stretch' | 'contain';

export type ContrastVeilTone = 'light' | 'dark';

export type ReorderDirection = 'up' | 'down';

export type OrphanAlign = 'center' | 'left';

export type SectionOrphanAlign = 'inherit' | 'center' | 'left';

export const MIN_FONT_SCALE = 0.65;
export const MAX_FONT_SCALE = 1.6;
export const FONT_SCALE_STEP = 0.05;

export function clampFontScale(value: number): number {
  const clamped = Math.max(MIN_FONT_SCALE, Math.min(MAX_FONT_SCALE, value));
  return Math.round(clamped * 20) / 20;
}

export type AiStylePreset = 'dark-fantasy' | 'shinobi-ink' | 'custom';

export type AiProviderId =
  | 'gemini-web'
  | 'cloudflare'
  | 'gemini'
  | 'openai'
  | 'sd-webui'
  | 'comfyui'
  | 'openai-compatible';

export interface PaddingConfig {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface CustomThemeConfig {
  padding: PaddingConfig;
  brightness: number;
  opacity: number;
  fitMode: BackgroundFitMode;
  overlayOpacity?: number;
  overlayTone?: ContrastVeilTone;
}

export const DEFAULT_CUSTOM_THEME_CONFIG: CustomThemeConfig = {
  padding: {
    top: 48,
    right: 48,
    bottom: 48,
    left: 48,
  },
  brightness: 100,
  opacity: 100,
  fitMode: 'cover',
  overlayOpacity: 20,
  overlayTone: 'light',
};

export interface Skill {
  id: string;
  name: string;
  description: string; // supporte les retours à la ligne
  iconDataUrl: string | null; // image carrée redimensionnée 160x160 côté client
  isFeatured?: boolean; // ex: compétence signature pleine largeur
  fontScale?: number; // rétrocompatibilité : facteur commun (0.65 à 1.6)
  titleFontScale?: number; // facteur de taille du titre propre à la compétence (0.65 à 1.6)
  descFontScale?: number; // facteur de taille de la description propre à la compétence (0.65 à 1.6)
}

export interface StatItem {
  id: string;
  label: string; // ex: "Physique", "PV", "Chakra"
  value: string;
}

export interface SheetPage {
  id: string;
  title?: string;
}

export interface Section {
  id: string;
  title: string; // ex: "Passives", "Actives", "Ninjutsu"
  columnTarget: ColumnTarget; // page gauche/droite en mode Grimoire
  columnsCount: ColumnsCount; // nombre de colonnes internes de compétences
  skills: Skill[];
  pageIndex?: number; // index 0-based de la page cible (multi-pages)
  fontScale?: number; // rétrocompatibilité : facteur commun de la section (0.65 à 1.6)
  titleFontScale?: number; // facteur de taille des titres de la section (0.65 à 1.6)
  descFontScale?: number; // facteur de taille des descriptions de la section (0.65 à 1.6)
  orphanAlign?: SectionOrphanAlign; // alignement des compétences orphelines (défaut 'inherit')
}

export interface CharacterSheet {
  id: string;
  sheetTitle: string; // ex: "COMPÉTENCES JDR"
  theme: SheetTheme;
  customBackgroundUrl?: string;
  layoutDensity: LayoutDensity;
  statsPlacement: StatsPlacement;
  statsTitle: string; // ex: "STATISTIQUES :"
  stats: StatItem[];
  sections: Section[];

  // Champs optionnels rétrocompatibles (multi-fiches, multi-pages, thèmes, alignement & taille de police)
  characterName?: string;
  themeId?: string;
  runeAccent?: RuneAccent;
  customThemeConfig?: CustomThemeConfig;
  pages?: SheetPage[];
  statsPageIndex?: number;
  skillFontScale?: number; // rétrocompatibilité : facteur global commun (0.65 à 1.6)
  skillTitleFontScale?: number; // facteur global des titres de compétences (0.65 à 1.6)
  skillDescFontScale?: number; // facteur global des descriptions de compétences (0.65 à 1.6)
  orphanAlign?: OrphanAlign; // alignement par défaut des compétences orphelines (défaut 'center')
  statsOrphanAlign?: OrphanAlign; // alignement de la dernière statistique orpheline (défaut 'center')
}

export type SkillPatch = Partial<Omit<Skill, 'id'>>;
export type StatPatch = Partial<Omit<StatItem, 'id'>>;
export type SectionPatch = Partial<Omit<Section, 'id' | 'skills'>>;

export type SheetMetaPatch = Partial<
  Pick<
    CharacterSheet,
    | 'sheetTitle'
    | 'characterName'
    | 'theme'
    | 'themeId'
    | 'customBackgroundUrl'
    | 'layoutDensity'
    | 'statsPlacement'
    | 'statsTitle'
    | 'runeAccent'
    | 'customThemeConfig'
    | 'pages'
    | 'statsPageIndex'
    | 'skillFontScale'
    | 'skillTitleFontScale'
    | 'skillDescFontScale'
    | 'orphanAlign'
    | 'statsOrphanAlign'
  >
>;

export type JsonImportMode = 'replace-active' | 'add-new';

export type JsonImportResult =
  | { ok: true; sheet: CharacterSheet }
  | { ok: false; error: string };

export interface SavedSkill {
  id: string;
  name: string;
  description: string;
  iconDataUrl: string | null;
  tags?: string[];
  savedAt: string;
}

export interface SkillLibraryBundle {
  kind: 'jdr-skill-library';
  version: 1;
  exportedAt: string;
  savedSkills: SavedSkill[];
}

export interface SheetsPackBundle {
  kind: 'jdr-sheets-pack';
  version: 1;
  exportedAt: string;
  sheets: CharacterSheet[];
  savedSkills?: SavedSkill[];
}

export type LibraryImportResult =
  | { ok: true; savedSkills: SavedSkill[] }
  | { ok: false; error: string };

export type PackImportResult =
  | { ok: true; sheets: CharacterSheet[]; savedSkills: SavedSkill[] }
  | { ok: false; error: string };
