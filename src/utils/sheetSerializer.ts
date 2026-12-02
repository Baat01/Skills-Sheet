import {
  validateCharacterSheetJson,
  validateSavedSkillsJson,
} from '../store/useSheetStore';
import type {
  CharacterSheet,
  JsonImportResult,
  LibraryImportResult,
  PackImportResult,
  SavedSkill,
  SheetsPackBundle,
  SkillLibraryBundle,
} from '../types/sheet';

const MAX_JSON_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 Mo

export function slugifyFilenamePart(input: string): string {
  return input
    .replace(/[œŒ]/g, 'oe')
    .replace(/[æÆ]/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildSheetFileSlug(sheet: CharacterSheet): string {
  const charSlug = sheet.characterName
    ? slugifyFilenamePart(sheet.characterName)
    : '';
  const titleSlug = slugifyFilenamePart(sheet.sheetTitle);

  let combined = '';
  if (charSlug && titleSlug && !charSlug.includes(titleSlug)) {
    combined = `${charSlug}-${titleSlug}`;
  } else {
    combined = charSlug || titleSlug || 'fiche-competences-jdr';
  }

  const trimmed = combined.slice(0, 72).replace(/-+$/g, '');
  return trimmed || 'fiche-competences-jdr';
}

function generateUniqueSheetId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `sheet-${crypto.randomUUID()}`;
  }
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `sheet-${Date.now().toString(36)}-${randomPart}`;
}

function triggerJsonDownload(
  payload: unknown,
  filename: string
): ExportJsonResult {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);

  return {
    filename,
    json,
    bytes: blob.size,
  };
}

export function serializeSheetToJson(sheet: CharacterSheet): string {
  return JSON.stringify(sheet, null, 2);
}

export interface ExportJsonResult {
  filename: string;
  json: string;
  bytes: number;
}

export function downloadSheetAsJson(sheet: CharacterSheet): ExportJsonResult {
  return triggerJsonDownload(sheet, `${buildSheetFileSlug(sheet)}.json`);
}

export function downloadSkillLibraryAsJson(
  savedSkills: SavedSkill[]
): ExportJsonResult {
  const bundle: SkillLibraryBundle = {
    kind: 'jdr-skill-library',
    version: 1,
    exportedAt: new Date().toISOString(),
    savedSkills,
  };
  return triggerJsonDownload(bundle, 'bibliotheque-competences-jdr.json');
}

export function downloadSheetsPackAsJson(
  sheets: CharacterSheet[],
  savedSkills: SavedSkill[]
): ExportJsonResult {
  const bundle: SheetsPackBundle = {
    kind: 'jdr-sheets-pack',
    version: 1,
    exportedAt: new Date().toISOString(),
    sheets,
    savedSkills,
  };
  return triggerJsonDownload(bundle, 'pack-fiches-jdr.json');
}

/**
 * Valide strictement une fiche JSON et lui attribue un nouvel ID unique
 * afin de garantir qu'aucune fiche existante dans le store ne soit écrasée.
 */
export function parseAndPrepareImportedSheet(raw: unknown): JsonImportResult {
  const validation = validateCharacterSheetJson(raw);
  if (!validation.ok) {
    return validation;
  }

  return {
    ok: true,
    sheet: {
      ...validation.sheet,
      id: generateUniqueSheetId(),
    },
  };
}

async function readTextFromFile(
  file: File
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  if (!file || file.size === 0) {
    return {
      ok: false,
      error: 'Le fichier sélectionné est vide.',
    };
  }

  if (file.size > MAX_JSON_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: 'Le fichier JSON est trop volumineux (maximum 25 Mo).',
    };
  }

  try {
    const text = await file.text();
    return { ok: true, text };
  } catch {
    return {
      ok: false,
      error: 'Impossible de lire le contenu du fichier sélectionné.',
    };
  }
}

export async function readAndValidateJsonFile(
  file: File
): Promise<JsonImportResult> {
  const read = await readTextFromFile(file);
  if (!read.ok) return read;
  return parseAndPrepareImportedSheet(read.text);
}

export async function readAndValidateLibraryJsonFile(
  file: File
): Promise<LibraryImportResult> {
  const read = await readTextFromFile(file);
  if (!read.ok) return read;
  return validateSavedSkillsJson(read.text);
}

export async function readAndValidatePackJsonFile(
  file: File
): Promise<PackImportResult> {
  const read = await readTextFromFile(file);
  if (!read.ok) return read;

  let parsed: unknown;
  try {
    parsed = JSON.parse(read.text) as unknown;
  } catch {
    return {
      ok: false,
      error: 'JSON invalide : impossible de parser le pack.',
    };
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    Array.isArray(parsed) ||
    !Array.isArray((parsed as { sheets?: unknown }).sheets)
  ) {
    return {
      ok: false,
      error:
        'Format de pack invalide : un objet contenant un tableau "sheets" est attendu.',
    };
  }

  const rawSheets = (parsed as { sheets: unknown[] }).sheets;
  const validatedSheets: CharacterSheet[] = [];

  for (let i = 0; i < rawSheets.length; i += 1) {
    const res = parseAndPrepareImportedSheet(rawSheets[i]);
    if (!res.ok) {
      return {
        ok: false,
        error: `Fiche #${i + 1} du pack invalide : ${res.error}`,
      };
    }
    validatedSheets.push(res.sheet);
  }

  let validatedSkills: SavedSkill[] = [];
  const rawSkills = (parsed as { savedSkills?: unknown }).savedSkills;
  if (rawSkills !== undefined) {
    const libRes = validateSavedSkillsJson(rawSkills);
    if (!libRes.ok) {
      return libRes;
    }
    validatedSkills = libRes.savedSkills;
  }

  return {
    ok: true,
    sheets: validatedSheets,
    savedSkills: validatedSkills,
  };
}
