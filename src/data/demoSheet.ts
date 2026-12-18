import {
  DEFAULT_CUSTOM_THEME_CONFIG,
  type CharacterSheet,
  type SheetTheme,
} from '../types/sheet';

function cloneSheet(sheet: CharacterSheet): CharacterSheet {
  return {
    ...sheet,
    customThemeConfig: sheet.customThemeConfig
      ? {
          ...sheet.customThemeConfig,
          padding: { ...sheet.customThemeConfig.padding },
        }
      : undefined,
    stats: sheet.stats.map((stat) => ({ ...stat })),
    sections: sheet.sections.map((section) => ({
      ...section,
      skills: section.skills.map((skill) => ({ ...skill })),
    })),
  };
}

const VALKYR_DEMO_TEMPLATE: CharacterSheet = {
  id: 'demo-sheet-valkyr',
  characterName: 'Valkyr — Modèle',
  sheetTitle: 'COMPÉTENCES JDR',
  theme: 'grimoire',
  themeId: 'procedural-grimoire',
  runeAccent: 'violet',
  layoutDensity: 'ultra-compact',
  statsPlacement: 'left',
  statsTitle: 'STATISTIQUES :',
  customThemeConfig: {
    ...DEFAULT_CUSTOM_THEME_CONFIG,
    padding: { ...DEFAULT_CUSTOM_THEME_CONFIG.padding },
  },
  stats: [
    { id: 'valkyr-stat-phy', label: 'Physique', value: '60' },
    { id: 'valkyr-stat-dex', label: 'Dextérité', value: '75' },
    { id: 'valkyr-stat-men', label: 'Mental', value: '70' },
    { id: 'valkyr-stat-soc', label: 'Social', value: '20' },
    { id: 'valkyr-stat-pv', label: 'PV', value: '616' },
    { id: 'valkyr-stat-pm', label: 'PM', value: '260' },
  ],
  sections: [
    {
      id: 'valkyr-sec-passives',
      title: 'Passives :',
      columnTarget: 'left',
      columnsCount: 2,
      skills: [
        {
          id: 'valkyr-resistance',
          name: 'Résistance',
          description:
            'Immunité au poison et à la foudre.\nDégâts divisés par 2 contre la foudre améliorée.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-inversion',
          name: 'Inversion Démoniaque',
          description: 'Subit des dégâts à la place des soins et inversement.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-massage',
          name: 'Massage Cardiaque',
          description:
            'Jet de mental pour survivre à 1 PV.\nMalus cumulatif de 20 & échec automatique aux jets de sauvegarde contre la mort à partir de la 2e utilisation.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-benediction',
          name: 'Bénédiction du Héros',
          description: '3 relances pour le groupe par jour.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-epee',
          name: "Maniement de l'Épée",
          description:
            "4d10 aux compétences à l'épée.\n1d10 dégâts supplémentaires sur les attaques physiques après une attaque à l'épée.\nPeut manier deux épées sans malus.",
          iconDataUrl: null,
        },
        {
          id: 'valkyr-sens-magique',
          name: 'Sens Magique',
          description:
            'Permet de voir le pouvoir magique et de percevoir les particules arcaniques.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-acceleration',
          name: 'Accélération de Pensée',
          description: 'Augmente la vitesse de réflexion.',
          iconDataUrl: null,
        },
      ],
    },
    {
      id: 'valkyr-sec-reactives',
      title: 'Réactives :',
      columnTarget: 'left',
      columnsCount: 2,
      skills: [
        {
          id: 'valkyr-parry',
          name: 'Parry',
          description:
            '1x par combat.\nPermet de contrer une attaque sur un jet face au MJ (+25/-25 selon le rang).',
          iconDataUrl: null,
        },
      ],
    },
    {
      id: 'valkyr-sec-expertises',
      title: 'Expertises :',
      columnTarget: 'left',
      columnsCount: 3,
      skills: [
        {
          id: 'valkyr-paresse',
          name: 'Paresse',
          description: 'Régénère des PM en dormant.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-illusions',
          name: 'Maître des Illusions',
          description: 'Détecte les irrégularités (pièces cachées, illusions…).',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-fast-learner',
          name: 'Fast Learner',
          description:
            'Lit plus rapidement.\nRetient mieux les informations importantes.',
          iconDataUrl: null,
        },
      ],
    },
    {
      id: 'valkyr-sec-actives',
      title: 'Actives :',
      columnTarget: 'right',
      columnsCount: 3,
      skills: [
        {
          id: 'valkyr-vulkain',
          name: 'Vulkain Slash',
          description: '1x par jour.\n14d10 + 2d10 par tour de chargement.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-tonnerre-volant',
          name: 'Dieu du Tonnerre Volant',
          description:
            '2 téléportations par combat. 8d10.\nPeut être utilisé pour échanger la place de 2 personnes.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-phantasm',
          name: 'Phantasm Swing',
          description: '1x par combat.\nJet de réussite à 50% pour endormir.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-demonic-slash',
          name: 'Demonic Cutting Slash',
          description:
            '26d10.\nJet de mental, malus cumulatif de 20 et échec automatique aux sauvegardes contre la mort dès la 2e utilisation.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-bouclier-foudre',
          name: 'Bouclier de Foudre',
          description:
            '1x par combat, dure 3 tours.\nBouclier électrique dans un rayon de 5m.\n9d12 au contact. Annule les attaques physiques sauf le feu (réduit de moitié).',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-armure-foudre',
          name: 'Armure de Foudre',
          description:
            "3x par jour, dure 3 tours. Action libre.\nRajoute 7d10 à l'élément foudre au contact.\nStun sur réussite à 20 ou moins.\nDonne une seconde action chaque tour.",
          iconDataUrl: null,
        },
        {
          id: 'valkyr-foudre',
          name: 'Foudre',
          description:
            'Soft maximum à 3x par combat. 15d10.\nSi la foudre tombe sur moi, surcharge la prochaine attaque (+5d10).',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-belphegor',
          name: 'Belphegor',
          description:
            "Rend confus un ennemi 1 tour garanti, jet après chaque tour pour sortir de l'état.\nStun sur 1 tour mais l'ennemi fait un jet.",
          iconDataUrl: null,
        },
        {
          id: 'valkyr-sans-pitie',
          name: 'Sans Pitié',
          description:
            "Permet de s'emparer de l'âme de la cible une fois son cœur brisé.\nDonne un buff en utilisant des âmes récoltées.",
          iconDataUrl: null,
        },
        {
          id: 'valkyr-regen',
          name: 'Auto-Régénération',
          description: 'Conversion 1 PM = 12 PV.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-eval',
          name: 'Évaluation Analytique',
          description: 'Permet de déterminer la force de la cible.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-verite',
          name: 'Poursuite de la Vérité',
          description:
            "Permet d'accéder à une archive universelle où l'on peut chercher n'importe quelle connaissance.",
          iconDataUrl: null,
        },
        {
          id: 'valkyr-gatling',
          name: 'Gatling',
          description:
            "8d10. +2d8 par utilisations consécutives (malus cumulatif de 10).\nÉchec\u00A0: Surchauffe.\nAbsorbeur de mana (10 PM)\u00A0: booste une cible de (PM dépensés)d10.\nSurcharge\u00A0: 20d10 + (PM stockés)d10.",
          iconDataUrl: null,
        },
        {
          id: 'valkyr-bronte',
          name: 'Brontê & Sulfur',
          description:
            'Inflige 10d10 dégâts.\nPeut renvoyer une attaque stockée.\nBrontê\u00A0: stocke un sort.\nSulfur\u00A0: stocke une attaque physique.',
          iconDataUrl: null,
        },
        {
          id: 'valkyr-berserker',
          name: 'Armure du Berserker',
          description:
            'Attaque\u00A0: +10d10 dégâts physiques. Défense\u00A0: 50 armure.\nStealth\u00A0: Rend invisible. Berserker\u00A0: Survie 5x au KO.\nThis is the end\u00A0: Impossible à mettre KO, +20d10 dégâts. Meurt à la fin du combat.',
          iconDataUrl: null,
        },
      ],
    },
  ],
};

export function createDemoSheet(idOverride?: string): CharacterSheet {
  const copy = cloneSheet(VALKYR_DEMO_TEMPLATE);
  if (idOverride) {
    copy.id = idOverride;
  }
  return copy;
}

export const DEMO_SHEET: CharacterSheet = createDemoSheet();

export interface CreateBlankSheetOptions {
  id: string;
  characterName?: string;
  sheetTitle?: string;
  theme?: SheetTheme;
  generateId: (prefix: string) => string;
}

export function createBlankSheet(
  options: CreateBlankSheetOptions
): CharacterSheet {
  const theme = options.theme ?? 'grimoire';
  return {
    id: options.id,
    characterName: options.characterName ?? 'Nouveau personnage',
    sheetTitle: options.sheetTitle ?? 'COMPÉTENCES JDR',
    theme,
    themeId:
      theme === 'scroll'
        ? 'procedural-scroll'
        : theme === 'system'
          ? 'procedural-system'
          : theme === 'comic'
            ? 'procedural-comic'
            : theme === 'custom'
              ? 'asset-custom'
              : 'procedural-grimoire',
    runeAccent:
      theme === 'system' ? 'cyan' : theme === 'comic' ? 'crimson' : 'violet',
    layoutDensity: 'comfortable',
    statsPlacement: theme === 'scroll' ? 'bottom' : 'right',
    statsTitle: 'STATISTIQUES :',
    customThemeConfig: {
      ...DEFAULT_CUSTOM_THEME_CONFIG,
      padding: { ...DEFAULT_CUSTOM_THEME_CONFIG.padding },
    },
    stats: [
      { id: options.generateId('stat'), label: 'Physique', value: '50' },
      { id: options.generateId('stat'), label: 'Dextérité', value: '50' },
      { id: options.generateId('stat'), label: 'Mental', value: '50' },
      { id: options.generateId('stat'), label: 'Social', value: '50' },
      { id: options.generateId('stat'), label: 'PV', value: '60' },
    ],
    sections: [
      {
        id: options.generateId('sec'),
        title: 'Passives :',
        columnTarget: 'left',
        columnsCount: 2,
        skills: [],
      },
      {
        id: options.generateId('sec'),
        title: 'Actives :',
        columnTarget: 'right',
        columnsCount: 2,
        skills: [],
      },
    ],
  };
}
