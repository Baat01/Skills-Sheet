# JDR Skill Sheet Builder — Spécification Technique

## Objectif
Créer une application web locale (déployable sur GitHub Pages) permettant de créer, éditer, sauvegarder et exporter en PNG haute résolution des fiches de compétences de Jeu de Rôle, inspirées des images de référence fournies.

## Stack imposée
- React 18+, TypeScript (strict), Vite, Tailwind CSS
- Zustand pour le state management (avec persistance `localStorage`)
- `lucide-react` pour les icônes de l'interface éditeur
- `html-to-image` pour l'export PNG haute qualité (pixelRatio: 2 ou 3)
- `@dnd-kit/core` (ou boutons monter/descendre en V1) pour réordonner compétences et sections

## Modèle de données (TypeScript)
Respecte strictement cette structure pour garantir la compatibilité Import/Export JSON :

interface Skill {
  id: string;
  name: string;
  description: string; // supporte les retours à la ligne
  iconDataUrl: string | null; // image carrée redimensionnée 160x160 côté client
  isFeatured?: boolean; // ex: compétence signature pleine largeur
}

interface StatItem {
  id: string;
  label: string; // ex: "Physique", "PV", "Chakra"
  value: string;
}

interface Section {
  id: string;
  title: string; // ex: "Passives", "Actives", "Ninjutsu"
  columnTarget: 'left' | 'right' | 'auto'; // page gauche/droite en mode Grimoire
  columnsCount: 1 | 2 | 3; // nombre de colonnes internes de compétences
  skills: Skill[];
}

interface CharacterSheet {
  id: string;
  sheetTitle: string; // ex: "COMPÉTENCES JDR"
  theme: 'grimoire' | 'scroll' | 'custom';
  customBackgroundUrl?: string;
  layoutDensity: 'comfortable' | 'compact' | 'ultra-compact';
  statsPlacement: 'left' | 'right' | 'bottom';
  statsTitle: string; // ex: "STATISTIQUES :"
  stats: StatItem[];
  sections: Section[];
}

## Règles de Design & Layout (Critiques)
1. **Interface Split-Screen** :
   - À gauche (~380px) : panneau d'édition pliable (Thème, Statistiques, Sections, Compétences, Export/Import).
   - À droite : aperçu temps réel ("WYSIWYG") zoomable/centré de la fiche.
2. **Gestion d'un nombre illimité de compétences (No Overflow / No Distortion)** :
   - Ne jamais étirer une image bitmap fixe qui déformerait les bordures.
   - Construire les thèmes **Grimoire** et **Parchemin** avec du CSS/SVG modulaire (bordures ornementales fixes en haut/bas/côtés + texture parchemin extensible au centre) afin que la hauteur (Grimoire) ou la largeur/hauteur (Parchemin) s'adapte dynamiquement au contenu.
   - Permettre de régler le nombre de colonnes par section (1, 2 ou 3) et la densité typographique.
3. **Rendu d'une compétence** :
   - Alignement strict en grille CSS (`grid` avec `items-start`).
   - Icône carrée (ex: 56x56px ou 48x48px selon densité) avec cadre métallique/biseauté foncé, `object-cover` centré, et placeholder propre si aucune image n'est fournie.
   - Titre en petites capitales (`font-family: 'Cinzel', serif`), aligné en haut à droite de l'icône.
   - Description compacte (`font-family: 'Inter', sans-serif`, `whitespace-pre-line`), alignée sous le titre.
4. **Traitement des images** :
   - Lors de l'upload d'une icône de compétence (ou collage depuis le presse-papiers Ctrl+V), recadrer automatiquement en carré centré et compresser en `160x160` WebP/PNG via un `<canvas>` avant stockage dans le state.

## Moteur de Thèmes Hybride (SVG/CSS + Assets Utilisateur)

### Structure des dossiers
- `public/themes/<theme-id>/` : stocke les assets statiques fournis par le créateur du projet (ex: `bg.png`, ou `top.png` / `middle.png` / `bottom.png`).
- `src/themes/registry.ts` : registre typé de tous les thèmes disponibles.

### Types de thèmes supportés
1. **`procedural-grimoire` (SVG/CSS)** :
   - Double page avec reliure centrale en dégradé radial/linéaire, texture parchemin légère en SVG/CSS, bordures ornementales vectorielles extensibles à l'infini en hauteur.
   - Option de teinte des runes/accents (violet, or, cramoisi, émeraude).
2. **`procedural-scroll` (SVG/CSS)** :
   - Parchemin horizontal avec cylindres/rouleaux latéraux en CSS/SVG, bordure dorée et filigrane subtil en arrière-plan.
   - Colonnes flexibles (jusqu'à 5+ colonnes côte à côte).
3. **`asset-sliced` (Images locales découpées)** :
   - Charge les images depuis `public/themes/` en 3 tranches (`header/body-repeat/footer` pour un livre, ou `left/body/right` pour un parchemin).
   - IMPORTANT : ne pas utiliser CSS `border-image` (mal supporté par `html-to-image`). Utiliser un layout Flexbox/Grid avec des balises `<img>` ou `background-image` (`repeat-y` / `repeat-x`) et des `safePadding` configurables par thème.
4. **`asset-custom` (Upload libre par l'utilisateur)** :
   - Permet d'importer sa propre image de fond depuis l'interface, avec des sliders dans le panneau éditeur pour ajuster les marges intérieures (`padding` haut/bas/gauche/droite), la luminosité/opacité du fond et le mode d'ajustement (`cover`, `stretch`, ou `contain`).

### Compatibilité Export PNG (`html-to-image`)
- Toutes les images (assets locaux et icônes uploadées) doivent être chargées sans conflit CORS (assets servis localement depuis `public/` ou convertis en DataURL).
- Attendre `document.fonts.ready` et le chargement complet des `<img>` avant de déclencher l'export PNG.

## Livrables attendus
- Code propre, découpé en composants (`EditorPanel`, `SheetCanvas`, `GrimoireTheme`, `ScrollTheme`, `SkillCard`, `StatsBlock`).
- Un jeu de données de démonstration pré-chargé au premier lancement pour voir immédiatement le rendu.
- Configuration Vite (`base: './'`) + workflow GitHub Actions prêt pour déploiement sur GitHub Pages.