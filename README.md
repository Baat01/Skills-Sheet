# JDR Skill Sheet Builder

Application web moderne (100 % utilisable en local sur PC **et** déployable publiquement sur GitHub Pages) pour concevoir, personnaliser, sauvegarder et exporter en **PNG haute définition** des fiches de compétences de Jeu de Rôle.

---

## 1. Présentation & Fonctionnalités

- **Interface Split-Screen WYSIWYG** : panneau d'édition sombre pliable à gauche (`400 px`) et aperçu en temps réel à droite avec zoom libre (`50 %` à `150 %`) et mode **Ajuster à l'écran**.
- **Moteur de thèmes hybride sans distorsion** :
  - **Grimoire Runique (SVG / CSS procédural)** : double page parchemin texturée, couverture cuir, reliure centrale réaliste, frises runiques vectorielles extensibles à l'infini en hauteur et 4 teintes d'accent (*Violet*, *Or*, *Cramoisi*, *Émeraude*).
  - **Parchemin Impérial (SVG / CSS procédural)** : cylindre latéral enroulé 3D, baguette sculptée, rubans dorés, filigrane calligraphique discret et mise en page multi-colonnes fluide (supporte 2, 5, 6+ colonnes).
  - **Thèmes locaux découpés (`asset-sliced`)** : assemblage de 3 tranches PNG sans couture (`top`/`middle`/`bottom` ou `left`/`middle`/`right`) en Flexbox pur (sans `border-image` pour garantir un export PNG fidèle).
  - **Fond Personnalisé (`asset-custom`)** : import de votre propre image de fond avec réglage des marges intérieures, mode d'ajustement (`Couvrir`, `Étirer`, `Contenir`), opacité, luminosité et voile de contraste clair ou sombre.
- **Multi-fiches & Bibliothèque de compétences réutilisables** :
  - Créez, dupliquez et basculez librement entre plusieurs personnages (persistés automatiquement dans `localStorage`).
  - Enregistrez n'importe quelle compétence (avec son icône `160×160`) dans votre bibliothèque locale, recherchez-la par nom ou description, puis insérez-la en 1 clic dans n'importe quelle fiche.
- **Mise en page précise & Alignement des orphelins** :
  - `1`, `2` ou `3` colonnes internes par section, placement gauche/droite/auto en mode Grimoire et variante **Compétence Signature** pleine largeur (`isFeatured`).
  - Choix d'alignement des compétences orphelines sur la dernière ligne (**Centré** ou **À gauche**) au niveau global de la fiche, avec surcharge possible section par section (**Hériter** / **Centré** / **À gauche**).
  - Choix d'alignement indépendant (**Centré** ou **À gauche**) pour la dernière statistique impaire du bloc *Statistiques*.
- **Contrôle typographique indépendant Titre / Texte** :
  - 3 densités prédéfinies (*Confort*, *Compact*, *Ultra*).
  - Réglage séparé et cumulatif (Fiche × Section × Compétence, de `65 %` à `160 %` par pas de `5 %`) de la taille des **Titres** (`Cinzel`, contrôles `T- / % / T+`) et du **Texte descriptif** (`Inter`, contrôles `A- / % / A+`).
  - **Édition rapide directe sur l'aperçu** : au survol d'une carte sur la fiche, une mini-pilule flottante permet d'ajuster *Titre* et *Texte* en direct (automatiquement exclue de l'export PNG).
- **Traitement d'icônes intégré** : import par clic, glisser-déposer ou collage presse-papiers (`Ctrl+V`), recadrage carré centré automatique en `160×160` et compression WebP (fallback PNG) côté navigateur.
- **Export PNG Haute Définition (`1x` / `2x` / `3x`)** : capture `1:1` réelle via `html-to-image` (indépendante du zoom d'aperçu), attente garantie des polices Google Fonts et du décodage des icônes, sans jamais capturer les outils de survol.
- **Sauvegarde & Portabilité JSON** : export/import validé d'une fiche individuelle, de la bibliothèque de compétences ou d'un pack complet de toutes vos fiches (icônes incluses).

---

## 2. Architecture : Version Publique (GitHub Pages) vs Mode Local (PC)

Le projet est conçu pour séparer strictement les fonctionnalités publiques des données personnelles et des outils locaux :

| Fonctionnalité | Version Publique (GitHub Pages / `dist/`) | Mode Local PC (`npm run dev`) |
| :--- | :--- | :--- |
| Fiche modèle par défaut | **Valkyr** uniquement (aucune donnée privée) | **Valkyr** + chargement auto de `local-sheets/*.json` |
| Stockage des fiches | `localStorage` du navigateur + Export/Import JSON | `localStorage` **+** synchro disque dans `local-sheets/` |
| Dossiers privés ignorés par Git | Jamais inclus dans `dist/` | `local-sheets/`, `docs/references/`, `.env.local` |
| Générateur d'icônes IA | **Disponible en BYOK 100 % client** (vos propres clés / `.env.local` + historique **IndexedDB**) | Relais local Vite + historique disque `local-sheets/ai-icons/` + édition directe `.env.local` |
| Clés API & secrets | **Zéro clé dans `dist/`** — chaque utilisateur charge ses clés uniquement dans son navigateur | Lues côté serveur Vite depuis `.env.local` (sans préfixe `VITE_`) |

---

## 3. Installation, Lancement Local & Déploiement GitHub Pages

### Prérequis
- **Node.js 22+** (compatible Node.js 20+) et `npm`.

### Installation & lancement en local
```bash
git clone <url-de-votre-depot>
cd Skills-Sheet
npm install
npm run dev
```

> **Astuce Windows PowerShell** : si votre politique d'exécution PowerShell bloque `npm.ps1`, utilisez simplement `npm.cmd install`, `npm.cmd run dev` et `npm.cmd run build`.

### Build de production & prévisualisation
```bash
npm run build
npm run preview
```

### Ajouter un thème découpé local (`public/themes/`)
1. Créez un dossier `public/themes/<nom-du-theme>/` avec 3 images PNG sans couture :
   - **Thème vertical** (livre / grimoire) : `top.png`, `middle.png` (`repeat-y`), `bottom.png`.
   - **Thème horizontal** (parchemin / bannière) : `left.png`, `middle.png` (`repeat-x`), `right.png`.
2. Déclarez le thème dans `THEME_REGISTRY` dans [`src/themes/registry.ts`](src/themes/registry.ts) avec `kind: 'asset-sliced'` et son `safePadding`.
3. Consultez [`public/themes/README.md`](public/themes/README.md) pour les conventions exactes et un modèle prêt à copier.

### Déploiement automatique sur GitHub Pages
Le dépôt inclut `base: './'` dans [`vite.config.ts`](vite.config.ts) et le workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

1. Ouvrez **Settings → Pages** sur votre dépôt GitHub.
2. Sous **Build and deployment → Source**, choisissez **GitHub Actions**.
3. Poussez sur `main` (ou lancez manuellement le workflow *Deploy to GitHub Pages* dans l'onglet **Actions**).

---

## 4. Guide Complet des Clés API & Modèles de Génération d'Images

> Le générateur d'icônes IA fonctionne **sans aucune clé API** (mode **Gemini Web** avec votre compte gratuit ou AI Plus), **en mode local (`npm run dev`)** via `.env.local`, **et directement sur GitHub Pages (mode Web BYOK)** : vos clés restent strictement sur votre machine et ne sont jamais incluses dans `dist/` ni transmises à un serveur tiers de l'application.  
> **Important** : en local, copiez [`.env.example`](.env.example) en `.env.local` (ignoré par Git) et **ne préfixez jamais ces variables par `VITE_`**.

### Mode sans clé API — Gemini Web (Gratuit / AI Plus · Nano Banana 2 / Pro)
Idéal si vous utilisez déjà **Gemini** dans votre navigateur (compte gratuit ou abonnement **Google AI Plus**, sans clé API ni facturation développeur), aussi bien en local que sur GitHub Pages :
1. Ouvrez la modale **IA** d'une compétence et sélectionnez **Gemini Web (AI Plus / Gratuit)** (pastille verte *Zéro clé API • 100 % Web*).
2. Cliquez sur **Copier le prompt & Ouvrir Gemini** : un prompt RPG optimisé (format `1:1`, style choisi, sans texte ni bordure) est copié et `gemini.google.com` s'ouvre.
3. Générez l'image (*menu ⋮ → Refaire avec Pro* si besoin), faites **clic droit → Copier l'image**, puis revenez dans la modale et appuyez simplement sur **`Ctrl+V`** (ou glissez-déposez l'image). Elle est automatiquement archivée en HD dans l'**Historique** et prête à être appliquée en **`160×160` WebP**.

### Comment obtenir vos clés API Cloud

#### Option A — Cloudflare Workers AI *(Recommandé · 100 % gratuit sans carte bancaire, 10 000 Neurons/jour)*
1. Créez un compte gratuit (sans carte bancaire) sur **Cloudflare Dashboard** : https://dash.cloudflare.com
2. Dans la barre latérale, ouvrez **AI → Workers AI** (ou **Compute (Workers) → Workers AI**), cliquez sur **Use REST API** :
   - Copiez votre **Account ID** (`CLOUDFLARE_ACCOUNT_ID`).
   - Cliquez sur **Create a Workers AI API Token** (ou créez un token dans *My Profile → API Tokens → Create Token* avec le modèle *Workers AI*) et copiez le token généré (`CLOUDFLARE_API_TOKEN`).
3. Collez vos identifiants dans `.env.local` :
   ```env
   AI_PROVIDER=cloudflare
   CLOUDFLARE_ACCOUNT_ID=votre_account_id
   CLOUDFLARE_API_TOKEN=votre_token_workers_ai
   CLOUDFLARE_IMAGE_MODEL=@cf/black-forest-labs/flux-2-klein-9b
   ```
4. Dans l'application, ouvrez la modale **IA** d'une compétence, sélectionnez **Cloudflare (FLUX.2 Gratuit)** puis cliquez sur **Revérifier**. Vous pouvez basculer entre **FLUX.2 Klein 9B**, **FLUX.2 Klein 4B** et **FLUX.1 Schnell** directement dans la modale.

#### Option B — Google Gemini *(Multimodal natif)*
1. Rendez-vous sur **Google AI Studio** : https://aistudio.google.com/apikey
2. Connectez-vous avec votre compte Google puis cliquez sur **Create API key** (créez ou choisissez un projet Google Cloud si demandé).
3. Copiez la clé générée (`AIza...`) et collez-la dans `.env.local` :
   ```env
   AI_PROVIDER=gemini
   GEMINI_API_KEY=AIzaSyVotreCleIci
   GEMINI_IMAGE_MODEL=gemini-2.5-flash-image
   ```
4. Dans l'application, ouvrez la modale **IA** d'une compétence et cliquez sur **Revérifier** (aucun redémarrage de Vite requis).

#### Option C — OpenAI Images
1. Rendez-vous sur **OpenAI Platform** : https://platform.openai.com/api-keys
2. Créez un compte (et ajoutez du crédit dans **Billing** si votre compte n'en dispose pas encore).
3. Cliquez sur **Create new secret key**, copiez la clé (`sk-...`) et collez-la dans `.env.local` :
   ```env
   AI_PROVIDER=openai
   OPENAI_API_KEY=sk-VotreCleIci
   OPENAI_IMAGE_MODEL=gpt-image-1
   ```
4. Dans la modale **IA**, sélectionnez **OpenAI** (ou cliquez sur **Revérifier**).

### Tableau comparatif des modèles Cloud et Locaux

| Modèle / Famille | Hébergement | Images de référence | Vitesse | Coût | VRAM GPU requise | Point fort pour les icônes JDR |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Cloudflare FLUX.2 Klein 9B / 4B** (`@cf/black-forest-labs/flux-2-klein-9b` / `4b`) | Cloud (Cloudflare Workers AI) | **Natif multimodal** (jusqu'à 3–4 images via `multipart/form-data`) | Rapide (3–7 s, 4 étapes fixes) | **Gratuit sans CB** (10 000 Neurons/jour) | Aucune | Meilleur rapport qualité/gratuité sans GPU local ; `9B` offre la meilleure fidélité, `4B` consomme moins de Neurons. |
| **Cloudflare FLUX.1 Schnell** (`@cf/black-forest-labs/flux-1-schnell`) | Cloud (Cloudflare Workers AI) | Texte seul | Très rapide (2–4 s, 4 étapes) | **Gratuit sans CB** (10 000 Neurons/jour) | Aucune | Très économe en Neurons pour générer un grand nombre d'icônes JDR chaque jour. |
| **Gemini** (`gemini-2.5-flash-image` / `gemini-3-pro-image-preview`) | Cloud (Google) | **Natif multimodal** (jusqu'à 3 images) | Très rapide (3–6 s) | Selon quota / facturation API | Aucune | Excellent suivi des consignes complexes (sans texte, sans cadre) et grande fidélité aux images de référence. |
| **OpenAI** (`gpt-image-1` / `gpt-image-1-mini`) | Cloud (OpenAI) | **Natif** via `/images/edits` (jusqu'à 3 images) | Rapide (6–15 s) | À l'image (crédits OpenAI) | Aucune | Style très homogène d'une icône à l'autre, respect rigoureux du prompt et compositions propres. |
| **FLUX.1** (`schnell` / `dev`) | **Local PC** (Forge / ComfyUI) | Selon workflow ComfyUI | Rapide (`schnell` en 4 étapes) | **100 % gratuit** | **8–12 Go** (NF4 / GGUF) | Qualité artistique open-weights de référence et très bonne compréhension des concepts de sorts. |
| **SDXL & dérivés** (`DreamShaper XL`, `Illustrious XL`, `Juggernaut XL`) | **Local PC** (Forge / ComfyUI) | `img2img` sur Forge (1ʳᵉ ref, denoising `0.65`) | Rapide (5–12 s) | **100 % gratuit** | **6–8 Go** | Énorme écosystème de checkpoints spécialisés *dark fantasy*, *anime/shinobi* et *icônes RPG*. |
| **SD 1.5** (`DreamShaper 8`, `RPG v5`) | **Local PC** (Forge / ComfyUI) | `img2img` sur Forge (1ʳᵉ ref, denoising `0.65`) | Ultra-rapide (2–4 s) | **100 % gratuit** | **Dès 4 Go** | Très léger et rapide : génère en `512×512`, largement suffisant pour des icônes affichées en `56×56 px`. |

---

## 5. Guide d'installation d'une IA locale sur son PC (100 % gratuit & privé)

Faire tourner un générateur d'images sur votre carte graphique (NVIDIA RTX recommandée ; AMD/Apple Silicon supportés) ne coûte rien, ne nécessite aucune clé API et garde toutes vos créations 100 % hors ligne.

### Étape 1 — Choisir et installer votre outil local

#### 1. Pinokio *(le plus simple pour débuter en 1 clic)*
- **Site officiel** : https://pinokio.computer
- **Pourquoi ?** Pinokio gère automatiquement Python, Git, PyTorch et les dépendances sans toucher au terminal.
- Une fois Pinokio installé, cliquez sur **Discover** puis installez **Stable Diffusion WebUI Forge** ou **ComfyUI** en un clic.

#### 2. Stable Diffusion WebUI Forge *(recommandé avec JDR Skill Sheet Builder)*
- **Dépôt officiel** : https://github.com/lllyasviel/stable-diffusion-webui-forge
- **Pourquoi ?** Rapide (optimisé mémoire VRAM pour SD 1.5, SDXL et FLUX), interface simple et support natif des modes **`txt2img`** (sans référence) et **`img2img`** (avec votre 1ʳᵉ image de référence).
- **Activer l'API REST (obligatoire)** :
  - **Windows** : ouvrez `webui-user.bat` dans un éditeur de texte et ajoutez `--api` sur la ligne `COMMANDLINE_ARGS` :
    ```bat
    set COMMANDLINE_ARGS=--api
    ```
  - **Linux / macOS** : ouvrez `webui-user.sh` et décommentez / ajoutez :
    ```bash
    export COMMANDLINE_ARGS="--api"
    ```
- Lancez Forge : le serveur écoute par défaut sur `http://127.0.0.1:7860`. Dès qu'il est démarré, cliquez sur **Revérifier** dans la modale IA de l'application — la pastille **Forge / A1111** passe immédiatement à **Serveur détecté**.

#### 3. ComfyUI *(le plus puissant et à jour pour FLUX & workflows sur mesure)*
- **Dépôt officiel / Desktop** : https://github.com/comfyanonymous/ComfyUI
- **Pourquoi ?** Interface nodale de référence, la première à supporter les nouveaux modèles (FLUX, SDXL, ControlNet, LoRAs) et **l'API est active par défaut** sur le port `8188` (`http://127.0.0.1:8188`) sans aucun flag à ajouter.
- **Fonctionnement dans l'application** :
  - **Sans workflow personnalisé** : laissez `COMFYUI_WORKFLOW_PATH=` vide. L'app construit automatiquement un graphe standard `512×512` (`CheckpointLoaderSimple → CLIPTextEncode → EmptyLatentImage → KSampler → VAEDecode → SaveImage`) et sélectionne le modèle indiqué dans `COMFYUI_CHECKPOINT` (ou automatiquement le premier checkpoint disponible si vide).
  - **Avec votre propre workflow** : dans ComfyUI, activez *Enable Dev mode Options* dans les paramètres puis exportez votre graphe via **Save (API Format)** (par ex. `local-sheets/comfy-icon-workflow.json`). Remplacez les textes/seed cibles par `{{PROMPT}}`, `{{NEGATIVE_PROMPT}}` et `{{SEED}}`, puis indiquez le chemin dans `COMFYUI_WORKFLOW_PATH`.

### Étape 2 — Télécharger des modèles (checkpoints `.safetensors`)

Les deux plateformes principales pour télécharger des checkpoints gratuits :
- **Hugging Face** : https://huggingface.co (idéal pour les modèles officiels FLUX, SDXL, SD 1.5).
- **Civitai** : https://civitai.com (idéal pour les styles RPG, *DreamShaper XL*, *Illustrious XL*, *Juggernaut XL*, *DreamShaper 8*).

Déposez les fichiers `.safetensors` téléchargés dans le bon dossier :
- **Forge / Automatic1111** : `<dossier-forge>/models/Stable-diffusion/`
- **ComfyUI** : `<dossier-comfyui>/models/checkpoints/`

### Étape 3 — Exemples de configuration `.env.local`

Vous pouvez combiner plusieurs blocs dans le même `.env.local` puis basculer librement de moteur directement depuis le sélecteur de la modale IA.

#### Mode Cloud Gratuit — Cloudflare Workers AI (sans CB, 10 000 Neurons/jour)
```env
AI_PROVIDER=cloudflare
CLOUDFLARE_ACCOUNT_ID=votre_account_id
CLOUDFLARE_API_TOKEN=votre_token_workers_ai
CLOUDFLARE_IMAGE_MODEL=@cf/black-forest-labs/flux-2-klein-9b
```

#### Mode Cloud — Gemini & OpenAI
```env
AI_PROVIDER=gemini
GEMINI_API_KEY=AIzaSy...
GEMINI_IMAGE_MODEL=gemini-2.5-flash-image
OPENAI_API_KEY=sk-...
OPENAI_IMAGE_MODEL=gpt-image-1
```

#### Mode IA Locale — Forge / Automatic1111
```env
AI_PROVIDER=sd-webui
SD_WEBUI_URL=http://127.0.0.1:7860
SD_WEBUI_STEPS=24
SD_WEBUI_CFG_SCALE=7
SD_WEBUI_SIZE=512
```

#### Mode IA Locale — ComfyUI (standard ou workflow personnalisé)
```env
AI_PROVIDER=comfyui
COMFYUI_URL=http://127.0.0.1:8188
# Laissez vide pour utiliser le premier checkpoint détecté automatiquement
COMFYUI_CHECKPOINT=dreamshaperXL_v21TurboDPMSDE.safetensors
# Optionnel : chemin vers un workflow exporté via "Save (API Format)"
COMFYUI_WORKFLOW_PATH=
```

#### Mode IA Locale — Serveur compatible OpenAI Images (LocalAI, Fooocus-API…)
```env
AI_PROVIDER=openai-compatible
LOCAL_OPENAI_URL=http://127.0.0.1:8080/v1
LOCAL_OPENAI_API_KEY=
LOCAL_OPENAI_MODEL=sdxl
# Optionnel : en-têtes JSON supplémentaires
LOCAL_OPENAI_HEADERS=
```

---

## 6. Utiliser n'importe quelle IA sur la version Web (BYOK & `.env.local`)

La version déployée sur **GitHub Pages** fonctionne en mode **BYOK (Bring Your Own Key)** 100 % côté client : aucune clé API personnelle n'est embarquée dans le site et aucune donnée ne transite par un serveur intermédiaire de l'application.

### Importer, modifier et enregistrer son `.env.local` en toute sécurité
1. Cliquez sur le bouton **IA** d'une compétence puis ouvrez l'onglet **Config / .env** (ou l'icône engrenage en haut à droite).
2. Cliquez sur **Charger un `.env.local`** (ou glissez-déposez votre fichier directement dans la zone). Le fichier est parsé **localement en mémoire** dans votre navigateur.
3. Modifiez librement vos clés, vos noms de modèles (champs libres pour tester n'importe quel nouveau modèle), vos URLs ou vos en-têtes JSON personnalisés, puis cliquez sur **Tester la connexion** (sans consommer de génération d'image).
4. Choisissez votre niveau de persistance :
   - **Session RAM (`sessionStorage`, par défaut)** : vos clés sont effacées dès la fermeture de l'onglet (le plus sécurisé).
   - **Mémoriser (`localStorage`)** : conservé uniquement sur votre appareil. Un bouton rouge **Effacer toutes les clés** permet de tout purger en un clic.
5. Cliquez sur **Enregistrer / Réécrire `.env.local`** :
   - Sur **Chrome / Edge** (File System Access API), le fichier ouvert est réécrit directement sur votre disque en conservant vos commentaires.
   - Sur **Firefox / Safari**, un fichier `.env.local` mis à jour est téléchargé localement.
   - En mode **Historique**, les icônes HD (`512×512`) générées depuis GitHub Pages sont archivées dans la base **IndexedDB** locale de votre navigateur.

### Connecter Forge / Automatic1111 ou ComfyUI local depuis GitHub Pages (flags CORS)
Un navigateur bloque par défaut les requêtes d'un site HTTPS (GitHub Pages) vers `http://127.0.0.1` tant que votre serveur local n'autorise pas CORS. Ajoutez simplement le flag officiel au lancement :

- **Stable Diffusion WebUI Forge / Automatic1111** (dans `webui-user.bat` sur Windows ou `webui-user.sh` sur Linux/macOS) :
  ```bat
  set COMMANDLINE_ARGS=--api --cors-allow-origins=*
  ```
- **ComfyUI** :
  ```bash
  python main.py --enable-cors-header
  ```

### Utiliser Cloudflare Workers AI (FLUX.2 Gratuit) depuis GitHub Pages
En mode local (`npm run dev`), le middleware Vite relaie directement vos requêtes vers Cloudflare sans aucune configuration supplémentaire.  
Sur **GitHub Pages**, `api.cloudflare.com` refuse les requêtes directes navigateur (CORS). Pour utiliser votre quota gratuit Cloudflare (10 000 Neurons/jour) depuis le Web, déployez ce mini **Cloudflare Worker** gratuit (Dashboard Cloudflare → **Workers & Pages → Create Worker**), puis collez son URL (`https://mon-proxy.mon-compte.workers.dev`) dans `CLOUDFLARE_PROXY_URL` :

```js
export default {
  async fetch(request) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    const accountId = url.searchParams.get('accountId');
    const model = url.searchParams.get('model') || '@cf/black-forest-labs/flux-2-klein-9b';
    if (!accountId || !/^@cf\/[a-zA-Z0-9._/-]+$/.test(model)) {
      return new Response(JSON.stringify({ error: 'accountId ou model invalide' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    const headers = new Headers({ Authorization: request.headers.get('Authorization') || '' });
    const ct = request.headers.get('Content-Type');
    if (ct) headers.set('Content-Type', ct);
    const upstream = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`, {
      method: 'POST', headers, body: request.body,
    });
    const respHeaders = new Headers(upstream.headers);
    Object.entries(cors).forEach(([k, v]) => respHeaders.set(k, v));
    return new Response(upstream.body, { status: upstream.status, headers: respHeaders });
  },
};
```

