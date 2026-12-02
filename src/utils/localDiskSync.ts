import {
  validateCharacterSheetJson,
  validateSavedSkillsJson,
} from '../store/useSheetStore';
import type { CharacterSheet, SavedSkill } from '../types/sheet';
import { slugifyFilenamePart } from './sheetSerializer';

export interface LocalDiskSnapshot {
  available: boolean;
  sheets: CharacterSheet[];
  savedSkills: SavedSkill[];
}

export type LocalDiskSaveResult =
  | { ok: true; filename: string }
  | { ok: false; error: string };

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
    return { available: false, sheets: [], savedSkills: [] };
  }

  try {
    const response = await fetch('/api/local-sheets', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      return { available: false, sheets: [], savedSkills: [] };
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return { available: false, sheets: [], savedSkills: [] };
    }

    const data = (await response.json()) as {
      available?: boolean;
      sheets?: Array<{ filename?: string; slug?: string; sheet?: unknown }>;
      savedSkills?: unknown[];
    };

    if (!data || data.available !== true) {
      return { available: false, sheets: [], savedSkills: [] };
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
      sheets: validSheets,
      savedSkills: validSkills,
    };
  } catch {
    return { available: false, sheets: [], savedSkills: [] };
  }
}

export async function saveSheetToLocalDisk(
  sheet: CharacterSheet
): Promise<LocalDiskSaveResult> {
  if (!import.meta.env.DEV) {
    return {
      ok: false,
      error: 'Sauvegarde disque disponible uniquement en mode développement local.',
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
      error: 'Sauvegarde disque disponible uniquement en mode développement local.',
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
