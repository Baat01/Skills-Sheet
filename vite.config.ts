import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_SHEETS_DIR = path.resolve(__dirname, 'local-sheets');
const SKILL_LIBRARY_FILENAME = '_skill-library.json';
const MAX_BODY_BYTES = 30 * 1024 * 1024; // 30 Mo (fiches + images de référence base64)
const LOCAL_PING_TIMEOUT_MS = 800;
const COMFY_POLL_TIMEOUT_MS = 600_000; // 600 s pour supporter ComfyUI en mode --cpu
const COMFY_POLL_INTERVAL_MS = 750;
const DEFAULT_CLOUDFLARE_MODEL = '@cf/black-forest-labs/flux-2-klein-9b';

type LocalAiProvider =
  | 'cloudflare'
  | 'gemini'
  | 'openai'
  | 'sd-webui'
  | 'comfyui'
  | 'openai-compatible';

type StylePreset = 'dark-fantasy' | 'shinobi-ink' | 'custom';

interface ProviderCapabilityStatus {
  id: LocalAiProvider;
  kind: 'cloud' | 'local';
  label: string;
  configured: boolean;
  reachable?: boolean;
  ready: boolean;
  model?: string;
  endpoint?: string;
  detail?: string;
  supportsReferences: 'native' | 'img2img' | 'none';
}

interface AllAiConfigs {
  defaultProvider: LocalAiProvider;
  cloudflare: {
    accountId: string;
    apiToken: string;
    model: string;
  };
  gemini: {
    apiKey: string;
    model: string;
  };
  openai: {
    apiKey: string;
    model: string;
  };
  sdWebui: {
    url: string;
    steps: number;
    cfgScale: number;
    size: number;
  };
  comfyui: {
    url: string;
    checkpoint: string;
    workflowPath: string;
  };
  openaiCompatible: {
    url: string;
    apiKey: string;
    model: string;
  };
}

const VALID_AI_PROVIDERS: readonly LocalAiProvider[] = [
  'cloudflare',
  'gemini',
  'openai',
  'sd-webui',
  'comfyui',
  'openai-compatible',
];

const DEFAULT_SD_NEGATIVE_PROMPT =
  'text, letters, words, typography, numbers, digits, watermark, signature, logo, frame, border, bezel, ornamental border, UI overlay, blurry, out of focus, lowres, jpeg artifacts, cropped, deformed, bad anatomy';

function parseProviderId(raw: unknown): LocalAiProvider | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  return (VALID_AI_PROVIDERS as readonly string[]).includes(normalized)
    ? (normalized as LocalAiProvider)
    : null;
}

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function parseIntInRange(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const num = Number.parseInt((raw ?? '').trim(), 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function parseFloatInRange(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const num = Number.parseFloat((raw ?? '').trim());
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function getAllAiConfigs(mode: string): AllAiConfigs {
  // Chargement sans préfixe VITE_ : strictement côté serveur Node, jamais exposé dans dist/
  const env = loadEnv(mode, process.cwd(), '');
  const defaultProvider = parseProviderId(env.AI_PROVIDER) ?? 'gemini';

  return {
    defaultProvider,
    cloudflare: {
      accountId: (env.CLOUDFLARE_ACCOUNT_ID ?? '').trim(),
      apiToken: (env.CLOUDFLARE_API_TOKEN ?? '').trim(),
      model:
        (env.CLOUDFLARE_IMAGE_MODEL ?? DEFAULT_CLOUDFLARE_MODEL).trim() ||
        DEFAULT_CLOUDFLARE_MODEL,
    },
    gemini: {
      apiKey: (env.GEMINI_API_KEY ?? '').trim(),
      model:
        (env.GEMINI_IMAGE_MODEL ?? 'gemini-2.5-flash-image').trim() ||
        'gemini-2.5-flash-image',
    },
    openai: {
      apiKey: (env.OPENAI_API_KEY ?? '').trim(),
      model:
        (env.OPENAI_IMAGE_MODEL ?? 'gpt-image-1').trim() || 'gpt-image-1',
    },
    sdWebui: {
      url: stripTrailingSlash(env.SD_WEBUI_URL || 'http://127.0.0.1:7860'),
      steps: parseIntInRange(env.SD_WEBUI_STEPS, 24, 1, 150),
      cfgScale: parseFloatInRange(env.SD_WEBUI_CFG_SCALE, 7, 1, 30),
      size: parseIntInRange(env.SD_WEBUI_SIZE, 512, 256, 1024),
    },
    comfyui: {
      url: stripTrailingSlash(env.COMFYUI_URL || 'http://127.0.0.1:8188'),
      checkpoint: (env.COMFYUI_CHECKPOINT ?? '').trim(),
      workflowPath: (env.COMFYUI_WORKFLOW_PATH ?? '').trim(),
    },
    openaiCompatible: {
      url: stripTrailingSlash(
        env.LOCAL_OPENAI_URL || 'http://127.0.0.1:8080/v1'
      ),
      apiKey: (env.LOCAL_OPENAI_API_KEY ?? '').trim(),
      model: (env.LOCAL_OPENAI_MODEL ?? '').trim(),
    },
  };
}

async function probeSdWebui(
  cfg: AllAiConfigs['sdWebui']
): Promise<ProviderCapabilityStatus> {
  const base: ProviderCapabilityStatus = {
    id: 'sd-webui',
    kind: 'local',
    label: 'Forge / A1111',
    configured: Boolean(cfg.url),
    reachable: false,
    ready: false,
    endpoint: cfg.url,
    supportsReferences: 'img2img',
  };

  if (!cfg.url) {
    return { ...base, detail: 'SD_WEBUI_URL non renseignée dans .env.local' };
  }

  try {
    const res = await fetch(`${cfg.url}/sdapi/v1/sd-models`, {
      method: 'GET',
      signal: AbortSignal.timeout(LOCAL_PING_TIMEOUT_MS),
    });

    if (res.ok) {
      const models = (await res.json().catch(() => null)) as Array<{
        title?: string;
        model_name?: string;
      }> | null;
      const count = Array.isArray(models) ? models.length : 0;
      const firstModel =
        Array.isArray(models) && models[0]
          ? models[0].model_name || models[0].title
          : undefined;
      return {
        ...base,
        reachable: true,
        ready: true,
        model: firstModel,
        detail:
          count > 0
            ? `Serveur détecté (${count} modèle${count > 1 ? 's' : ''})`
            : 'Serveur détecté',
      };
    }

    if (res.status === 404 || res.status === 405) {
      return {
        ...base,
        reachable: false,
        ready: false,
        detail: 'Serveur actif mais API désactivée (ajoutez --api)',
      };
    }

    return {
      ...base,
      reachable: false,
      ready: false,
      detail: `Réponse inattendue HTTP ${res.status}`,
    };
  } catch {
    return {
      ...base,
      reachable: false,
      ready: false,
      detail: `Hors ligne (${cfg.url})`,
    };
  }
}

async function probeComfyUi(
  cfg: AllAiConfigs['comfyui']
): Promise<ProviderCapabilityStatus> {
  const base: ProviderCapabilityStatus = {
    id: 'comfyui',
    kind: 'local',
    label: 'ComfyUI',
    configured: Boolean(cfg.url),
    reachable: false,
    ready: false,
    model: cfg.checkpoint || (cfg.workflowPath ? 'Workflow personnalisé' : undefined),
    endpoint: cfg.url,
    supportsReferences: 'none',
  };

  if (!cfg.url) {
    return { ...base, detail: 'COMFYUI_URL non renseignée dans .env.local' };
  }

  try {
    const res = await fetch(`${cfg.url}/system_stats`, {
      method: 'GET',
      signal: AbortSignal.timeout(LOCAL_PING_TIMEOUT_MS),
    });

    if (res.ok) {
      return {
        ...base,
        reachable: true,
        ready: true,
        detail: cfg.workflowPath
          ? 'Serveur détecté (workflow personnalisé)'
          : 'Serveur ComfyUI détecté',
      };
    }

    return {
      ...base,
      reachable: false,
      ready: false,
      detail: `Réponse inattendue HTTP ${res.status}`,
    };
  } catch {
    return {
      ...base,
      reachable: false,
      ready: false,
      detail: `Hors ligne (${cfg.url})`,
    };
  }
}

async function probeOpenAiCompatible(
  cfg: AllAiConfigs['openaiCompatible']
): Promise<ProviderCapabilityStatus> {
  const base: ProviderCapabilityStatus = {
    id: 'openai-compatible',
    kind: 'local',
    label: 'OpenAI-compat.',
    configured: Boolean(cfg.url),
    reachable: false,
    ready: false,
    model: cfg.model || undefined,
    endpoint: cfg.url,
    supportsReferences: 'none',
  };

  if (!cfg.url) {
    return {
      ...base,
      detail: 'LOCAL_OPENAI_URL non renseignée dans .env.local',
    };
  }

  try {
    const headers: Record<string, string> = {};
    if (cfg.apiKey) {
      headers.Authorization = `Bearer ${cfg.apiKey}`;
    }

    const res = await fetch(`${cfg.url}/models`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(LOCAL_PING_TIMEOUT_MS),
    });

    if (res.ok) {
      return {
        ...base,
        reachable: true,
        ready: true,
        detail: 'Serveur local détecté',
      };
    }

    if (res.status === 401 || res.status === 403) {
      return {
        ...base,
        reachable: true,
        ready: Boolean(cfg.apiKey),
        detail: 'Serveur détecté (vérifiez LOCAL_OPENAI_API_KEY)',
      };
    }

    // Certains serveurs compatibles n'exposent pas /models mais répondent en HTTP
    if (res.status === 404) {
      return {
        ...base,
        reachable: true,
        ready: true,
        detail: 'Serveur actif (endpoint /models absent)',
      };
    }

    return {
      ...base,
      reachable: false,
      ready: false,
      detail: `Réponse inattendue HTTP ${res.status}`,
    };
  } catch {
    return {
      ...base,
      reachable: false,
      ready: false,
      detail: `Hors ligne (${cfg.url})`,
    };
  }
}

async function detectAllCapabilities(
  mode: string,
  options?: { liveProbe?: boolean }
): Promise<{
  available: true;
  aiAvailable: boolean;
  aiProvider: LocalAiProvider;
  aiModel?: string;
  providers: ProviderCapabilityStatus[];
}> {
  const cfg = getAllAiConfigs(mode);

  const cfHasAccount = cfg.cloudflare.accountId.length > 0;
  const cfHasToken = cfg.cloudflare.apiToken.length > 0;
  const cfReady = cfHasAccount && cfHasToken;
  const cfSupportsRefs: 'native' | 'none' = cfg.cloudflare.model
    .toLowerCase()
    .includes('flux-2')
    ? 'native'
    : 'none';

  const cloudflareStatus: ProviderCapabilityStatus = {
    id: 'cloudflare',
    kind: 'cloud',
    label: 'Cloudflare (FLUX.2 Gratuit)',
    configured: cfReady,
    ready: cfReady,
    model: cfg.cloudflare.model,
    detail: cfReady
      ? 'Compte & token Cloudflare Workers AI détectés'
      : !cfHasAccount && !cfHasToken
        ? 'CLOUDFLARE_ACCOUNT_ID et CLOUDFLARE_API_TOKEN absents dans .env.local'
        : !cfHasAccount
          ? 'CLOUDFLARE_ACCOUNT_ID absent dans .env.local'
          : 'CLOUDFLARE_API_TOKEN absent dans .env.local',
    supportsReferences: cfSupportsRefs,
  };

  const geminiStatus: ProviderCapabilityStatus = {
    id: 'gemini',
    kind: 'cloud',
    label: 'Gemini',
    configured: cfg.gemini.apiKey.length > 0,
    ready: cfg.gemini.apiKey.length > 0,
    model: cfg.gemini.model,
    detail:
      cfg.gemini.apiKey.length > 0
        ? 'Clé GEMINI_API_KEY détectée'
        : 'GEMINI_API_KEY absente dans .env.local',
    supportsReferences: 'native',
  };

  const openaiStatus: ProviderCapabilityStatus = {
    id: 'openai',
    kind: 'cloud',
    label: 'OpenAI',
    configured: cfg.openai.apiKey.length > 0,
    ready: cfg.openai.apiKey.length > 0,
    model: cfg.openai.model,
    detail:
      cfg.openai.apiKey.length > 0
        ? 'Clé OPENAI_API_KEY détectée'
        : 'OPENAI_API_KEY absente dans .env.local',
    supportsReferences: 'native',
  };

  let localStatuses: ProviderCapabilityStatus[];
  if (options?.liveProbe) {
    localStatuses = await Promise.all([
      probeSdWebui(cfg.sdWebui),
      probeComfyUi(cfg.comfyui),
      probeOpenAiCompatible(cfg.openaiCompatible),
    ]);
  } else {
    localStatuses = [
      {
        id: 'sd-webui',
        kind: 'local',
        label: 'Forge / A1111',
        configured: Boolean(cfg.sdWebui.url),
        reachable: undefined,
        ready: false,
        endpoint: cfg.sdWebui.url,
        detail: `Serveur local (${cfg.sdWebui.url})`,
        supportsReferences: 'img2img',
      },
      {
        id: 'comfyui',
        kind: 'local',
        label: 'ComfyUI',
        configured: Boolean(cfg.comfyui.url),
        reachable: undefined,
        ready: false,
        model: cfg.comfyui.checkpoint || undefined,
        endpoint: cfg.comfyui.url,
        detail: `Serveur local (${cfg.comfyui.url})`,
        supportsReferences: 'none',
      },
      {
        id: 'openai-compatible',
        kind: 'local',
        label: 'OpenAI-compat.',
        configured: Boolean(cfg.openaiCompatible.url),
        reachable: undefined,
        ready: false,
        model: cfg.openaiCompatible.model || undefined,
        endpoint: cfg.openaiCompatible.url,
        detail: `Serveur local (${cfg.openaiCompatible.url})`,
        supportsReferences: 'none',
      },
    ];
  }

  const providers: ProviderCapabilityStatus[] = [
    cloudflareStatus,
    geminiStatus,
    openaiStatus,
    ...localStatuses,
  ];
  const defaultStatus =
    providers.find((p) => p.id === cfg.defaultProvider) ?? geminiStatus;

  return {
    available: true,
    aiAvailable: defaultStatus.ready || providers.some((p) => p.ready),
    aiProvider: cfg.defaultProvider,
    aiModel: defaultStatus.model,
    providers,
  };
}

function sanitizeSlug(raw: unknown): string {
  const str = typeof raw === 'string' ? raw : '';
  const cleaned = str
    .replace(/[œŒ]/g, 'oe')
    .replace(/[æÆ]/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\.json$/i, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  if (!cleaned || cleaned.startsWith('_')) {
    return `fiche-${Date.now().toString(36)}`;
  }
  return cleaned;
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error('Corps de requête trop volumineux.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8');
        resolve(raw.trim().length > 0 ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON invalide dans le corps de la requête.'));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

function parseDataUrlImage(
  dataUrl: string
): { mimeType: string; data: string } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim()
  );
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function buildRpgIconPrompt(input: {
  skillName: string;
  rawText: string;
  instructions: string;
  stylePreset: StylePreset;
  referenceCount: number;
}): string {
  const styleDirection =
    input.stylePreset === 'shinobi-ink'
      ? 'Visual style: stylized anime / shinobi RPG ability icon, crisp expressive sumi-e ink brush strokes with vibrant elemental washes, bold colors, clean dynamic focal silhouette on a bright-contrasting or atmospheric neutral background.'
      : input.stylePreset === 'dark-fantasy'
        ? 'Visual style: rich dark-fantasy RPG ability icon digital painting (inspired by classic tabletop & ARPG skill icons), dramatic chiaroscuro rim lighting, luminous arcane or elemental effects against a deep dark atmospheric background.'
        : 'Visual style: follow the user art direction closely while maintaining crisp tabletop RPG ability icon readability.';

  const lines: string[] = [
    'Generate a single square 1:1 RPG ability/skill icon artwork.',
    'Composition requirements:',
    '- Centered, bold, immediately recognizable iconic motif with strong contrast and clear silhouette.',
    '- Designed to remain crisp and legible even when scaled down to 56x56 pixels.',
    '- Full-bleed edge-to-edge artwork filling the entire square canvas.',
    '- STRICT PROHIBITIONS: NO text, NO letters, NO numbers, NO runes resembling words, NO UI badges, NO watermarks, and ABSOLUTELY NO border, bezel, or ornamental frame around the edges (the app renders its own metallic frame).',
    styleDirection,
  ];

  if (input.skillName.trim().length > 0) {
    lines.push(`Skill name: ${input.skillName.trim()}`);
  }
  if (input.rawText.trim().length > 0) {
    lines.push(`Skill concept / lore:\n${input.rawText.trim()}`);
  }
  if (input.instructions.trim().length > 0) {
    lines.push(`Additional artistic instructions:\n${input.instructions.trim()}`);
  }
  if (input.referenceCount > 0) {
    lines.push(
      `Use the ${input.referenceCount} attached reference image(s) as visual inspiration for motif, color palette, or character/item appearance, adapted into a clean borderless square RPG skill icon.`
    );
  }

  return lines.join('\n\n');
}

function buildDiffusionPositivePrompt(input: {
  skillName: string;
  rawText: string;
  instructions: string;
  stylePreset: StylePreset;
}): string {
  const styleTags =
    input.stylePreset === 'shinobi-ink'
      ? 'stylized anime shinobi RPG skill icon, expressive sumi-e ink strokes, vibrant elemental wash, crisp bold silhouette, high contrast, centered emblem, full bleed square illustration, no border, no text'
      : input.stylePreset === 'dark-fantasy'
        ? 'dark fantasy RPG ability icon, digital painting, dramatic rim lighting, arcane glowing energy, deep dark atmospheric background, centered iconic emblem, sharp contrast, crisp readable at 56px, full bleed square artwork, no border, no text'
        : 'RPG ability skill icon, centered bold iconic motif, strong contrast, crisp silhouette, full bleed square artwork, no border, no text';

  const parts: string[] = [styleTags];
  if (input.skillName.trim()) {
    parts.push(input.skillName.trim());
  }
  if (input.rawText.trim()) {
    const compactConcept = input.rawText
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 260);
    if (compactConcept.toLowerCase() !== input.skillName.trim().toLowerCase()) {
      parts.push(compactConcept);
    }
  }
  if (input.instructions.trim()) {
    parts.push(input.instructions.trim());
  }

  return parts.join(', ');
}

async function generateWithGemini(
  cfg: AllAiConfigs['gemini'],
  prompt: string,
  references: Array<{ mimeType: string; data: string }>
): Promise<{ imageDataUrl: string; model: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: prompt }];

  for (const ref of references) {
    parts.push({
      inlineData: {
        mimeType: ref.mimeType,
        data: ref.data,
      },
    });
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
      },
    }),
  });

  const payload = (await response.json().catch(() => null)) as {
    error?: { message?: string; status?: string };
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { mimeType?: string; data?: string };
          inline_data?: { mime_type?: string; data?: string };
          text?: string;
        }>;
      };
    }>;
  } | null;

  if (!response.ok) {
    const apiMsg = payload?.error?.message ?? `HTTP ${response.status}`;
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Clé GEMINI_API_KEY refusée ou invalide (${apiMsg}).`);
    }
    if (response.status === 429) {
      throw new Error(
        `Quota Gemini dépassé ou limite de requêtes atteinte (${apiMsg}).`
      );
    }
    if (response.status === 404) {
      throw new Error(
        `Modèle Gemini "${cfg.model}" introuvable (${apiMsg}). Vérifiez GEMINI_IMAGE_MODEL dans .env.local.`
      );
    }
    throw new Error(`Erreur API Gemini : ${apiMsg}`);
  }

  const candidateParts = payload?.candidates?.[0]?.content?.parts ?? [];
  for (const part of candidateParts) {
    const inline = part.inlineData;
    if (inline?.data) {
      const mime = inline.mimeType || 'image/png';
      return {
        imageDataUrl: `data:${mime};base64,${inline.data}`,
        model: cfg.model,
      };
    }
    const snakeInline = part.inline_data;
    if (snakeInline?.data) {
      const mime = snakeInline.mime_type || 'image/png';
      return {
        imageDataUrl: `data:${mime};base64,${snakeInline.data}`,
        model: cfg.model,
      };
    }
  }

  throw new Error(
    `Le modèle Gemini "${cfg.model}" n'a renvoyé aucune image (vérifiez que ce modèle supporte la génération d'images).`
  );
}

async function generateWithOpenAi(
  cfg: AllAiConfigs['openai'],
  prompt: string,
  references: Array<{ mimeType: string; data: string }>
): Promise<{ imageDataUrl: string; model: string }> {
  let response: Response;

  if (references.length > 0) {
    const form = new FormData();
    form.append('model', cfg.model);
    form.append('prompt', prompt);
    form.append('size', '1024x1024');

    references.forEach((ref, index) => {
      const bytes = Buffer.from(ref.data, 'base64');
      const ext = ref.mimeType.includes('png')
        ? 'png'
        : ref.mimeType.includes('webp')
          ? 'webp'
          : 'jpg';
      const blob = new Blob([bytes], { type: ref.mimeType });
      form.append('image[]', blob, `reference-${index + 1}.${ext}`);
    });

    response = await fetch('https://api.openai.com/v1/images/edits', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      signal: AbortSignal.timeout(60_000),
      body: form,
    });
  } else {
    const body: Record<string, unknown> = {
      model: cfg.model,
      prompt,
      size: '1024x1024',
      n: 1,
    };
    if (!cfg.model.startsWith('gpt-image')) {
      body.response_format = 'b64_json';
    }

    response = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      signal: AbortSignal.timeout(60_000),
      body: JSON.stringify(body),
    });
  }

  const payload = (await response.json().catch(() => null)) as {
    error?: { message?: string };
    data?: Array<{ b64_json?: string; url?: string }>;
  } | null;

  if (!response.ok) {
    const apiMsg = payload?.error?.message ?? `HTTP ${response.status}`;
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Clé OPENAI_API_KEY refusée ou invalide (${apiMsg}).`);
    }
    if (response.status === 429) {
      throw new Error(`Quota OpenAI dépassé (${apiMsg}).`);
    }
    if (response.status === 404) {
      throw new Error(`Modèle OpenAI "${cfg.model}" introuvable (${apiMsg}).`);
    }
    throw new Error(`Erreur API OpenAI : ${apiMsg}`);
  }

  const first = payload?.data?.[0];
  if (first?.b64_json) {
    return {
      imageDataUrl: `data:image/png;base64,${first.b64_json}`,
      model: cfg.model,
    };
  }

  if (first?.url) {
    const imgRes = await fetch(first.url, {
      signal: AbortSignal.timeout(30_000),
    });
    if (imgRes.ok) {
      const buf = Buffer.from(await imgRes.arrayBuffer());
      const mime = imgRes.headers.get('content-type') || 'image/png';
      return {
        imageDataUrl: `data:${mime};base64,${buf.toString('base64')}`,
        model: cfg.model,
      };
    }
  }

  throw new Error("L'API OpenAI n'a renvoyé aucune image exploitable.");
}

async function generateWithSdWebui(
  cfg: AllAiConfigs['sdWebui'],
  positivePrompt: string,
  references: Array<{ mimeType: string; data: string }>
): Promise<{ imageDataUrl: string; model: string }> {
  const isImg2Img = references.length > 0;
  const endpoint = `${cfg.url}/sdapi/v1/${isImg2Img ? 'img2img' : 'txt2img'}`;

  const body: Record<string, unknown> = {
    prompt: positivePrompt,
    negative_prompt: DEFAULT_SD_NEGATIVE_PROMPT,
    steps: cfg.steps,
    cfg_scale: cfg.cfgScale,
    width: cfg.size,
    height: cfg.size,
    batch_size: 1,
    n_iter: 1,
  };

  if (isImg2Img) {
    body.init_images = [
      `data:${references[0].mimeType};base64,${references[0].data}`,
    ];
    body.denoising_strength = 0.65;
    body.resize_mode = 1;
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      `Impossible de joindre Stable Diffusion WebUI (Forge / Automatic1111) sur ${cfg.url}. Vérifiez que le serveur local est démarré avec le flag --api dans webui-user.bat / webui-user.sh.`
    );
  }

  if (response.status === 404 || response.status === 405) {
    throw new Error(
      `L'API Stable Diffusion WebUI semble désactivée sur ${cfg.url} (HTTP ${response.status}). Ajoutez --api dans COMMANDLINE_ARGS (webui-user.bat ou webui-user.sh) puis relancez Forge/A1111.`
    );
  }

  const payload = (await response.json().catch(() => null)) as {
    images?: string[];
    info?: string;
    detail?: string;
    error?: string;
  } | null;

  if (!response.ok) {
    const detail = payload?.detail || payload?.error || `HTTP ${response.status}`;
    throw new Error(`Erreur Stable Diffusion WebUI : ${detail}`);
  }

  const firstImage = payload?.images?.[0];
  if (!firstImage) {
    throw new Error(
      "Stable Diffusion WebUI n'a renvoyé aucune image (vérifiez qu'un checkpoint est bien chargé dans Forge/A1111)."
    );
  }

  let modelName = isImg2Img ? 'SD WebUI (img2img)' : 'SD WebUI (txt2img)';
  if (typeof payload?.info === 'string') {
    try {
      const parsedInfo = JSON.parse(payload.info) as { sd_model_name?: string };
      if (parsedInfo.sd_model_name) {
        modelName = `${parsedInfo.sd_model_name}${isImg2Img ? ' · img2img' : ''}`;
      }
    } catch {
      // Info optionnelle
    }
  }

  const dataUrl = firstImage.startsWith('data:')
    ? firstImage
    : `data:image/png;base64,${firstImage.replace(/^.*,/, '')}`;

  return { imageDataUrl: dataUrl, model: modelName };
}

function replaceWorkflowPlaceholders(
  node: unknown,
  replacements: { prompt: string; negativePrompt: string; seed: number }
): unknown {
  if (typeof node === 'string') {
    if (node === '{{SEED}}') {
      return replacements.seed;
    }
    return node
      .replace(/\{\{PROMPT\}\}/g, replacements.prompt)
      .replace(/\{\{NEGATIVE_PROMPT\}\}/g, replacements.negativePrompt)
      .replace(/\{\{SEED\}\}/g, String(replacements.seed));
  }
  if (Array.isArray(node)) {
    return node.map((item) => replaceWorkflowPlaceholders(item, replacements));
  }
  if (typeof node === 'object' && node !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(node)) {
      out[key] = replaceWorkflowPlaceholders(val, replacements);
    }
    return out;
  }
  return node;
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithComfyUi(
  cfg: AllAiConfigs['comfyui'],
  positivePrompt: string
): Promise<{ imageDataUrl: string; model: string }> {
  const seed = Math.floor(Math.random() * 2_147_483_646) + 1;
  let workflow: Record<string, unknown>;
  let modelLabel = 'ComfyUI';

  if (cfg.workflowPath) {
    const resolvedPath = path.isAbsolute(cfg.workflowPath)
      ? cfg.workflowPath
      : path.resolve(process.cwd(), cfg.workflowPath);
    let rawWorkflow: string;
    try {
      rawWorkflow = await fs.readFile(resolvedPath, 'utf-8');
    } catch {
      throw new Error(
        `Workflow ComfyUI introuvable : "${cfg.workflowPath}". Vérifiez COMFYUI_WORKFLOW_PATH dans .env.local.`
      );
    }

    // Autorise aussi {{SEED}} non guillemeté dans le JSON avant le JSON.parse
    const preProcessed = rawWorkflow.replace(
      /(:\s*)\{\{SEED\}\}/g,
      `$1${seed}`
    );

    let parsed: unknown;
    try {
      parsed = JSON.parse(preProcessed);
    } catch {
      throw new Error(
        `Le fichier workflow ComfyUI "${cfg.workflowPath}" n'est pas un JSON API valide (exportez-le via « Save (API Format) » dans ComfyUI).`
      );
    }

    const hydrated = replaceWorkflowPlaceholders(parsed, {
      prompt: positivePrompt,
      negativePrompt: DEFAULT_SD_NEGATIVE_PROMPT,
      seed,
    });

    if (
      typeof hydrated !== 'object' ||
      hydrated === null ||
      Array.isArray(hydrated)
    ) {
      throw new Error(
        'Le workflow ComfyUI doit être un objet JSON au format API (clé = ID de nœud).'
      );
    }
    workflow = hydrated as Record<string, unknown>;
    modelLabel = `Workflow (${path.basename(cfg.workflowPath)})`;
  } else {
    let checkpointName = cfg.checkpoint;
    if (!checkpointName) {
      let infoRes: Response;
      try {
        infoRes = await fetch(
          `${cfg.url}/object_info/CheckpointLoaderSimple`,
          {
            method: 'GET',
            signal: AbortSignal.timeout(10_000),
          }
        );
      } catch {
        throw new Error(
          `Impossible de joindre ComfyUI sur ${cfg.url}. Vérifiez que ComfyUI est démarré (port par défaut 8188).`
        );
      }

      if (!infoRes.ok) {
        throw new Error(
          `Impossible d'interroger les checkpoints ComfyUI sur ${cfg.url} (HTTP ${infoRes.status}).`
        );
      }

      const infoData = (await infoRes.json().catch(() => null)) as {
        CheckpointLoaderSimple?: {
          input?: {
            required?: {
              ckpt_name?: [unknown];
            };
          };
        };
      } | null;

      const rawList =
        infoData?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0];
      const checkpoints = Array.isArray(rawList)
        ? rawList.filter((item): item is string => typeof item === 'string')
        : [];

      if (checkpoints.length === 0) {
        throw new Error(
          `Aucun checkpoint installé dans ComfyUI (${cfg.url}). Téléchargez un modèle .safetensors dans ComfyUI/models/checkpoints/ ou renseignez COMFYUI_CHECKPOINT / COMFYUI_WORKFLOW_PATH dans .env.local.`
        );
      }
      checkpointName = checkpoints[0];
    }

    modelLabel = checkpointName;
    workflow = {
      '1': {
        class_type: 'CheckpointLoaderSimple',
        inputs: { ckpt_name: checkpointName },
      },
      '2': {
        class_type: 'CLIPTextEncode',
        inputs: { text: positivePrompt, clip: ['1', 1] },
      },
      '3': {
        class_type: 'CLIPTextEncode',
        inputs: { text: DEFAULT_SD_NEGATIVE_PROMPT, clip: ['1', 1] },
      },
      '4': {
        class_type: 'EmptyLatentImage',
        inputs: { width: 512, height: 512, batch_size: 1 },
      },
      '5': {
        class_type: 'KSampler',
        inputs: {
          seed,
          steps: 24,
          cfg: 7,
          sampler_name: 'euler',
          scheduler: 'normal',
          denoise: 1,
          model: ['1', 0],
          positive: ['2', 0],
          negative: ['3', 0],
          latent_image: ['4', 0],
        },
      },
      '6': {
        class_type: 'VAEDecode',
        inputs: { samples: ['5', 0], vae: ['1', 2] },
      },
      '7': {
        class_type: 'SaveImage',
        inputs: { filename_prefix: 'jdr_skill_icon', images: ['6', 0] },
      },
    };
  }

  let queueRes: Response;
  try {
    queueRes = await fetch(`${cfg.url}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        prompt: workflow,
        client_id: `jdr-sheet-builder-${Date.now()}`,
      }),
    });
  } catch {
    throw new Error(
      `Impossible de joindre ComfyUI sur ${cfg.url}. Vérifiez que ComfyUI est bien démarré (port par défaut 8188).`
    );
  }

  const queuePayload = (await queueRes.json().catch(() => null)) as {
    prompt_id?: string;
    error?: { message?: string; details?: string } | string;
    node_errors?: Record<string, unknown>;
  } | null;

  if (!queueRes.ok || !queuePayload?.prompt_id) {
    const errDetail =
      typeof queuePayload?.error === 'string'
        ? queuePayload.error
        : queuePayload?.error?.message ||
          queuePayload?.error?.details ||
          `HTTP ${queueRes.status}`;
    throw new Error(
      `ComfyUI a refusé le workflow : ${errDetail}. Vérifiez COMFYUI_CHECKPOINT ou votre workflow API.`
    );
  }

  const promptId = queuePayload.prompt_id;
  const deadline = Date.now() + COMFY_POLL_TIMEOUT_MS;
  let outputImage: { filename: string; subfolder: string; type: string } | null =
    null;

  while (Date.now() < deadline) {
    await delayMs(COMFY_POLL_INTERVAL_MS);

    const historyRes = await fetch(
      `${cfg.url}/history/${encodeURIComponent(promptId)}`,
      {
        method: 'GET',
        signal: AbortSignal.timeout(10_000),
      }
    ).catch(() => null);

    if (!historyRes || !historyRes.ok) continue;

    const historyJson = (await historyRes.json().catch(() => null)) as Record<
      string,
      {
        status?: { status_str?: string; completed?: boolean };
        outputs?: Record<
          string,
          {
            images?: Array<{
              filename?: string;
              subfolder?: string;
              type?: string;
            }>;
          }
        >;
      }
    > | null;

    const entry = historyJson?.[promptId];
    if (!entry) continue;

    if (entry.status?.status_str === 'error') {
      throw new Error(
        "ComfyUI a rencontré une erreur pendant l'exécution du workflow (consultez la console ComfyUI)."
      );
    }

    if (entry.outputs) {
      for (const nodeOutput of Object.values(entry.outputs)) {
        const first = nodeOutput?.images?.[0];
        if (first?.filename) {
          outputImage = {
            filename: first.filename,
            subfolder: first.subfolder ?? '',
            type: first.type ?? 'output',
          };
          break;
        }
      }
    }

    if (outputImage) break;
  }

  if (!outputImage) {
    throw new Error(
      `Délai dépassé (600 s) en attendant l'image générée par ComfyUI (prompt ${promptId}).`
    );
  }

  const viewParams = new URLSearchParams({
    filename: outputImage.filename,
    subfolder: outputImage.subfolder,
    type: outputImage.type,
  });

  const viewRes = await fetch(`${cfg.url}/view?${viewParams.toString()}`, {
    method: 'GET',
    signal: AbortSignal.timeout(30_000),
  });

  if (!viewRes.ok) {
    throw new Error(
      `Impossible de récupérer l'image générée sur ComfyUI /view (HTTP ${viewRes.status}).`
    );
  }

  const buf = Buffer.from(await viewRes.arrayBuffer());
  const mime = viewRes.headers.get('content-type') || 'image/png';
  return {
    imageDataUrl: `data:${mime};base64,${buf.toString('base64')}`,
    model: modelLabel,
  };
}

async function generateWithOpenAiCompatible(
  cfg: AllAiConfigs['openaiCompatible'],
  positivePrompt: string
): Promise<{ imageDataUrl: string; model: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (cfg.apiKey) {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }

  const body: Record<string, unknown> = {
    prompt: positivePrompt,
    size: '512x512',
    n: 1,
    response_format: 'b64_json',
  };
  if (cfg.model) {
    body.model = cfg.model;
  }

  let response: Response;
  try {
    response = await fetch(`${cfg.url}/images/generations`, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      `Impossible de joindre le serveur local OpenAI-compatible sur ${cfg.url}. Vérifiez LOCAL_OPENAI_URL dans .env.local et que votre serveur (LocalAI, Fooocus-API, etc.) est démarré.`
    );
  }

  const payload = (await response.json().catch(() => null)) as {
    error?: { message?: string } | string;
    data?: Array<{ b64_json?: string; url?: string }>;
  } | null;

  if (!response.ok) {
    const apiMsg =
      typeof payload?.error === 'string'
        ? payload.error
        : payload?.error?.message || `HTTP ${response.status}`;
    throw new Error(`Erreur serveur OpenAI-compatible : ${apiMsg}`);
  }

  const first = payload?.data?.[0];
  if (first?.b64_json) {
    return {
      imageDataUrl: `data:image/png;base64,${first.b64_json}`,
      model: cfg.model || 'OpenAI-compatible',
    };
  }

  if (first?.url) {
    const resolvedUrl = first.url.startsWith('http')
      ? first.url
      : new URL(first.url, `${cfg.url}/`).toString();
    const imgRes = await fetch(resolvedUrl, {
      signal: AbortSignal.timeout(30_000),
    });
    if (imgRes.ok) {
      const buf = Buffer.from(await imgRes.arrayBuffer());
      const mime = imgRes.headers.get('content-type') || 'image/png';
      return {
        imageDataUrl: `data:${mime};base64,${buf.toString('base64')}`,
        model: cfg.model || 'OpenAI-compatible',
      };
    }
  }

  throw new Error(
    "Le serveur OpenAI-compatible n'a renvoyé aucune image exploitable."
  );
}

function detectBase64ImageMime(base64: string): string {
  const head = base64.trim().slice(0, 16);
  if (head.startsWith('iVBORw0KGgo')) return 'image/png';
  if (head.startsWith('UklGR')) return 'image/webp';
  if (head.startsWith('R0lGOD')) return 'image/gif';
  if (head.startsWith('/9j/')) return 'image/jpeg';
  return 'image/jpeg';
}

function isSafeCloudflareModel(model: string): boolean {
  return (
    /^@cf\/[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)+$/.test(model) &&
    !model.includes('..')
  );
}

async function generateWithCloudflare(
  cfg: AllAiConfigs['cloudflare'],
  modelOverride: string | undefined,
  promptInput: {
    skillName: string;
    rawText: string;
    instructions: string;
    stylePreset: StylePreset;
  },
  references: Array<{ mimeType: string; data: string }>
): Promise<{ imageDataUrl: string; model: string }> {
  const effectiveModel =
    modelOverride && isSafeCloudflareModel(modelOverride)
      ? modelOverride
      : cfg.model;

  if (!isSafeCloudflareModel(effectiveModel)) {
    throw new Error(
      `Identifiant de modèle Cloudflare invalide : "${effectiveModel}". Attendu : @cf/<auteur>/<modele> (ex. @cf/black-forest-labs/flux-2-klein-9b).`
    );
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.accountId)}/ai/run/${effectiveModel}`;
  const isFlux2 = effectiveModel.toLowerCase().includes('flux-2');

  let response: Response;
  try {
    if (isFlux2) {
      const prompt = buildRpgIconPrompt({
        ...promptInput,
        referenceCount: references.length,
      });

      const form = new FormData();
      form.append('prompt', prompt);
      form.append('width', '512');
      form.append('height', '512');
      // Ne pas envoyer `steps` pour les modèles flux-2-klein (nombre d'étapes fixe à 4)

      references.slice(0, 4).forEach((ref, index) => {
        const bytes = Buffer.from(ref.data, 'base64');
        const ext = ref.mimeType.includes('png')
          ? 'png'
          : ref.mimeType.includes('webp')
            ? 'webp'
            : 'jpg';
        const blob = new Blob([bytes], { type: ref.mimeType });
        form.append(`input_image_${index}`, blob, `reference-${index}.${ext}`);
      });

      // Ne PAS forcer Content-Type ni ajouter cf-aig-gateway-id
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiToken}`,
        },
        signal: AbortSignal.timeout(90_000),
        body: form,
      });
    } else {
      const prompt = buildDiffusionPositivePrompt(promptInput);
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiToken}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({
          prompt,
          steps: 4,
        }),
      });
    }
  } catch {
    throw new Error(
      "Impossible de joindre Cloudflare Workers AI (api.cloudflare.com). Vérifiez votre connexion Internet ou réessayez dans un instant."
    );
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();

  if (!response.ok) {
    let apiMsg = `HTTP ${response.status}`;
    if (contentType.includes('application/json')) {
      const errPayload = (await response.json().catch(() => null)) as {
        errors?: Array<{ code?: number; message?: string }>;
        error?: string;
        message?: string;
      } | null;
      const firstErr = errPayload?.errors?.[0];
      apiMsg =
        firstErr?.message ||
        errPayload?.error ||
        errPayload?.message ||
        apiMsg;
    } else {
      const rawErr = (await response.text().catch(() => '')).trim();
      if (rawErr) apiMsg = rawErr.slice(0, 240);
    }

    const lowerMsg = apiMsg.toLowerCase();

    if (response.status === 401 || response.status === 403) {
      throw new Error(
        `Identifiants Cloudflare invalides ou permissions insuffisantes (${apiMsg}). Vérifiez CLOUDFLARE_ACCOUNT_ID et que votre CLOUDFLARE_API_TOKEN dispose de la permission « Workers AI : Read / Edit ».`
      );
    }
    if (
      response.status === 429 ||
      lowerMsg.includes('neuron') ||
      lowerMsg.includes('quota') ||
      lowerMsg.includes('daily limit') ||
      lowerMsg.includes('rate limit')
    ) {
      throw new Error(
        `Quota quotidien gratuit Cloudflare Workers AI atteint (10 000 Neurons/jour) ou limite de requêtes dépassée (${apiMsg}). Réessayez demain ou essayez un modèle plus léger (FLUX.2 Klein 4B ou FLUX.1 Schnell).`
      );
    }
    if (
      lowerMsg.includes('nsfw') ||
      lowerMsg.includes('safety') ||
      lowerMsg.includes('content') ||
      lowerMsg.includes('flagged') ||
      lowerMsg.includes('policy') ||
      lowerMsg.includes('blocked')
    ) {
      throw new Error(
        `Génération bloquée par le filtre de contenu Cloudflare (${apiMsg}). Reformulez légèrement la description ou les instructions.`
      );
    }
    if (response.status === 404) {
      throw new Error(
        `Compte ou modèle Cloudflare "${effectiveModel}" introuvable (${apiMsg}). Vérifiez CLOUDFLARE_ACCOUNT_ID et CLOUDFLARE_IMAGE_MODEL dans .env.local.`
      );
    }
    throw new Error(`Erreur Cloudflare Workers AI : ${apiMsg}`);
  }

  // Cas 1 : réponse binaire directe image/*
  if (contentType.startsWith('image/')) {
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length === 0) {
      throw new Error("Cloudflare Workers AI a renvoyé une image vide.");
    }
    const mime = contentType.split(';')[0].trim() || 'image/png';
    return {
      imageDataUrl: `data:${mime};base64,${buf.toString('base64')}`,
      model: effectiveModel,
    };
  }

  // Cas 2 : réponse JSON { result: { image: "<base64>" } }
  const payload = (await response.json().catch(() => null)) as {
    success?: boolean;
    result?: { image?: string } | string;
    image?: string;
    errors?: Array<{ message?: string }>;
  } | null;

  if (payload?.success === false) {
    const msg = payload.errors?.[0]?.message || 'Échec côté Cloudflare.';
    throw new Error(`Erreur Cloudflare Workers AI : ${msg}`);
  }

  const rawImage =
    typeof payload?.result === 'string'
      ? payload.result
      : payload?.result?.image ?? payload?.image;

  if (!rawImage || typeof rawImage !== 'string') {
    throw new Error(
      `Cloudflare Workers AI (${effectiveModel}) n'a renvoyé aucune image exploitable.`
    );
  }

  if (rawImage.startsWith('data:image/')) {
    return { imageDataUrl: rawImage, model: effectiveModel };
  }

  const cleanBase64 = rawImage.replace(/\s+/g, '');
  const mime = detectBase64ImageMime(cleanBase64);
  return {
    imageDataUrl: `data:${mime};base64,${cleanBase64}`,
    model: effectiveModel,
  };
}

function localSheetsSyncPlugin(mode: string): Plugin {
  return {
    name: 'local-sheets-dev-sync',
    apply: 'serve', // Actif uniquement pendant `vite dev`, jamais bundlé dans `dist/`
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlPath = (req.url ?? '').split('?')[0];

        if (
          !urlPath.startsWith('/api/local-sheets') &&
          urlPath !== '/api/local-capabilities' &&
          urlPath !== '/api/generate-icon'
        ) {
          next();
          return;
        }

        // GET /api/local-capabilities : détection en direct des fournisseurs Cloud + IA locales (ping 800ms)
        if (req.method === 'GET' && urlPath === '/api/local-capabilities') {
          const caps = await detectAllCapabilities(mode, { liveProbe: true });
          sendJson(res, 200, caps);
          return;
        }

        // GET /api/local-sheets : lit tous les .json de fiches + _skill-library.json + capacités rapides
        if (req.method === 'GET' && urlPath === '/api/local-sheets') {
          try {
            const caps = await detectAllCapabilities(mode, {
              liveProbe: false,
            });
            let entries: string[] = [];
            try {
              entries = await fs.readdir(LOCAL_SHEETS_DIR);
            } catch {
              sendJson(res, 200, {
                ...caps,
                sheets: [],
                savedSkills: [],
              });
              return;
            }

            const jsonFiles = entries
              .filter((name) => name.toLowerCase().endsWith('.json'))
              .sort((a, b) => a.localeCompare(b));

            const sheets: Array<{
              filename: string;
              slug: string;
              sheet: unknown;
            }> = [];
            let savedSkills: unknown[] = [];

            for (const filename of jsonFiles) {
              const fullPath = path.join(LOCAL_SHEETS_DIR, filename);
              try {
                const content = await fs.readFile(fullPath, 'utf-8');
                const parsed: unknown = JSON.parse(content);

                if (filename === SKILL_LIBRARY_FILENAME) {
                  if (Array.isArray(parsed)) {
                    savedSkills = parsed;
                  } else if (
                    typeof parsed === 'object' &&
                    parsed !== null &&
                    'savedSkills' in parsed &&
                    Array.isArray(
                      (parsed as { savedSkills: unknown }).savedSkills
                    )
                  ) {
                    savedSkills = (parsed as { savedSkills: unknown[] })
                      .savedSkills;
                  }
                } else if (!filename.startsWith('_')) {
                  sheets.push({
                    filename,
                    slug: filename.replace(/\.json$/i, ''),
                    sheet: parsed,
                  });
                }
              } catch {
                // Ignore silencieusement un fichier local malformé sans bloquer les autres
              }
            }

            sendJson(res, 200, {
              ...caps,
              sheets,
              savedSkills,
            });
          } catch (err) {
            sendJson(res, 500, {
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Impossible de lire local-sheets/.',
            });
          }
          return;
        }

        // POST /api/local-sheets/save : sauvegarde une fiche dans local-sheets/<slug>.json
        if (req.method === 'POST' && urlPath === '/api/local-sheets/save') {
          try {
            const body = await readJsonBody(req);
            if (typeof body !== 'object' || body === null) {
              sendJson(res, 400, { ok: false, error: 'Payload invalide.' });
              return;
            }

            const payload = body as {
              sheet?: Record<string, unknown>;
              slug?: string;
            };
            const sheet = payload.sheet;
            if (typeof sheet !== 'object' || sheet === null) {
              sendJson(res, 400, {
                ok: false,
                error: 'Champ "sheet" manquant.',
              });
              return;
            }

            const preferredSlug =
              payload.slug ??
              (typeof sheet.characterName === 'string' &&
              sheet.characterName.trim().length > 0
                ? sheet.characterName
                : typeof sheet.sheetTitle === 'string'
                  ? sheet.sheetTitle
                  : 'fiche');

            const safeSlug = sanitizeSlug(preferredSlug);
            const filename = `${safeSlug}.json`;
            const targetPath = path.resolve(LOCAL_SHEETS_DIR, filename);

            if (!targetPath.startsWith(LOCAL_SHEETS_DIR + path.sep)) {
              sendJson(res, 400, {
                ok: false,
                error: 'Nom de fichier non autorisé.',
              });
              return;
            }

            await fs.mkdir(LOCAL_SHEETS_DIR, { recursive: true });
            await fs.writeFile(
              targetPath,
              `${JSON.stringify(sheet, null, 2)}\n`,
              'utf-8'
            );

            sendJson(res, 200, { ok: true, filename, slug: safeSlug });
          } catch (err) {
            sendJson(res, 500, {
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Échec de la sauvegarde sur le disque.',
            });
          }
          return;
        }

        // POST /api/local-sheets/library : sauvegarde local-sheets/_skill-library.json
        if (req.method === 'POST' && urlPath === '/api/local-sheets/library') {
          try {
            const body = await readJsonBody(req);
            const savedSkills = Array.isArray(body)
              ? body
              : typeof body === 'object' &&
                  body !== null &&
                  'savedSkills' in body &&
                  Array.isArray((body as { savedSkills: unknown }).savedSkills)
                ? (body as { savedSkills: unknown[] }).savedSkills
                : null;

            if (!savedSkills) {
              sendJson(res, 400, {
                ok: false,
                error: 'Champ "savedSkills" invalide.',
              });
              return;
            }

            await fs.mkdir(LOCAL_SHEETS_DIR, { recursive: true });
            const targetPath = path.join(
              LOCAL_SHEETS_DIR,
              SKILL_LIBRARY_FILENAME
            );
            const filePayload = {
              kind: 'jdr-skill-library',
              version: 1,
              updatedAt: new Date().toISOString(),
              savedSkills,
            };
            await fs.writeFile(
              targetPath,
              `${JSON.stringify(filePayload, null, 2)}\n`,
              'utf-8'
            );

            sendJson(res, 200, {
              ok: true,
              filename: SKILL_LIBRARY_FILENAME,
              count: savedSkills.length,
            });
          } catch (err) {
            sendJson(res, 500, {
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Échec de la sauvegarde de la bibliothèque.',
            });
          }
          return;
        }

        // POST /api/generate-icon : génération d'icône IA (Cloud ou Locale) via .env.local
        if (req.method === 'POST' && urlPath === '/api/generate-icon') {
          try {
            const body = await readJsonBody(req);
            if (typeof body !== 'object' || body === null) {
              sendJson(res, 400, { ok: false, error: 'Payload JSON invalide.' });
              return;
            }

            const input = body as {
              provider?: unknown;
              model?: unknown;
              skillName?: unknown;
              rawText?: unknown;
              instructions?: unknown;
              stylePreset?: unknown;
              referenceImages?: unknown;
            };

            const cfg = getAllAiConfigs(mode);
            const selectedProvider =
              parseProviderId(input.provider) ?? cfg.defaultProvider;
            const requestedModel =
              typeof input.model === 'string' && input.model.trim().length > 0
                ? input.model.trim()
                : undefined;

            if (
              selectedProvider === 'cloudflare' &&
              (!cfg.cloudflare.accountId || !cfg.cloudflare.apiToken)
            ) {
              const missingVars = [
                !cfg.cloudflare.accountId ? 'CLOUDFLARE_ACCOUNT_ID' : null,
                !cfg.cloudflare.apiToken ? 'CLOUDFLARE_API_TOKEN' : null,
              ]
                .filter(Boolean)
                .join(' et ');
              sendJson(res, 400, {
                ok: false,
                code: 'MISSING_API_KEY',
                provider: 'cloudflare',
                error: `Identifiants Cloudflare manquants : renseignez ${missingVars} dans .env.local (gratuit sans carte bancaire, 10 000 Neurons/jour sur dash.cloudflare.com).`,
              });
              return;
            }

            if (selectedProvider === 'gemini' && !cfg.gemini.apiKey) {
              sendJson(res, 400, {
                ok: false,
                code: 'MISSING_API_KEY',
                provider: 'gemini',
                error:
                  'Clé API manquante : renseignez GEMINI_API_KEY dans .env.local (copié depuis .env.example).',
              });
              return;
            }

            if (selectedProvider === 'openai' && !cfg.openai.apiKey) {
              sendJson(res, 400, {
                ok: false,
                code: 'MISSING_API_KEY',
                provider: 'openai',
                error:
                  'Clé API manquante : renseignez OPENAI_API_KEY dans .env.local (copié depuis .env.example).',
              });
              return;
            }

            const skillName =
              typeof input.skillName === 'string' ? input.skillName : '';
            const rawText =
              typeof input.rawText === 'string' ? input.rawText : '';
            const instructions =
              typeof input.instructions === 'string' ? input.instructions : '';
            const stylePreset: StylePreset =
              input.stylePreset === 'shinobi-ink' ||
              input.stylePreset === 'custom'
                ? input.stylePreset
                : 'dark-fantasy';

            if (!skillName.trim() && !rawText.trim() && !instructions.trim()) {
              sendJson(res, 400, {
                ok: false,
                provider: selectedProvider,
                error:
                  'Décrivez au moins le nom ou le concept de la compétence avant de générer une icône.',
              });
              return;
            }

            const rawRefs = Array.isArray(input.referenceImages)
              ? input.referenceImages.slice(0, 4)
              : [];
            const parsedRefs: Array<{ mimeType: string; data: string }> = [];
            for (const entry of rawRefs) {
              if (typeof entry === 'string') {
                const parsed = parseDataUrlImage(entry);
                if (parsed) {
                  parsedRefs.push(parsed);
                }
              }
            }

            let result: { imageDataUrl: string; model: string };

            if (selectedProvider === 'cloudflare') {
              result = await generateWithCloudflare(
                cfg.cloudflare,
                requestedModel,
                { skillName, rawText, instructions, stylePreset },
                parsedRefs
              );
            } else if (selectedProvider === 'gemini') {
              const prompt = buildRpgIconPrompt({
                skillName,
                rawText,
                instructions,
                stylePreset,
                referenceCount: parsedRefs.length,
              });
              result = await generateWithGemini(cfg.gemini, prompt, parsedRefs);
            } else if (selectedProvider === 'openai') {
              const prompt = buildRpgIconPrompt({
                skillName,
                rawText,
                instructions,
                stylePreset,
                referenceCount: parsedRefs.length,
              });
              result = await generateWithOpenAi(cfg.openai, prompt, parsedRefs);
            } else if (selectedProvider === 'sd-webui') {
              const positivePrompt = buildDiffusionPositivePrompt({
                skillName,
                rawText,
                instructions,
                stylePreset,
              });
              result = await generateWithSdWebui(
                cfg.sdWebui,
                positivePrompt,
                parsedRefs
              );
            } else if (selectedProvider === 'comfyui') {
              const positivePrompt = buildDiffusionPositivePrompt({
                skillName,
                rawText,
                instructions,
                stylePreset,
              });
              result = await generateWithComfyUi(cfg.comfyui, positivePrompt);
            } else {
              const positivePrompt = buildDiffusionPositivePrompt({
                skillName,
                rawText,
                instructions,
                stylePreset,
              });
              result = await generateWithOpenAiCompatible(
                cfg.openaiCompatible,
                positivePrompt
              );
            }

            sendJson(res, 200, {
              ok: true,
              imageDataUrl: result.imageDataUrl,
              provider: selectedProvider,
              model: result.model,
            });
          } catch (err) {
            sendJson(res, 500, {
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : "Erreur lors de la génération d'icône par IA.",
            });
          }
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), localSheetsSyncPlugin(mode)],
}));
