import type { AiProviderId } from '../types/sheet';
import type { AiIconHistoryItem, AiUsageSummary } from './aiLocalApi';

const IDB_NAME = 'jdr-skill-sheet-ai-icons-db';
const IDB_VERSION = 1;
const IDB_STORE = 'icons';

const WEB_USAGE_STORAGE_KEY = 'jdr-ai-usage-web-v1';
const CLOUDFLARE_DAILY_NEURONS_LIMIT = 10_000;

interface StoredWebIconRecord {
  id: string;
  filename: string;
  skillId?: string;
  skillName: string;
  prompt: string;
  provider: AiProviderId;
  model: string;
  createdAt: string;
  blob: Blob;
}

const activeObjectUrls = new Map<string, string>();

function openIconsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponible dans ce navigateur.'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        const store = db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("Impossible d'ouvrir IndexedDB."));
  });
}

function getOrCreateObjectUrl(id: string, blob: Blob): string {
  const existing = activeObjectUrls.get(id);
  if (existing) return existing;
  const url = URL.createObjectURL(blob);
  activeObjectUrls.set(id, url);
  return url;
}

function toPublicItem(record: StoredWebIconRecord): AiIconHistoryItem {
  return {
    id: record.id,
    filename: record.filename,
    ...(record.skillId ? { skillId: record.skillId } : {}),
    skillName: record.skillName,
    prompt: record.prompt,
    provider: record.provider,
    model: record.model,
    createdAt: record.createdAt,
    url: getOrCreateObjectUrl(record.id, record.blob),
  };
}

function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim()
  );
  if (!match) {
    throw new Error('DataURL image invalide.');
  }
  const mime = match[1];
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function listWebAiIcons(): Promise<AiIconHistoryItem[]> {
  try {
    const db = await openIconsDb();
    const records = await new Promise<StoredWebIconRecord[]>(
      (resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).getAll();
        req.onsuccess = () =>
          resolve((req.result as StoredWebIconRecord[]) ?? []);
        req.onerror = () => reject(req.error);
      }
    );
    db.close();

    records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return records.map(toPublicItem);
  } catch {
    return [];
  }
}

export async function saveWebAiIcon(input: {
  imageDataUrl: string;
  skillId?: string;
  skillName: string;
  prompt: string;
  provider: AiProviderId;
  model: string;
}): Promise<AiIconHistoryItem | null> {
  try {
    const blob = dataUrlToBlob(input.imageDataUrl);
    const ext = blob.type.includes('png')
      ? 'png'
      : blob.type.includes('webp')
        ? 'webp'
        : 'jpg';
    const ts = Date.now();
    const rand = Math.random().toString(36).slice(2, 6);
    const slug =
      (input.skillName || 'icone')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'icone';

    const record: StoredWebIconRecord = {
      id: `web-ai-${ts.toString(36)}-${rand}`,
      filename: `${ts}-${slug}-${rand}.${ext}`,
      ...(input.skillId ? { skillId: input.skillId } : {}),
      skillName: input.skillName.trim() || 'Icône IA',
      prompt: input.prompt.slice(0, 1200),
      provider: input.provider,
      model: input.model,
      createdAt: new Date(ts).toISOString(),
      blob,
    };

    const db = await openIconsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();

    return toPublicItem(record);
  } catch {
    return null;
  }
}

export async function deleteWebAiIcon(id: string): Promise<boolean> {
  try {
    const db = await openIconsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();

    const url = activeObjectUrls.get(id);
    if (url) {
      URL.revokeObjectURL(url);
      activeObjectUrls.delete(id);
    }
    return true;
  } catch {
    return false;
  }
}

// ─── Suivi crédits & quotas navigateur (localStorage, reset auto 00h UTC) ────

interface WebUsageDisk {
  utcDate: string;
  cloudflare: {
    neuronsUsed: number;
    generationsToday: number;
    totalGenerations: number;
    rateLimitRemaining?: string;
  };
  gemini: {
    generationsToday: number;
    totalGenerations: number;
    rateLimitRemaining?: string;
  };
  openai: {
    generationsToday: number;
    totalGenerations: number;
    rateLimitRemaining?: string;
  };
  local: {
    totalGenerations: number;
  };
}

function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function createEmptyWebUsage(todayUtc: string): WebUsageDisk {
  return {
    utcDate: todayUtc,
    cloudflare: { neuronsUsed: 0, generationsToday: 0, totalGenerations: 0 },
    gemini: { generationsToday: 0, totalGenerations: 0 },
    openai: { generationsToday: 0, totalGenerations: 0 },
    local: { totalGenerations: 0 },
  };
}

function readWebUsageDisk(): WebUsageDisk {
  const todayUtc = getTodayUtcDate();
  const empty = createEmptyWebUsage(todayUtc);
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(WEB_USAGE_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<WebUsageDisk>;
    const sameDay = parsed.utcDate === todayUtc;
    return {
      utcDate: todayUtc,
      cloudflare: {
        neuronsUsed: sameDay
          ? Math.max(0, Math.round(parsed.cloudflare?.neuronsUsed ?? 0))
          : 0,
        generationsToday: sameDay
          ? Math.max(0, Math.round(parsed.cloudflare?.generationsToday ?? 0))
          : 0,
        totalGenerations: Math.max(
          0,
          Math.round(parsed.cloudflare?.totalGenerations ?? 0)
        ),
        ...(sameDay && parsed.cloudflare?.rateLimitRemaining
          ? { rateLimitRemaining: parsed.cloudflare.rateLimitRemaining }
          : {}),
      },
      gemini: {
        generationsToday: sameDay
          ? Math.max(0, Math.round(parsed.gemini?.generationsToday ?? 0))
          : 0,
        totalGenerations: Math.max(
          0,
          Math.round(parsed.gemini?.totalGenerations ?? 0)
        ),
        ...(sameDay && parsed.gemini?.rateLimitRemaining
          ? { rateLimitRemaining: parsed.gemini.rateLimitRemaining }
          : {}),
      },
      openai: {
        generationsToday: sameDay
          ? Math.max(0, Math.round(parsed.openai?.generationsToday ?? 0))
          : 0,
        totalGenerations: Math.max(
          0,
          Math.round(parsed.openai?.totalGenerations ?? 0)
        ),
        ...(sameDay && parsed.openai?.rateLimitRemaining
          ? { rateLimitRemaining: parsed.openai.rateLimitRemaining }
          : {}),
      },
      local: {
        totalGenerations: Math.max(
          0,
          Math.round(parsed.local?.totalGenerations ?? 0)
        ),
      },
    };
  } catch {
    return empty;
  }
}

function writeWebUsageDisk(data: WebUsageDisk): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WEB_USAGE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignorer
  }
}

function estimateNeurons(model: string, referenceCount: number): number {
  const m = model.toLowerCase();
  const refs = Math.max(0, Math.min(4, referenceCount));
  if (m.includes('flux-1-schnell')) return 45;
  if (m.includes('flux-2-klein-4b')) return 120 + refs * 40;
  if (m.includes('flux-2-klein-9b')) return 220 + refs * 60;
  if (m.includes('flux-2')) return 320 + refs * 80;
  return 150;
}

function toUsageSummary(
  disk: WebUsageDisk,
  cfAccountId?: string
): AiUsageSummary {
  const cfDashboardUrl = cfAccountId?.trim()
    ? `https://dash.cloudflare.com/${encodeURIComponent(cfAccountId.trim())}/ai/workers-ai`
    : 'https://dash.cloudflare.com/?to=/:account/ai/workers-ai';

  return {
    utcDate: disk.utcDate,
    cloudflare: {
      limit: CLOUDFLARE_DAILY_NEURONS_LIMIT,
      neuronsUsed: disk.cloudflare.neuronsUsed,
      neuronsRemaining: Math.max(
        0,
        CLOUDFLARE_DAILY_NEURONS_LIMIT - disk.cloudflare.neuronsUsed
      ),
      generationsToday: disk.cloudflare.generationsToday,
      totalGenerations: disk.cloudflare.totalGenerations,
      source: 'estimated',
      rateLimitRemaining: disk.cloudflare.rateLimitRemaining,
      dashboardUrl: cfDashboardUrl,
    },
    gemini: {
      generationsToday: disk.gemini.generationsToday,
      totalGenerations: disk.gemini.totalGenerations,
      rateLimitRemaining: disk.gemini.rateLimitRemaining,
      dashboardUrl: 'https://aistudio.google.com/rate-limit',
    },
    openai: {
      generationsToday: disk.openai.generationsToday,
      totalGenerations: disk.openai.totalGenerations,
      rateLimitRemaining: disk.openai.rateLimitRemaining,
      dashboardUrl: 'https://platform.openai.com/usage',
    },
    local: {
      unlimited: true,
      totalGenerations: disk.local.totalGenerations,
    },
  };
}

export function getWebAiUsageSummary(cfAccountId?: string): AiUsageSummary {
  return toUsageSummary(readWebUsageDisk(), cfAccountId);
}

export function recordWebAiUsage(params: {
  provider: AiProviderId;
  model: string;
  referenceCount: number;
  rateLimitRemaining?: string;
  cfAccountId?: string;
}): AiUsageSummary {
  const disk = readWebUsageDisk();
  if (params.provider === 'cloudflare') {
    disk.cloudflare.neuronsUsed += estimateNeurons(
      params.model,
      params.referenceCount
    );
    disk.cloudflare.generationsToday += 1;
    disk.cloudflare.totalGenerations += 1;
    if (params.rateLimitRemaining) {
      disk.cloudflare.rateLimitRemaining = params.rateLimitRemaining;
    }
  } else if (params.provider === 'gemini') {
    disk.gemini.generationsToday += 1;
    disk.gemini.totalGenerations += 1;
    if (params.rateLimitRemaining) {
      disk.gemini.rateLimitRemaining = params.rateLimitRemaining;
    }
  } else if (params.provider === 'openai') {
    disk.openai.generationsToday += 1;
    disk.openai.totalGenerations += 1;
    if (params.rateLimitRemaining) {
      disk.openai.rateLimitRemaining = params.rateLimitRemaining;
    }
  } else {
    disk.local.totalGenerations += 1;
  }
  writeWebUsageDisk(disk);
  return toUsageSummary(disk, params.cfAccountId);
}

export function resetWebAiUsage(
  provider: 'cloudflare' | 'gemini' | 'openai' | 'all',
  neuronsUsed?: number,
  cfAccountId?: string
): AiUsageSummary {
  const disk = readWebUsageDisk();
  if (provider === 'cloudflare' || provider === 'all') {
    const calibrated =
      typeof neuronsUsed === 'number' && Number.isFinite(neuronsUsed)
        ? Math.max(
            0,
            Math.min(CLOUDFLARE_DAILY_NEURONS_LIMIT, Math.round(neuronsUsed))
          )
        : 0;
    disk.cloudflare.neuronsUsed = calibrated;
    if (calibrated === 0) disk.cloudflare.generationsToday = 0;
  }
  if (provider === 'gemini' || provider === 'all') {
    disk.gemini.generationsToday = 0;
  }
  if (provider === 'openai' || provider === 'all') {
    disk.openai.generationsToday = 0;
  }
  writeWebUsageDisk(disk);
  return toUsageSummary(disk, cfAccountId);
}
