import type { AiProviderId, AiStylePreset } from '../types/sheet';
import {
  generateDevAiIcon,
  type DevGenerateIconRequest,
  type DevGenerateIconResponse,
} from './aiLocalApi';
import { recordWebAiUsage, saveWebAiIcon } from './aiWebStorage';
import {
  parseCustomHeadersJson,
  type AiClientConfig,
} from './envConfig';
import type { ProviderCapabilityStatus } from './localDiskSync';

const DEFAULT_SD_NEGATIVE_PROMPT =
  'text, letters, words, typography, numbers, digits, watermark, signature, logo, frame, border, bezel, ornamental border, UI overlay, blurry, out of focus, lowres, jpeg artifacts, cropped, deformed, bad anatomy';

const BROWSER_LOCAL_PING_MS = 1000;
const COMFY_POLL_TIMEOUT_MS = 600_000;
const COMFY_POLL_INTERVAL_MS = 850;

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function parseDataUrl(
  dataUrl: string
): { mimeType: string; data: string } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim()
  );
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error("Impossible de convertir l'image en DataURL."));
      }
    };
    reader.onerror = () =>
      reject(new Error("Erreur lors de la lecture de l'image reçue."));
    reader.readAsDataURL(blob);
  });
}

function detectBase64Mime(base64: string): string {
  const head = base64.trim().slice(0, 16);
  if (head.startsWith('iVBORw0KGgo')) return 'image/png';
  if (head.startsWith('UklGR')) return 'image/webp';
  if (head.startsWith('R0lGOD')) return 'image/gif';
  return 'image/jpeg';
}

function buildBrowserRpgPrompt(input: {
  skillName: string;
  rawText: string;
  instructions: string;
  stylePreset: AiStylePreset;
  referenceCount: number;
}): string {
  const styleDirection =
    input.stylePreset === 'shinobi-ink'
      ? 'Visual style: stylized anime / shinobi RPG ability icon, crisp expressive sumi-e ink brush strokes with vibrant elemental washes, bold colors, clean dynamic focal silhouette on an atmospheric background.'
      : input.stylePreset === 'dark-fantasy'
        ? 'Visual style: rich dark-fantasy RPG ability icon digital painting, dramatic chiaroscuro rim lighting, luminous arcane or elemental effects against a deep dark atmospheric background.'
        : 'Visual style: follow the user art direction closely while maintaining crisp tabletop RPG ability icon readability.';

  const lines: string[] = [
    'Generate a single square 1:1 RPG ability/skill icon artwork.',
    'Composition requirements:',
    '- Centered, bold, immediately recognizable iconic motif with strong contrast and clear silhouette.',
    '- Designed to remain crisp and legible even when scaled down to 56x56 pixels.',
    '- Full-bleed edge-to-edge artwork filling the entire square canvas.',
    '- STRICT PROHIBITIONS: NO text, NO letters, NO numbers, NO UI badges, NO watermarks, and ABSOLUTELY NO border, bezel, or ornamental frame around the edges.',
    styleDirection,
  ];

  if (input.skillName.trim()) {
    lines.push(`Skill name: ${input.skillName.trim()}`);
  }
  if (input.rawText.trim()) {
    lines.push(`Skill concept / lore:\n${input.rawText.trim()}`);
  }
  if (input.instructions.trim()) {
    lines.push(`Additional artistic instructions:\n${input.instructions.trim()}`);
  }
  if (input.referenceCount > 0) {
    lines.push(
      `Use the ${input.referenceCount} attached reference image(s) as visual inspiration for motif, palette, or appearance, adapted into a clean borderless square RPG skill icon.`
    );
  }
  return lines.join('\n\n');
}

function buildBrowserDiffusionPrompt(input: {
  skillName: string;
  rawText: string;
  instructions: string;
  stylePreset: AiStylePreset;
}): string {
  const styleTags =
    input.stylePreset === 'shinobi-ink'
      ? 'stylized anime shinobi RPG skill icon, expressive sumi-e ink strokes, vibrant elemental wash, crisp bold silhouette, high contrast, centered emblem, full bleed square illustration, no border, no text'
      : input.stylePreset === 'dark-fantasy'
        ? 'dark fantasy RPG ability icon, digital painting, dramatic rim lighting, arcane glowing energy, deep dark atmospheric background, centered iconic emblem, sharp contrast, crisp readable at 56px, full bleed square artwork, no border, no text'
        : 'RPG ability skill icon, centered bold iconic motif, strong contrast, crisp silhouette, full bleed square artwork, no border, no text';

  const parts: string[] = [styleTags];
  if (input.skillName.trim()) parts.push(input.skillName.trim());
  if (input.rawText.trim()) {
    const compact = input.rawText.replace(/\s+/g, ' ').trim().slice(0, 260);
    if (compact.toLowerCase() !== input.skillName.trim().toLowerCase()) {
      parts.push(compact);
    }
  }
  if (input.instructions.trim()) parts.push(input.instructions.trim());
  return parts.join(', ');
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function resolveOpenAiCompatibleEndpoint(rawUrl: string): string {
  const clean = stripTrailingSlash(rawUrl);
  if (
    /\/(images\/generations|generations|generate|run)$/i.test(clean)
  ) {
    return clean;
  }
  return `${clean}/images/generations`;
}

// ─── Détection des statuts fournisseurs en mode navigateur (BYOK) ────────────

export async function probeBrowserCapabilities(
  config: AiClientConfig,
  options?: { pingLocal?: boolean }
): Promise<ProviderCapabilityStatus[]> {
  const cfModel =
    config.cloudflareImageModel.trim() || '@cf/black-forest-labs/flux-2-klein-9b';
  const cfHasCreds = Boolean(
    config.cloudflareAccountId.trim() && config.cloudflareApiToken.trim()
  );
  const cfHasProxy = Boolean(config.cloudflareProxyUrl.trim());

  const cloudflareStatus: ProviderCapabilityStatus = {
    id: 'cloudflare',
    kind: 'cloud',
    label: 'Cloudflare (FLUX.2 Gratuit)',
    configured: cfHasCreds && cfHasProxy,
    ready: cfHasCreds && cfHasProxy,
    model: cfModel,
    endpoint: config.cloudflareProxyUrl.trim() || undefined,
    supportsReferences: cfModel.toLowerCase().includes('flux-2')
      ? 'native'
      : 'none',
    detail:
      cfHasCreds && cfHasProxy
        ? 'Proxy Worker personnel & identifiants configurés'
        : cfHasCreds
          ? 'CORS bloqué sur le Web : ajoutez un Worker Proxy dans Config / .env ou utilisez npm run dev'
          : 'Renseignez Account ID, Token et URL Proxy dans Config / .env',
  };

  const geminiStatus: ProviderCapabilityStatus = {
    id: 'gemini',
    kind: 'cloud',
    label: 'Gemini',
    configured: Boolean(config.geminiApiKey.trim()),
    ready: Boolean(config.geminiApiKey.trim()),
    model: config.geminiImageModel.trim() || 'gemini-2.5-flash-image',
    supportsReferences: 'native',
    detail: config.geminiApiKey.trim()
      ? 'Clé Gemini chargée localement'
      : 'Renseignez GEMINI_API_KEY dans Config / .env',
  };

  const openaiStatus: ProviderCapabilityStatus = {
    id: 'openai',
    kind: 'cloud',
    label: 'OpenAI',
    configured: Boolean(config.openaiApiKey.trim()),
    ready: Boolean(config.openaiApiKey.trim()),
    model: config.openaiImageModel.trim() || 'gpt-image-1',
    supportsReferences: 'native',
    detail: config.openaiApiKey.trim()
      ? 'Clé OpenAI chargée localement'
      : 'Renseignez OPENAI_API_KEY dans Config / .env',
  };

  const sdUrl = stripTrailingSlash(config.sdWebuiUrl || 'http://127.0.0.1:7860');
  const comfyUrl = stripTrailingSlash(
    config.comfyuiUrl || 'http://127.0.0.1:8188'
  );
  const customUrl = stripTrailingSlash(
    config.localOpenaiUrl || 'http://127.0.0.1:8080/v1'
  );

  let sdStatus: ProviderCapabilityStatus = {
    id: 'sd-webui',
    kind: 'local',
    label: 'Forge / A1111',
    configured: Boolean(sdUrl),
    reachable: false,
    ready: false,
    endpoint: sdUrl,
    supportsReferences: 'img2img',
    detail: `Hors ligne ou CORS requis (${sdUrl})`,
  };

  let comfyStatus: ProviderCapabilityStatus = {
    id: 'comfyui',
    kind: 'local',
    label: 'ComfyUI',
    configured: Boolean(comfyUrl),
    reachable: false,
    ready: false,
    model: config.comfyuiCheckpoint.trim() || undefined,
    endpoint: comfyUrl,
    supportsReferences: 'none',
    detail: `Hors ligne ou CORS requis (${comfyUrl})`,
  };

  const customConfigured = Boolean(
    customUrl &&
      (config.localOpenaiApiKey.trim() ||
        config.localOpenaiModel.trim() ||
        customUrl !== 'http://127.0.0.1:8080/v1')
  );

  let customStatus: ProviderCapabilityStatus = {
    id: 'openai-compatible',
    kind: 'local',
    label: 'API Universelle',
    configured: customConfigured,
    reachable: customConfigured,
    ready: customConfigured,
    model: config.localOpenaiModel.trim() || undefined,
    endpoint: customUrl,
    supportsReferences: 'none',
    detail: customConfigured
      ? `Endpoint configuré (${customUrl})`
      : `Configurez LOCAL_OPENAI_URL dans Config / .env`,
  };

  if (options?.pingLocal) {
    const [sdProbe, comfyProbe] = await Promise.all([
      (async () => {
        if (!sdUrl) return null;
        try {
          const res = await fetch(`${sdUrl}/sdapi/v1/sd-models`, {
            method: 'GET',
            signal: AbortSignal.timeout(BROWSER_LOCAL_PING_MS),
          });
          if (res.ok) {
            const models = (await res.json().catch(() => null)) as Array<{
              model_name?: string;
            }> | null;
            const count = Array.isArray(models) ? models.length : 0;
            return { ok: true as const, count };
          }
          return { ok: false as const, status: res.status };
        } catch {
          return null;
        }
      })(),
      (async () => {
        if (!comfyUrl) return null;
        try {
          const res = await fetch(`${comfyUrl}/system_stats`, {
            method: 'GET',
            signal: AbortSignal.timeout(BROWSER_LOCAL_PING_MS),
          });
          return res.ok ? { ok: true as const } : { ok: false as const, status: res.status };
        } catch {
          return null;
        }
      })(),
    ]);

    if (sdProbe?.ok) {
      sdStatus = {
        ...sdStatus,
        reachable: true,
        ready: true,
        detail:
          sdProbe.count > 0
            ? `Serveur détecté (${sdProbe.count} modèle${sdProbe.count > 1 ? 's' : ''})`
            : 'Serveur détecté',
      };
    }

    if (comfyProbe?.ok) {
      comfyStatus = {
        ...comfyStatus,
        reachable: true,
        ready: true,
        detail: 'Serveur ComfyUI détecté',
      };
    }
  }

  return [
    cloudflareStatus,
    geminiStatus,
    openaiStatus,
    sdStatus,
    comfyStatus,
    customStatus,
  ];
}

// ─── Test de connexion sans générer d'image ──────────────────────────────────

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

export async function testProviderConnection(
  provider: AiProviderId,
  config: AiClientConfig,
  isDevRelayActive: boolean
): Promise<ConnectionTestResult> {
  if (provider === 'gemini') {
    const apiKey = config.geminiApiKey.trim();
    const model = config.geminiImageModel.trim() || 'gemini-2.5-flash-image';
    if (!apiKey) {
      return {
        ok: false,
        message: 'Renseignez GEMINI_API_KEY avant de tester la connexion.',
      };
    }
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}?key=${encodeURIComponent(apiKey)}`,
        { method: 'GET', signal: AbortSignal.timeout(8000) }
      );
      if (res.ok) {
        return {
          ok: true,
          message: `Connexion Gemini réussie : modèle « ${model} » accessible.`,
        };
      }
      const err = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      return {
        ok: false,
        message: `Gemini a répondu HTTP ${res.status}${err?.error?.message ? ` : ${err.error.message}` : ''}.`,
      };
    } catch {
      return {
        ok: false,
        message: 'Impossible de joindre generativelanguage.googleapis.com.',
      };
    }
  }

  if (provider === 'openai') {
    const apiKey = config.openaiApiKey.trim();
    if (!apiKey) {
      return {
        ok: false,
        message: 'Renseignez OPENAI_API_KEY avant de tester la connexion.',
      };
    }
    try {
      const res = await fetch('https://api.openai.com/v1/models', {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        return {
          ok: true,
          message: 'Connexion OpenAI validée (clé API reconnue).',
        };
      }
      const err = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      return {
        ok: false,
        message: `OpenAI a répondu HTTP ${res.status}${err?.error?.message ? ` : ${err.error.message}` : ''}.`,
      };
    } catch {
      return {
        ok: false,
        message: 'Impossible de joindre api.openai.com depuis le navigateur.',
      };
    }
  }

  if (provider === 'cloudflare') {
    const accountId = config.cloudflareAccountId.trim();
    const token = config.cloudflareApiToken.trim();
    const proxyUrl = stripTrailingSlash(config.cloudflareProxyUrl);

    if (!accountId || !token) {
      return {
        ok: false,
        message:
          'Renseignez CLOUDFLARE_ACCOUNT_ID et CLOUDFLARE_API_TOKEN avant de tester.',
      };
    }

    if (isDevRelayActive && !proxyUrl) {
      return {
        ok: true,
        message:
          'Identifiants Cloudflare prêts (relais local vite dev actif, aucun proxy CORS requis). Enregistrez dans .env.local pour synchroniser.',
      };
    }

    if (!proxyUrl) {
      return {
        ok: false,
        message:
          "Sur GitHub Pages, api.cloudflare.com bloque les appels directs navigateur (CORS). Ajoutez l'URL de votre Worker Proxy (snippet ci-dessous) ou lancez npm run dev en local.",
      };
    }

    try {
      const res = await fetch(proxyUrl, {
        method: 'OPTIONS',
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok || res.status === 204 || res.status === 405) {
        return {
          ok: true,
          message: `Worker Proxy Cloudflare joignable (${proxyUrl}).`,
        };
      }
      return {
        ok: false,
        message: `Le Worker Proxy a répondu HTTP ${res.status}. Vérifiez CLOUDFLARE_PROXY_URL.`,
      };
    } catch {
      return {
        ok: false,
        message: `Impossible de joindre le Worker Proxy (${proxyUrl}). Vérifiez l'URL et les en-têtes CORS.`,
      };
    }
  }

  if (provider === 'sd-webui') {
    const url = stripTrailingSlash(config.sdWebuiUrl || 'http://127.0.0.1:7860');
    try {
      const res = await fetch(`${url}/sdapi/v1/sd-models`, {
        method: 'GET',
        signal: AbortSignal.timeout(BROWSER_LOCAL_PING_MS),
      });
      if (res.ok) {
        const models = (await res.json().catch(() => null)) as unknown[];
        const count = Array.isArray(models) ? models.length : 0;
        return {
          ok: true,
          message: `Forge / A1111 connecté (${count} modèle${count > 1 ? 's' : ''} détecté${count > 1 ? 's' : ''}).`,
        };
      }
      return {
        ok: false,
        message: `Forge / A1111 a répondu HTTP ${res.status}. Vérifiez que le flag --api est bien actif.`,
      };
    } catch {
      return {
        ok: false,
        message: `Forge / A1111 inaccessible depuis le navigateur (${url}). Si le serveur tourne, lancez-le avec : set COMMANDLINE_ARGS=--api --cors-allow-origins=*`,
      };
    }
  }

  if (provider === 'comfyui') {
    const url = stripTrailingSlash(config.comfyuiUrl || 'http://127.0.0.1:8188');
    try {
      const res = await fetch(`${url}/system_stats`, {
        method: 'GET',
        signal: AbortSignal.timeout(BROWSER_LOCAL_PING_MS),
      });
      if (res.ok) {
        return {
          ok: true,
          message: `ComfyUI connecté sur ${url}.`,
        };
      }
      return {
        ok: false,
        message: `ComfyUI a répondu HTTP ${res.status}.`,
      };
    } catch {
      return {
        ok: false,
        message: `ComfyUI inaccessible depuis le navigateur (${url}). Si ComfyUI tourne, lancez-le avec : python main.py --enable-cors-header`,
      };
    }
  }

  // openai-compatible / universel
  const baseUrl = stripTrailingSlash(config.localOpenaiUrl);
  if (!baseUrl) {
    return {
      ok: false,
      message: 'Renseignez LOCAL_OPENAI_URL avant de tester la connexion.',
    };
  }
  const parsedHeaders = parseCustomHeadersJson(config.localOpenaiHeaders);
  if (!parsedHeaders.ok) {
    return { ok: false, message: parsedHeaders.error };
  }

  const headers: Record<string, string> = { ...parsedHeaders.headers };
  if (config.localOpenaiApiKey.trim()) {
    headers.Authorization = `Bearer ${config.localOpenaiApiKey.trim()}`;
  }

  const testUrl = /\/images\/generations$/i.test(baseUrl)
    ? baseUrl.replace(/\/images\/generations$/i, '/models')
    : `${baseUrl}/models`;

  try {
    const res = await fetch(testUrl, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      return {
        ok: true,
        message: `Serveur API universelle connecté (${baseUrl}).`,
      };
    }
    if (res.status === 404 || res.status === 405) {
      return {
        ok: true,
        message: `Serveur joignable sur ${baseUrl} (endpoint /models non exposé, prêt pour /images/generations).`,
      };
    }
    return {
      ok: false,
      message: `Le serveur a répondu HTTP ${res.status}. Vérifiez l'URL, la clé API ou les en-têtes.`,
    };
  } catch {
    return {
      ok: false,
      message: `Impossible de joindre ${baseUrl} depuis le navigateur (serveur éteint ou CORS bloqué).`,
    };
  }
}

// ─── Appels directs navigateur (BYOK) ────────────────────────────────────────

async function generateDirectGemini(
  config: AiClientConfig,
  prompt: string,
  refs: Array<{ mimeType: string; data: string }>
): Promise<{ imageDataUrl: string; model: string; rateLimitRemaining?: string }> {
  const apiKey = config.geminiApiKey.trim();
  const model = config.geminiImageModel.trim() || 'gemini-2.5-flash-image';
  if (!apiKey) {
    throw new Error(
      'Clé GEMINI_API_KEY manquante : renseignez-la ou importez votre .env.local dans l’onglet « Config / .env ».'
    );
  }

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: prompt }];
  for (const ref of refs) {
    parts.push({ inlineData: { mimeType: ref.mimeType, data: ref.data } });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
    }),
  });

  const payload = (await res.json().catch(() => null)) as {
    error?: { message?: string };
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { mimeType?: string; data?: string };
          inline_data?: { mime_type?: string; data?: string };
        }>;
      };
    }>;
  } | null;

  if (!res.ok) {
    const msg = payload?.error?.message ?? `HTTP ${res.status}`;
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Clé GEMINI_API_KEY invalide ou refusée (${msg}).`);
    }
    if (res.status === 429) {
      throw new Error(`Quota Gemini dépassé (${msg}).`);
    }
    throw new Error(`Erreur API Gemini : ${msg}`);
  }

  const rateLimitRemaining =
    res.headers.get('x-ratelimit-remaining-requests') ?? undefined;
  const candidateParts = payload?.candidates?.[0]?.content?.parts ?? [];
  for (const part of candidateParts) {
    const inline = part.inlineData;
    if (inline?.data) {
      return {
        imageDataUrl: `data:${inline.mimeType || 'image/png'};base64,${inline.data}`,
        model,
        rateLimitRemaining,
      };
    }
    const snake = part.inline_data;
    if (snake?.data) {
      return {
        imageDataUrl: `data:${snake.mime_type || 'image/png'};base64,${snake.data}`,
        model,
        rateLimitRemaining,
      };
    }
  }
  throw new Error(
    `Le modèle Gemini « ${model} » n'a renvoyé aucune image.`
  );
}

async function generateDirectOpenAi(
  config: AiClientConfig,
  prompt: string,
  refs: Array<{ mimeType: string; data: string }>
): Promise<{ imageDataUrl: string; model: string; rateLimitRemaining?: string }> {
  const apiKey = config.openaiApiKey.trim();
  const model = config.openaiImageModel.trim() || 'gpt-image-1';
  if (!apiKey) {
    throw new Error(
      'Clé OPENAI_API_KEY manquante : renseignez-la ou importez votre .env.local dans l’onglet « Config / .env ».'
    );
  }

  let res: Response;
  if (refs.length > 0) {
    const form = new FormData();
    form.append('model', model);
    form.append('prompt', prompt);
    form.append('size', '1024x1024');
    refs.forEach((ref, idx) => {
      const ext = ref.mimeType.includes('png')
        ? 'png'
        : ref.mimeType.includes('webp')
          ? 'webp'
          : 'jpg';
      form.append(
        'image[]',
        base64ToBlob(ref.data, ref.mimeType),
        `reference-${idx + 1}.${ext}`
      );
    });
    res = await fetch('https://api.openai.com/v1/images/edits', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(60_000),
      body: form,
    });
  } else {
    const body: Record<string, unknown> = {
      model,
      prompt,
      size: '1024x1024',
      n: 1,
    };
    if (!model.startsWith('gpt-image')) {
      body.response_format = 'b64_json';
    }
    res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(60_000),
      body: JSON.stringify(body),
    });
  }

  const payload = (await res.json().catch(() => null)) as {
    error?: { message?: string };
    data?: Array<{ b64_json?: string; url?: string }>;
  } | null;

  if (!res.ok) {
    const msg = payload?.error?.message ?? `HTTP ${res.status}`;
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Clé OPENAI_API_KEY refusée (${msg}).`);
    }
    if (res.status === 429) {
      throw new Error(`Quota OpenAI dépassé (${msg}).`);
    }
    throw new Error(`Erreur API OpenAI : ${msg}`);
  }

  const rateLimitRemaining =
    res.headers.get('x-ratelimit-remaining-requests') ?? undefined;
  const first = payload?.data?.[0];
  if (first?.b64_json) {
    return {
      imageDataUrl: `data:image/png;base64,${first.b64_json}`,
      model,
      rateLimitRemaining,
    };
  }
  if (first?.url) {
    const imgRes = await fetch(first.url);
    if (imgRes.ok) {
      const dataUrl = await blobToDataUrl(await imgRes.blob());
      return { imageDataUrl: dataUrl, model, rateLimitRemaining };
    }
  }
  throw new Error("L'API OpenAI n'a renvoyé aucune image exploitable.");
}

async function generateDirectCloudflareProxy(
  config: AiClientConfig,
  modelOverride: string | undefined,
  promptInput: {
    skillName: string;
    rawText: string;
    instructions: string;
    stylePreset: AiStylePreset;
  },
  refs: Array<{ mimeType: string; data: string }>
): Promise<{ imageDataUrl: string; model: string; promptUsed: string }> {
  const accountId = config.cloudflareAccountId.trim();
  const apiToken = config.cloudflareApiToken.trim();
  const proxyUrl = stripTrailingSlash(config.cloudflareProxyUrl);
  const model =
    modelOverride?.trim() ||
    config.cloudflareImageModel.trim() ||
    '@cf/black-forest-labs/flux-2-klein-9b';

  if (!proxyUrl) {
    throw new Error(
      "Sur GitHub Pages (navigateur direct), api.cloudflare.com bloque les requêtes CORS. Utilisez `npm run dev` en local ou déployez votre mini Worker Proxy gratuit (snippet disponible dans l'onglet « Config / .env »)."
    );
  }
  if (!accountId || !apiToken) {
    throw new Error(
      'Identifiants Cloudflare manquants : renseignez CLOUDFLARE_ACCOUNT_ID et CLOUDFLARE_API_TOKEN dans « Config / .env ».'
    );
  }

  const targetUrl = new URL(proxyUrl);
  targetUrl.searchParams.set('accountId', accountId);
  targetUrl.searchParams.set('model', model);

  const isFlux2 = model.toLowerCase().includes('flux-2');
  let promptUsed = '';
  let res: Response;

  try {
    if (isFlux2) {
      promptUsed = buildBrowserRpgPrompt({
        ...promptInput,
        referenceCount: refs.length,
      });
      const form = new FormData();
      form.append('prompt', promptUsed);
      form.append('width', '512');
      form.append('height', '512');
      refs.slice(0, 4).forEach((ref, idx) => {
        const ext = ref.mimeType.includes('png')
          ? 'png'
          : ref.mimeType.includes('webp')
            ? 'webp'
            : 'jpg';
        form.append(
          `input_image_${idx}`,
          base64ToBlob(ref.data, ref.mimeType),
          `reference-${idx}.${ext}`
        );
      });
      res = await fetch(targetUrl.toString(), {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiToken}` },
        signal: AbortSignal.timeout(90_000),
        body: form,
      });
    } else {
      promptUsed = buildBrowserDiffusionPrompt(promptInput);
      res = await fetch(targetUrl.toString(), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({ prompt: promptUsed, steps: 4 }),
      });
    }
  } catch {
    throw new Error(
      `Impossible de joindre votre Worker Proxy Cloudflare (${proxyUrl}). Vérifiez l'URL et la configuration CORS du Worker.`
    );
  }

  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  if (!res.ok) {
    const errText = await res.text().catch(() => `HTTP ${res.status}`);
    if (res.status === 429 || errText.toLowerCase().includes('neuron')) {
      throw new Error(
        `Quota quotidien Cloudflare Workers AI atteint (10 000 Neurons/jour) : ${errText.slice(0, 180)}`
      );
    }
    throw new Error(`Erreur Cloudflare Proxy (HTTP ${res.status}) : ${errText.slice(0, 200)}`);
  }

  if (ct.startsWith('image/')) {
    const dataUrl = await blobToDataUrl(await res.blob());
    return { imageDataUrl: dataUrl, model, promptUsed };
  }

  const payload = (await res.json().catch(() => null)) as {
    result?: { image?: string } | string;
    image?: string;
  } | null;
  const rawImg =
    typeof payload?.result === 'string'
      ? payload.result
      : payload?.result?.image ?? payload?.image;
  if (!rawImg) {
    throw new Error("Le Worker Proxy Cloudflare n'a renvoyé aucune image.");
  }
  if (rawImg.startsWith('data:image/')) {
    return { imageDataUrl: rawImg, model, promptUsed };
  }
  const clean = rawImg.replace(/\s+/g, '');
  return {
    imageDataUrl: `data:${detectBase64Mime(clean)};base64,${clean}`,
    model,
    promptUsed,
  };
}

async function generateDirectSdWebui(
  config: AiClientConfig,
  positivePrompt: string,
  refs: Array<{ mimeType: string; data: string }>
): Promise<{ imageDataUrl: string; model: string }> {
  const url = stripTrailingSlash(config.sdWebuiUrl || 'http://127.0.0.1:7860');
  const isImg2Img = refs.length > 0;
  const endpoint = `${url}/sdapi/v1/${isImg2Img ? 'img2img' : 'txt2img'}`;

  const body: Record<string, unknown> = {
    prompt: positivePrompt,
    negative_prompt: DEFAULT_SD_NEGATIVE_PROMPT,
    steps: config.sdWebuiSteps,
    cfg_scale: config.sdWebuiCfgScale,
    width: config.sdWebuiSize,
    height: config.sdWebuiSize,
    batch_size: 1,
    n_iter: 1,
  };
  if (isImg2Img) {
    body.init_images = [`data:${refs[0].mimeType};base64,${refs[0].data}`];
    body.denoising_strength = 0.65;
    body.resize_mode = 1;
  }

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      `Impossible de joindre Forge / Automatic1111 sur ${url} (serveur arrêté ou CORS bloqué). Lancez Forge avec : set COMMANDLINE_ARGS=--api --cors-allow-origins=*`
    );
  }

  if (!res.ok) {
    throw new Error(
      `Erreur Forge / Automatic1111 (HTTP ${res.status}). Vérifiez --api et qu'un modèle est chargé.`
    );
  }
  const payload = (await res.json().catch(() => null)) as {
    images?: string[];
  } | null;
  const first = payload?.images?.[0];
  if (!first) {
    throw new Error("Forge / Automatic1111 n'a renvoyé aucune image.");
  }
  const dataUrl = first.startsWith('data:')
    ? first
    : `data:image/png;base64,${first.replace(/^.*,/, '')}`;
  return {
    imageDataUrl: dataUrl,
    model: isImg2Img ? 'Forge/A1111 (img2img)' : 'Forge/A1111 (txt2img)',
  };
}

async function generateDirectComfyUi(
  config: AiClientConfig,
  positivePrompt: string
): Promise<{ imageDataUrl: string; model: string }> {
  const url = stripTrailingSlash(config.comfyuiUrl || 'http://127.0.0.1:8188');
  let checkpoint = config.comfyuiCheckpoint.trim();

  if (!checkpoint) {
    let infoRes: Response;
    try {
      infoRes = await fetch(`${url}/object_info/CheckpointLoaderSimple`, {
        method: 'GET',
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new Error(
        `Impossible de joindre ComfyUI sur ${url} (serveur arrêté ou CORS bloqué). Lancez ComfyUI avec : python main.py --enable-cors-header`
      );
    }
    if (!infoRes.ok) {
      throw new Error(`ComfyUI a répondu HTTP ${infoRes.status} sur /object_info.`);
    }
    const infoData = (await infoRes.json().catch(() => null)) as {
      CheckpointLoaderSimple?: {
        input?: { required?: { ckpt_name?: [unknown] } };
      };
    } | null;
    const rawList =
      infoData?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0];
    const list = Array.isArray(rawList)
      ? rawList.filter((x): x is string => typeof x === 'string')
      : [];
    if (list.length === 0) {
      throw new Error(
        `Aucun checkpoint trouvé dans ComfyUI (${url}). Placez un fichier .safetensors dans ComfyUI/models/checkpoints/.`
      );
    }
    checkpoint = list[0];
  }

  const seed = Math.floor(Math.random() * 2_147_483_646) + 1;
  const workflow = {
    '1': {
      class_type: 'CheckpointLoaderSimple',
      inputs: { ckpt_name: checkpoint },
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

  let queueRes: Response;
  try {
    queueRes = await fetch(`${url}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        prompt: workflow,
        client_id: `jdr-web-${Date.now()}`,
      }),
    });
  } catch {
    throw new Error(
      `Impossible de joindre ComfyUI sur ${url} (CORS bloqué ou serveur arrêté). Lancez ComfyUI avec : python main.py --enable-cors-header`
    );
  }

  const queueJson = (await queueRes.json().catch(() => null)) as {
    prompt_id?: string;
    error?: { message?: string } | string;
  } | null;
  if (!queueRes.ok || !queueJson?.prompt_id) {
    throw new Error(
      `ComfyUI a refusé le workflow (HTTP ${queueRes.status}).`
    );
  }

  const promptId = queueJson.prompt_id;
  const deadline = Date.now() + COMFY_POLL_TIMEOUT_MS;
  let outputImage: { filename: string; subfolder: string; type: string } | null =
    null;

  while (Date.now() < deadline) {
    await delayMs(COMFY_POLL_INTERVAL_MS);
    const histRes = await fetch(
      `${url}/history/${encodeURIComponent(promptId)}`
    ).catch(() => null);
    if (!histRes || !histRes.ok) continue;
    const hist = (await histRes.json().catch(() => null)) as Record<
      string,
      {
        status?: { status_str?: string };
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
    const entry = hist?.[promptId];
    if (!entry) continue;
    if (entry.status?.status_str === 'error') {
      throw new Error("ComfyUI a rencontré une erreur d'exécution.");
    }
    if (entry.outputs) {
      for (const out of Object.values(entry.outputs)) {
        const img = out?.images?.[0];
        if (img?.filename) {
          outputImage = {
            filename: img.filename,
            subfolder: img.subfolder ?? '',
            type: img.type ?? 'output',
          };
          break;
        }
      }
    }
    if (outputImage) break;
  }

  if (!outputImage) {
    throw new Error(
      `Délai dépassé (600 s) en attendant l'image ComfyUI (${promptId}).`
    );
  }

  const params = new URLSearchParams({
    filename: outputImage.filename,
    subfolder: outputImage.subfolder,
    type: outputImage.type,
  });
  const viewRes = await fetch(`${url}/view?${params.toString()}`);
  if (!viewRes.ok) {
    throw new Error(`Impossible de télécharger l'image ComfyUI /view.`);
  }
  const dataUrl = await blobToDataUrl(await viewRes.blob());
  return { imageDataUrl: dataUrl, model: checkpoint };
}

async function generateDirectOpenAiCompatible(
  config: AiClientConfig,
  positivePrompt: string
): Promise<{ imageDataUrl: string; model: string }> {
  const rawUrl = config.localOpenaiUrl.trim();
  if (!rawUrl) {
    throw new Error(
      'Renseignez LOCAL_OPENAI_URL dans l’onglet « Config / .env ».'
    );
  }
  const parsedHeaders = parseCustomHeadersJson(config.localOpenaiHeaders);
  if (!parsedHeaders.ok) {
    throw new Error(parsedHeaders.error);
  }

  const endpoint = resolveOpenAiCompatibleEndpoint(rawUrl);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...parsedHeaders.headers,
  };
  if (config.localOpenaiApiKey.trim()) {
    headers.Authorization = `Bearer ${config.localOpenaiApiKey.trim()}`;
  }

  const body: Record<string, unknown> = {
    prompt: positivePrompt,
    size: '512x512',
    n: 1,
    response_format: 'b64_json',
  };
  if (config.localOpenaiModel.trim()) {
    body.model = config.localOpenaiModel.trim();
  }

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      `Impossible de joindre ${endpoint} depuis le navigateur (vérifiez l'URL, que le serveur est lancé et que CORS est autorisé).`
    );
  }

  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  if (!res.ok) {
    const errText = await res.text().catch(() => `HTTP ${res.status}`);
    throw new Error(
      `Erreur API universelle (HTTP ${res.status}) : ${errText.slice(0, 200)}`
    );
  }

  const modelLabel = config.localOpenaiModel.trim() || 'API Universelle';

  if (ct.startsWith('image/')) {
    return {
      imageDataUrl: await blobToDataUrl(await res.blob()),
      model: modelLabel,
    };
  }

  const payload = (await res.json().catch(() => null)) as {
    data?: Array<{ b64_json?: string; url?: string }>;
    images?: string[];
  } | null;

  const first = payload?.data?.[0];
  if (first?.b64_json) {
    return {
      imageDataUrl: `data:image/png;base64,${first.b64_json}`,
      model: modelLabel,
    };
  }
  if (first?.url) {
    const resolved = first.url.startsWith('http')
      ? first.url
      : new URL(first.url, `${stripTrailingSlash(rawUrl)}/`).toString();
    const imgRes = await fetch(resolved);
    if (!imgRes.ok) {
      throw new Error(
        `Image générée sur ${resolved}, mais impossible de la télécharger (HTTP ${imgRes.status} ou CORS).`
      );
    }
    return {
      imageDataUrl: await blobToDataUrl(await imgRes.blob()),
      model: modelLabel,
    };
  }
  if (payload?.images?.[0]) {
    const raw = payload.images[0];
    return {
      imageDataUrl: raw.startsWith('data:')
        ? raw
        : `data:image/png;base64,${raw}`,
      model: modelLabel,
    };
  }

  throw new Error(
    "L'API universelle n'a renvoyé ni b64_json ni url d'image exploitable."
  );
}

// ─── Routeur hybride unifié ──────────────────────────────────────────────────

export interface HybridGenerateParams extends DevGenerateIconRequest {
  provider: AiProviderId;
  config: AiClientConfig;
  useDevRelay: boolean;
}

export async function generateSkillIconHybrid(
  params: HybridGenerateParams
): Promise<DevGenerateIconResponse> {
  if (params.useDevRelay) {
    return generateDevAiIcon({
      provider: params.provider,
      model: params.model,
      skillId: params.skillId,
      skillName: params.skillName,
      rawText: params.rawText,
      instructions: params.instructions,
      stylePreset: params.stylePreset,
      referenceImages: params.referenceImages,
    });
  }

  if (
    !params.skillName.trim() &&
    !params.rawText.trim() &&
    !params.instructions.trim()
  ) {
    return {
      ok: false,
      error:
        'Décrivez au moins le nom ou le concept de la compétence avant de générer une icône.',
    };
  }

  const parsedRefs: Array<{ mimeType: string; data: string }> = [];
  for (const entry of params.referenceImages.slice(0, 4)) {
    const parsed = parseDataUrl(entry);
    if (parsed) parsedRefs.push(parsed);
  }

  try {
    let imageDataUrl = '';
    let model = '';
    let promptUsed = '';
    let rateLimitRemaining: string | undefined;

    if (params.provider === 'gemini') {
      promptUsed = buildBrowserRpgPrompt({
        skillName: params.skillName,
        rawText: params.rawText,
        instructions: params.instructions,
        stylePreset: params.stylePreset,
        referenceCount: parsedRefs.length,
      });
      const res = await generateDirectGemini(params.config, promptUsed, parsedRefs);
      imageDataUrl = res.imageDataUrl;
      model = res.model;
      rateLimitRemaining = res.rateLimitRemaining;
    } else if (params.provider === 'openai') {
      promptUsed = buildBrowserRpgPrompt({
        skillName: params.skillName,
        rawText: params.rawText,
        instructions: params.instructions,
        stylePreset: params.stylePreset,
        referenceCount: parsedRefs.length,
      });
      const res = await generateDirectOpenAi(params.config, promptUsed, parsedRefs);
      imageDataUrl = res.imageDataUrl;
      model = res.model;
      rateLimitRemaining = res.rateLimitRemaining;
    } else if (params.provider === 'cloudflare') {
      const res = await generateDirectCloudflareProxy(
        params.config,
        params.model,
        {
          skillName: params.skillName,
          rawText: params.rawText,
          instructions: params.instructions,
          stylePreset: params.stylePreset,
        },
        parsedRefs
      );
      imageDataUrl = res.imageDataUrl;
      model = res.model;
      promptUsed = res.promptUsed;
    } else if (params.provider === 'sd-webui') {
      promptUsed = buildBrowserDiffusionPrompt({
        skillName: params.skillName,
        rawText: params.rawText,
        instructions: params.instructions,
        stylePreset: params.stylePreset,
      });
      const res = await generateDirectSdWebui(
        params.config,
        promptUsed,
        parsedRefs
      );
      imageDataUrl = res.imageDataUrl;
      model = res.model;
    } else if (params.provider === 'comfyui') {
      promptUsed = buildBrowserDiffusionPrompt({
        skillName: params.skillName,
        rawText: params.rawText,
        instructions: params.instructions,
        stylePreset: params.stylePreset,
      });
      const res = await generateDirectComfyUi(params.config, promptUsed);
      imageDataUrl = res.imageDataUrl;
      model = res.model;
    } else {
      promptUsed = buildBrowserDiffusionPrompt({
        skillName: params.skillName,
        rawText: params.rawText,
        instructions: params.instructions,
        stylePreset: params.stylePreset,
      });
      const res = await generateDirectOpenAiCompatible(
        params.config,
        promptUsed
      );
      imageDataUrl = res.imageDataUrl;
      model = res.model;
    }

    const historyItem = await saveWebAiIcon({
      imageDataUrl,
      skillId: params.skillId,
      skillName:
        params.skillName.trim() ||
        params.rawText.split('\n')[0]?.trim() ||
        'Icône IA',
      prompt: promptUsed,
      provider: params.provider,
      model,
    });

    const usage = recordWebAiUsage({
      provider: params.provider,
      model,
      referenceCount: parsedRefs.length,
      rateLimitRemaining,
      cfAccountId: params.config.cloudflareAccountId,
    });

    return {
      ok: true,
      imageDataUrl,
      provider: params.provider,
      model,
      historyItem,
      usage,
    };
  } catch (err) {
    return {
      ok: false,
      provider: params.provider,
      error:
        err instanceof Error
          ? err.message
          : "Erreur lors de la génération d'icône.",
    };
  }
}
