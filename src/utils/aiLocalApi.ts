import type { AiProviderId, AiStylePreset } from '../types/sheet';
import type { LocalCapabilities, ProviderCapabilityStatus } from './localDiskSync';
import { slugifyFilenamePart } from './sheetSerializer';

export interface AiIconHistoryItem {
  id: string;
  filename: string;
  skillId?: string;
  skillName: string;
  prompt: string;
  provider: AiProviderId;
  model: string;
  createdAt: string;
  url: string;
}

export interface AiUsageSummary {
  utcDate: string;
  cloudflare: {
    limit: number;
    neuronsUsed: number;
    neuronsRemaining: number;
    generationsToday: number;
    totalGenerations: number;
    source: 'cloudflare-api' | 'estimated';
    rateLimitRemaining?: string;
    dashboardUrl: string;
  };
  gemini: {
    generationsToday: number;
    totalGenerations: number;
    rateLimitRemaining?: string;
    dashboardUrl: string;
  };
  openai: {
    generationsToday: number;
    totalGenerations: number;
    rateLimitRemaining?: string;
    dashboardUrl: string;
  };
  local: {
    unlimited: true;
    totalGenerations: number;
  };
}

export interface DevLocalCapabilities extends LocalCapabilities {
  aiUsage?: AiUsageSummary;
}

export interface DevGenerateIconRequest {
  provider?: AiProviderId;
  model?: string;
  skillId?: string;
  skillName: string;
  rawText: string;
  instructions: string;
  stylePreset: AiStylePreset;
  referenceImages: string[];
}

export type DevGenerateIconResponse =
  | {
      ok: true;
      imageDataUrl: string;
      provider: AiProviderId;
      model: string;
      historyItem?: AiIconHistoryItem | null;
      usage?: AiUsageSummary;
    }
  | { ok: false; error: string; code?: string; provider?: string };

const KNOWN_DEV_PROVIDERS: readonly AiProviderId[] = [
  'gemini-web',
  'cloudflare',
  'gemini',
  'openai',
  'sd-webui',
  'comfyui',
  'openai-compatible',
];

function normalizeDevProvider(raw: unknown): AiProviderId {
  if (
    typeof raw === 'string' &&
    (KNOWN_DEV_PROVIDERS as readonly string[]).includes(raw)
  ) {
    return raw as AiProviderId;
  }
  return 'gemini';
}

export async function fetchDevLocalCapabilities(): Promise<DevLocalCapabilities> {
  if (!import.meta.env.DEV) {
    return { available: false, aiAvailable: false, aiProvider: 'gemini' };
  }

  try {
    const response = await fetch('/api/local-capabilities', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      return { available: false, aiAvailable: false, aiProvider: 'gemini' };
    }

    const data = (await response.json()) as Partial<DevLocalCapabilities> & {
      providers?: ProviderCapabilityStatus[];
    };

    return {
      available: Boolean(data.available),
      aiAvailable: Boolean(data.aiAvailable),
      aiProvider: normalizeDevProvider(data.aiProvider),
      aiModel: typeof data.aiModel === 'string' ? data.aiModel : undefined,
      providers: Array.isArray(data.providers) ? data.providers : undefined,
      aiUsage: data.aiUsage,
    };
  } catch {
    return { available: false, aiAvailable: false, aiProvider: 'gemini' };
  }
}

export async function generateDevAiIcon(
  payload: DevGenerateIconRequest
): Promise<DevGenerateIconResponse> {
  if (!import.meta.env.DEV) {
    return {
      ok: false,
      error:
        "La génération d'icônes par IA est disponible uniquement en mode développement local.",
    };
  }

  try {
    const response = await fetch('/api/generate-icon', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
      imageDataUrl?: string;
      provider?: string;
      model?: string;
      historyItem?: AiIconHistoryItem | null;
      usage?: AiUsageSummary;
      code?: string;
      error?: string;
    } | null;

    if (!response.ok || !data?.ok || !data.imageDataUrl) {
      return {
        ok: false,
        code: data?.code,
        provider: data?.provider,
        error:
          data?.error ??
          `Erreur lors de la génération (HTTP ${response.status}).`,
      };
    }

    return {
      ok: true,
      imageDataUrl: data.imageDataUrl,
      provider: normalizeDevProvider(data.provider),
      model: data.model ?? '',
      historyItem: data.historyItem ?? null,
      usage: data.usage,
    };
  } catch {
    return {
      ok: false,
      error: 'Impossible de contacter le serveur local /api/generate-icon.',
    };
  }
}

export async function fetchAiIconsHistory(): Promise<AiIconHistoryItem[]> {
  if (!import.meta.env.DEV) return [];

  try {
    const response = await fetch('/api/ai-icons', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return [];
    const data = (await response.json()) as {
      ok?: boolean;
      items?: AiIconHistoryItem[];
    };
    return Array.isArray(data?.items) ? data.items : [];
  } catch {
    return [];
  }
}

export async function deleteAiIconHistory(id: string): Promise<boolean> {
  if (!import.meta.env.DEV) return false;

  try {
    const response = await fetch(`/api/ai-icons/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!response.ok) return false;
    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
    } | null;
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}

export async function saveDevAiIconToHistory(input: {
  imageDataUrl: string;
  skillId?: string;
  skillName: string;
  prompt: string;
  provider: AiProviderId;
  model: string;
}): Promise<AiIconHistoryItem | null> {
  if (!import.meta.env.DEV) return null;

  try {
    const response = await fetch('/api/ai-icons', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(input),
    });
    if (!response.ok) return null;
    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
      item?: AiIconHistoryItem;
    } | null;
    return data?.ok && data.item ? data.item : null;
  } catch {
    return null;
  }
}

export async function fetchAiUsageSummary(): Promise<AiUsageSummary | null> {
  if (!import.meta.env.DEV) return null;

  try {
    const response = await fetch('/api/ai-usage', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      ok?: boolean;
      usage?: AiUsageSummary;
    };
    return data?.usage ?? null;
  } catch {
    return null;
  }
}

export async function resetAiUsageCounter(
  provider: 'cloudflare' | 'gemini' | 'openai' | 'all',
  neuronsUsed?: number
): Promise<AiUsageSummary | null> {
  if (!import.meta.env.DEV) return null;

  try {
    const response = await fetch('/api/ai-usage/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider,
        ...(neuronsUsed !== undefined ? { neuronsUsed } : {}),
      }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      ok?: boolean;
      usage?: AiUsageSummary;
    };
    return data?.usage ?? null;
  } catch {
    return null;
  }
}

export interface DevLocalEnvSnapshot {
  ok: boolean;
  exists: boolean;
  rawText: string;
}

export async function fetchDevLocalEnv(): Promise<DevLocalEnvSnapshot | null> {
  if (!import.meta.env.DEV) return null;

  try {
    const response = await fetch('/api/local-env', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as Partial<DevLocalEnvSnapshot>;
    if (!data?.ok) return null;
    return {
      ok: true,
      exists: Boolean(data.exists),
      rawText: typeof data.rawText === 'string' ? data.rawText : '',
    };
  } catch {
    return null;
  }
}

export async function saveDevLocalEnv(
  content: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!import.meta.env.DEV) {
    return {
      ok: false,
      error: 'Sauvegarde directe sur disque disponible uniquement en mode dev.',
    };
  }

  try {
    const response = await fetch('/api/local-env', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
    } | null;
    if (!response.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error ?? `Erreur sauvegarde .env.local (HTTP ${response.status}).`,
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Serveur local /api/local-env inaccessible.',
    };
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Impossible de décoder l'image."));
    img.src = src;
  });
}

/**
 * Télécharge une image (DataURL ou URL locale /api/ai-icons/file/...) en PNG pleine résolution
 * (ex. 512x512, avant toute compression 160x160) sous un nom propre `icone-<slug>.png`.
 */
export async function downloadImageSourceAsPng(
  sourceUrl: string,
  skillName: string
): Promise<string> {
  const slug =
    slugifyFilenamePart(skillName.trim() || 'competence').slice(0, 56) ||
    'competence';
  const filename = `icone-${slug}.png`;

  const response = await fetch(sourceUrl, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error("Impossible de récupérer l'image originale.");
  }
  const blob = await response.blob();

  let pngBlob = blob;
  if (blob.type !== 'image/png') {
    const objectUrl = URL.createObjectURL(blob);
    try {
      const img = await loadImageElement(objectUrl);
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width || 512;
      canvas.height = img.naturalHeight || img.height || 512;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        const converted = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/png')
        );
        if (converted) {
          pngBlob = converted;
        }
      }
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const downloadUrl = URL.createObjectURL(pngBlob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1500);

  return filename;
}
