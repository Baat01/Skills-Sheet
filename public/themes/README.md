# Thèmes Locaux Découpés (`asset-sliced`)

Ce dossier contient les assets statiques locaux utilisés par le moteur de thèmes `asset-sliced` (`src/themes/SlicedAssetTheme.tsx`).

Tous les fichiers placés ici sont servis localement par Vite (sans erreur CORS lors de l'export PNG via `html-to-image`).

## Structure attendue

Créez un sous-dossier par thème :

```text
public/themes/<theme-id>/
```

### 1. Thème vertical (ex. Grimoire, Livre, Tablette)

La hauteur s'adapte dynamiquement au nombre de compétences sans déformer les bordures supérieure et inférieure :

```text
public/themes/<theme-id>/
├── top.png      # En-tête fixe (bordure supérieure)
├── middle.png   # Tranche centrale répétable verticalement (repeat-y)
└── bottom.png   # Pied fixe (bordure inférieure)
```

### 2. Thème horizontal (ex. Parchemin déroulé, Bannière)

La largeur s'adapte dynamiquement au nombre de colonnes sans déformer les rouleaux latéraux :

```text
public/themes/<theme-id>/
├── left.png     # Bordure / rouleau gauche fixe
├── middle.png   # Tranche centrale répétable horizontalement (repeat-x)
└── right.png    # Bordure / rouleau droit fixe
```

> **Note de découpe** : Pour un raccord invisible, la tranche `middle.png` doit être raccord en boucle sur l'axe de répétition (haut/bas pour un thème vertical, gauche/droite pour un thème horizontal) et avoir exactement la même largeur (vertical) ou hauteur (horizontal) que les deux extrémités.

## Enregistrer un nouveau thème

Ajoutez une entrée dans `THEME_REGISTRY` dans `src/themes/registry.ts` :

```ts
{
  id: 'mon-grimoire-custom',
  name: 'Grimoire Ancien',
  description: 'Grimoire illustré découpé en 3 tranches.',
  baseTheme: 'grimoire',
  kind: 'asset-sliced',
  cardVariant: 'grimoire',
  slices: {
    orientation: 'vertical',
    startSrc: './themes/mon-grimoire-custom/top.png',
    middleSrc: './themes/mon-grimoire-custom/middle.png',
    endSrc: './themes/mon-grimoire-custom/bottom.png',
    safePadding: { top: 84, right: 72, bottom: 84, left: 72 },
    layoutMode: 'double-page',
    minWidth: 1480,
    textTone: 'dark',
  },
}
```

## Compatibilité Export PNG (`html-to-image`)

- Utilisez toujours des chemins relatifs (`./themes/...`) pour la compatibilité GitHub Pages (`base: './'`).
- Le moteur `SlicedAssetTheme` utilise un layout Flexbox (`<img>` + `background-repeat`) et n'utilise jamais CSS `border-image` afin d'assurer un rendu identique dans le navigateur et dans les PNG exportés.
