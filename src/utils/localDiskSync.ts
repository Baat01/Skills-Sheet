import {
  validateCharacterSheetJson,
  validateSavedSkillsJson,
} from '../store/useSheetStore';
import type {
  AiProviderId,
  AiStylePreset,
  CharacterSheet,
  SavedSkill,
} from '../types/sheet';
import { slugifyFilenamePart } from './sheetSerializer';

export interface ProviderCapabilityStatus {
  id: AiProviderId;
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

export interface LocalCapabilities {
  available: boolean;
  aiAvailable: boolean;
  aiProvider: AiProviderId;
  aiModel?: string;
  providers?: ProviderCapabilityStatus[];
}

export interface LocalDiskSnapshot extends LocalCapabilities {
  sheets: CharacterSheet[];
  savedSkills: SavedSkill[];
}

export type LocalDiskSaveResult =
  | { ok: true; filename: string }
  | { ok: false; error: string };

export interface GenerateIconRequest {
  provider?: AiProviderId;
  model?: string;
  skillName: string;
  rawText: string;
  instructions: string;
  stylePreset: AiStylePreset;
  referenceImages: string[];
}

export type GenerateIconResponse =
  | { ok: true; imageDataUrl: string; provider: AiProviderId; model: string }
  | { ok: false; error: string; code?: string; provider?: string };

const KNOWN_PROVIDERS: readonly AiProviderId[] = [
  'gemini-web',
  'cloudflare',
  'gemini',
  'openai',
  'sd-webui',
  'comfyui',
  'openai-compatible',
];

function normalizeProviderId(raw: unknown): AiProviderId {
  if (
    typeof raw === 'string' &&
    (KNOWN_PROVIDERS as readonly string[]).includes(raw)
  ) {
    return raw as AiProviderId;
  }
  return 'gemini';
}

// Mémorise le slug de fichier d'origine pour réécrire dans le même fichier lors de la sauvegarde
const sheetIdToDiskSlug = new Map<string, string>();

function deriveDiskSlug(sheet: CharacterSheet): string {
  const existing = sheetIdToDiskSlug.get(sheet.id);
  if (existing) return existing;

  const base = sheet.characterName?.trim() || sheet.sheetTitle.trim() || 'fiche';
  const slug = slugifyFilenamePart(base).slice(0, 64) || 'fiche';
  return slug;
}

/**
 * Détecte silencieusement le middleware dev `/api/local-sheets`.
 * En production (GitHub Pages / vite preview), retourne `available: false`
 * sans aucune requête réseau ni erreur console.
 */
export async function fetchLocalDiskSnapshot(): Promise<LocalDiskSnapshot> {
  if (!import.meta.env.DEV) {
    return {
      available: false,
      aiAvailable: false,
      aiProvider: 'gemini',
      sheets: [],
      savedSkills: [],
    };
  }

  try {
    const response = await fetch('/api/local-sheets', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      return {
        available: false,
        aiAvailable: false,
        aiProvider: 'gemini',
        sheets: [],
        savedSkills: [],
      };
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        available: false,
        aiAvailable: false,
        aiProvider: 'gemini',
        sheets: [],
        savedSkills: [],
      };
    }

    const data = (await response.json()) as {
      available?: boolean;
      aiAvailable?: boolean;
      aiProvider?: string;
      aiModel?: string;
      providers?: ProviderCapabilityStatus[];
      sheets?: Array<{ filename?: string; slug?: string; sheet?: unknown }>;
      savedSkills?: unknown[];
    };

    if (!data || data.available !== true) {
      return {
        available: false,
        aiAvailable: false,
        aiProvider: 'gemini',
        sheets: [],
        savedSkills: [],
      };
    }

    const validSheets: CharacterSheet[] = [];
    if (Array.isArray(data.sheets)) {
      for (const entry of data.sheets) {
        const result = validateCharacterSheetJson(entry.sheet);
        if (result.ok) {
          validSheets.push(result.sheet);
          if (typeof entry.slug === 'string' && entry.slug.trim().length > 0) {
            sheetIdToDiskSlug.set(result.sheet.id, entry.slug.trim());
          }
        }
      }
    }

    let validSkills: SavedSkill[] = [];
    if (Array.isArray(data.savedSkills)) {
      const libResult = validateSavedSkillsJson(data.savedSkills);
      if (libResult.ok) {
        validSkills = libResult.savedSkills;
      }
    }

    return {
      available: true,
      aiAvailable: Boolean(data.aiAvailable),
      aiProvider: normalizeProviderId(data.aiProvider),
      aiModel: typeof data.aiModel === 'string' ? data.aiModel : undefined,
      providers: Array.isArray(data.providers) ? data.providers : undefined,
      sheets: validSheets,
      savedSkills: validSkills,
    };
  } catch {
    return {
      available: false,
      aiAvailable: false,
      aiProvider: 'gemini',
      sheets: [],
      savedSkills: [],
    };
  }
}

export async function fetchLocalCapabilities(): Promise<LocalCapabilities> {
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

    const data = (await response.json()) as Partial<LocalCapabilities>;
    return {
      available: Boolean(data.available),
      aiAvailable: Boolean(data.aiAvailable),
      aiProvider: normalizeProviderId(data.aiProvider),
      aiModel: typeof data.aiModel === 'string' ? data.aiModel : undefined,
      providers: Array.isArray(data.providers) ? data.providers : undefined,
    };
  } catch {
    return { available: false, aiAvailable: false, aiProvider: 'gemini' };
  }
}

export async function generateAiSkillIcon(
  payload: GenerateIconRequest
): Promise<GenerateIconResponse> {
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
      provider: normalizeProviderId(data.provider),
      model: data.model ?? '',
    };
  } catch {
    return {
      ok: false,
      error: 'Impossible de contacter le serveur local /api/generate-icon.',
    };
  }
}

export async function saveSheetToLocalDisk(
  sheet: CharacterSheet
): Promise<LocalDiskSaveResult> {
  if (!import.meta.env.DEV) {
    return {
      ok: false,
      error:
        'Sauvegarde disque disponible uniquement en mode développement local.',
    };
  }

  try {
    const slug = deriveDiskSlug(sheet);
    const response = await fetch('/api/local-sheets/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sheet, slug }),
    });

    const data = (await response.json()) as {
      ok?: boolean;
      filename?: string;
      slug?: string;
      error?: string;
    };

    if (!response.ok || !data.ok || !data.filename) {
      return {
        ok: false,
        error: data.error ?? 'Échec de la sauvegarde de la fiche sur le disque.',
      };
    }

    if (typeof data.slug === 'string') {
      sheetIdToDiskSlug.set(sheet.id, data.slug);
    }

    return { ok: true, filename: data.filename };
  } catch {
    return {
      ok: false,
      error: 'Serveur de synchronisation locale inaccessible.',
    };
  }
}

export async function saveLibraryToLocalDisk(
  savedSkills: SavedSkill[]
): Promise<LocalDiskSaveResult> {
  if (!import.meta.env.DEV) {
    return {
      ok: false,
      error:
        'Sauvegarde disque disponible uniquement en mode développement local.',
    };
  }

  try {
    const response = await fetch('/api/local-sheets/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ savedSkills }),
    });

    const data = (await response.json()) as {
      ok?: boolean;
      filename?: string;
      error?: string;
    };

    if (!response.ok || !data.ok || !data.filename) {
      return {
        ok: false,
        error:
          data.error ??
          'Échec de la sauvegarde de la bibliothèque sur le disque.',
      };
    }

    return { ok: true, filename: data.filename };
  } catch {
    return {
      ok: false,
      error: 'Serveur de synchronisation locale inaccessible.',
    };
  }
}
