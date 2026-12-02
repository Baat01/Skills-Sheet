export type SheetTheme = 'grimoire' | 'scroll' | 'custom';

export type LayoutDensity = 'comfortable' | 'compact' | 'ultra-compact';

export type StatsPlacement = 'left' | 'right' | 'bottom';

export type ColumnTarget = 'left' | 'right' | 'auto';

export type ColumnsCount = 1 | 2 | 3;

export type RuneAccent = 'violet' | 'gold' | 'crimson' | 'emerald';

export type BackgroundFitMode = 'cover' | 'stretch' | 'contain';

export type ContrastVeilTone = 'light' | 'dark';

export type ReorderDirection = 'up' | 'down';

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
}

export interface StatItem {
  id: string;
  label: string; // ex: "Physique", "PV", "Chakra"
  value: string;
}

export interface Section {
  id: string;
  title: string; // ex: "Passives", "Actives", "Ninjutsu"
  columnTarget: ColumnTarget; // page gauche/droite en mode Grimoire
  columnsCount: ColumnsCount; // nombre de colonnes internes de compétences
  skills: Skill[];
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

  // Champs optionnels rétrocompatibles (multi-fiches & moteur de thèmes hybride)
  characterName?: string;
  themeId?: string;
  runeAccent?: RuneAccent;
  customThemeConfig?: CustomThemeConfig;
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
