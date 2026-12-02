# JDR Skill Sheet Builder

Application web locale (déployable sur GitHub Pages) pour créer, éditer, sauvegarder et exporter en **PNG haute résolution** des fiches de compétences de Jeu de Rôle.

## Fonctionnalités

- **Interface Split-Screen WYSIWYG** : panneau d'édition pliable à gauche (`400px`) et aperçu temps réel centré/zoomable à droite (`50%`–`150%` + ajustement automatique à l'écran).
- **Gestion multi-fiches** : fiche modèle *Valkyr* pré-chargée au démarrage, création, duplication et suppression sécurisée de personnages, avec persistance automatique dans `localStorage`.
- **Bibliothèque de compétences réutilisables** : sauvegardez n'importe quelle compétence (avec son icône `160×160`) dans votre bibliothèque locale puis insérez-la en 1 clic dans n'importe quelle section ou fiche via la recherche intégrée.
- **Moteur de thèmes hybride extensible sans distorsion** :
  - **Grimoire Runique** (procédural SVG/CSS) : double page parchemin, reliure centrale, frises runiques vectorielles extensibles à l'infini en hauteur et 4 teintes d'accent (`violet`, `or`, `cramoisi`, `émeraude`).
  - **Parchemin Impérial** (procédural SVG/CSS) : rouleau 3D latéral, baguette sculptée, rubans dorés, filigrane discret et colonnes flexibles côte à côte (supporte 5, 6+ colonnes).
  - **Thèmes locaux découpés (`asset-sliced`)** : 3 tranches (`top`/`middle`/`bottom` ou `left`/`middle`/`right`) assemblées en Flexbox sans `border-image`.
  - **Fond Personnalisé (`asset-custom`)** : import d'image libre avec marges réglables, mode d'ajustement (`Couvrir`, `Étirer`, `Contenir`), luminosité, opacité et voile de contraste clair/sombre.
- **Éditeur complet de sections & compétences** : accordéons repliables, placement de page (`Gauche` / `Droite` / `Auto`), `1` à `3` colonnes internes par section, compétence signature pleine largeur (`isFeatured`), déplacement inter-sections, réordonnancement et 3 densités typographiques (`Confort`, `Compact`, `Ultra`).
- **Traitement d'icônes intégré** : import par clic, glisser-déposer ou collage presse-papiers (`Ctrl+V`), recadrage carré centré automatique (`160×160`) et compression WebP (fallback PNG) côté client.
- **Export PNG haute définition (`1x` / `2x` / `3x`)** : capture à l'échelle `1:1` réelle via `html-to-image` (indépendante du zoom d'aperçu), attente des polices `Cinzel`/`Inter` et décodage des images, avec aperçu direct du PNG généré.
- **Import / Export JSON (fiche, bibliothèque ou pack complet)** : sauvegarde portable complète (icônes incluses) et réimport validé avec attribution automatique d'identifiants uniques.
- **Synchronisation disque locale en mode `dev`** : en développement local (`npm run dev`), les fichiers JSON placés dans `local-sheets/` (dossier ignoré par Git) sont automatiquement chargés et peuvent être enregistrés directement sur disque.

## Lancement en local

Prérequis : **Node.js 20+** (recommandé : **Node.js 22**).

```bash
npm install
npm run dev
```

Build de production (avec vérification TypeScript stricte) :

```bash
npm run build
npm run preview
```

## Ajouter un thème découpé local (`public/themes/`)

1. Créez un dossier `public/themes/<mon-theme>/` contenant 3 tranches PNG sans couture :
   - **Thème vertical** (livre/grimoire) : `top.png`, `middle.png` (répété en `repeat-y`), `bottom.png`.
   - **Thème horizontal** (parchemin/bannière) : `left.png`, `middle.png` (répété en `repeat-x`), `right.png`.
2. Déclarez le thème dans `THEME_REGISTRY` dans [`src/themes/registry.ts`](src/themes/registry.ts) en précisant `kind: 'asset-sliced'` et `safePadding`.
3. Consultez [`public/themes/README.md`](public/themes/README.md) pour le détail complet des conventions et un exemple prêt à copier.

## Déploiement sur GitHub Pages

Le projet inclut `base: './'` dans [`vite.config.ts`](vite.config.ts) ainsi que le workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) déclenché automatiquement à chaque push sur `main` (ou manuellement via `workflow_dispatch`).

Pour l'activer sur votre dépôt GitHub :

1. Ouvrez **Settings → Pages** dans votre dépôt GitHub.
2. Sous **Build and deployment → Source**, sélectionnez **GitHub Actions**.
3. Poussez sur la branche `main` (ou lancez le workflow *Deploy to GitHub Pages* dans l'onglet **Actions**).
