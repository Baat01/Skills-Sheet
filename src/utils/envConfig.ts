import type { AiProviderId } from '../types/sheet';

export type ConfigStorageMode = 'session' | 'local';

export interface AiClientConfig {
  aiProvider: AiProviderId;
  geminiApiKey: string;
  geminiImageModel: string;
  openaiApiKey: string;
  openaiImageModel: string;
  cloudflareAccountId: string;
  cloudflareApiToken: string;
  cloudflareImageModel: string;
  cloudflareProxyUrl: string;
  sdWebuiUrl: string;
  sdWebuiSteps: number;
  sdWebuiCfgScale: number;
  sdWebuiSize: number;
  comfyuiUrl: string;
  comfyuiCheckpoint: string;
  comfyuiWorkflowPath: string;
  localOpenaiUrl: string;
  localOpenaiApiKey: string;
  localOpenaiModel: string;
  localOpenaiHeaders: string;
}

export const DEFAULT_AI_CLIENT_CONFIG: AiClientConfig = {
  aiProvider: 'gemini',
  geminiApiKey: '',
  geminiImageModel: 'gemini-2.5-flash-image',
  openaiApiKey: '',
  openaiImageModel: 'gpt-image-1',
  cloudflareAccountId: '',
  cloudflareApiToken: '',
  cloudflareImageModel: '@cf/black-forest-labs/flux-2-klein-9b',
  cloudflareProxyUrl: '',
  sdWebuiUrl: 'http://127.0.0.1:7860',
  sdWebuiSteps: 24,
  sdWebuiCfgScale: 7,
  sdWebuiSize: 512,
  comfyuiUrl: 'http://127.0.0.1:8188',
  comfyuiCheckpoint: '',
  comfyuiWorkflowPath: '',
  localOpenaiUrl: 'http://127.0.0.1:8080/v1',
  localOpenaiApiKey: '',
  localOpenaiModel: '',
  localOpenaiHeaders: '',
};

export const CLOUDFLARE_WORKER_PROXY_SNIPPET = `export default {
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
    if (!accountId || !/^@cf\\/[a-zA-Z0-9._/-]+$/.test(model)) {
      return new Response(JSON.stringify({ error: 'accountId ou model invalide' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    const headers = new Headers({ Authorization: request.headers.get('Authorization') || '' });
    const ct = request.headers.get('Content-Type');
    if (ct) headers.set('Content-Type', ct);
    const upstream = await fetch(\`https://api.cloudflare.com/client/v4/accounts/\${encodeURIComponent(accountId)}/ai/run/\${model}\`, {
      method: 'POST', headers, body: request.body,
    });
    const respHeaders = new Headers(upstream.headers);
    Object.entries(cors).forEach(([k, v]) => respHeaders.set(k, v));
    return new Response(upstream.body, { status: upstream.status, headers: respHeaders });
  },
};`;

const STORAGE_MODE_KEY = 'jdr-ai-config-storage-mode-v1';
const STORAGE_DATA_KEY = 'jdr-ai-config-data-v1';

const VALID_PROVIDERS: readonly AiProviderId[] = [
  'gemini-web',
  'cloudflare',
  'gemini',
  'openai',
  'sd-webui',
  'comfyui',
  'openai-compatible',
];

function parseProvider(raw: string | undefined): AiProviderId | undefined {
  if (!raw) return undefined;
  const norm = raw.trim().toLowerCase();
  return (VALID_PROVIDERS as readonly string[]).includes(norm)
    ? (norm as AiProviderId)
    : undefined;
}

function parseIntSafe(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

function parseFloatSafe(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw) return fallback;
  const n = Number.parseFloat(raw.trim());
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

function parseEnvValue(rawValue: string): string {
  const trimmed = rawValue.trim();
  if (trimmed.length === 0) return '';

  if (
    trimmed.length >= 2 &&
    trimmed.startsWith('"') &&
    trimmed.endsWith('"')
  ) {
    return trimmed
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }

  if (
    trimmed.length >= 2 &&
    trimmed.startsWith("'") &&
    trimmed.endsWith("'")
  ) {
    return trimmed.slice(1, -1);
  }

  // Supprime un éventuel commentaire en fin de ligne non guillemeté (précédé d'un espace)
  const inlineComment = /\s+#.*$/.exec(trimmed);
  if (inlineComment) {
    return trimmed.slice(0, inlineComment.index).trim();
  }

  return trimmed;
}

export interface ParsedEnvResult {
  config: Partial<AiClientConfig>;
  rawMap: Record<string, string>;
  recognizedCount: number;
}

const KNOWN_ENV_KEYS = new Set<string>([
  'AI_PROVIDER',
  'GEMINI_API_KEY',
  'GEMINI_IMAGE_MODEL',
  'OPENAI_API_KEY',
  'OPENAI_IMAGE_MODEL',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_IMAGE_MODEL',
  'CLOUDFLARE_PROXY_URL',
  'SD_WEBUI_URL',
  'SD_WEBUI_STEPS',
  'SD_WEBUI_CFG_SCALE',
  'SD_WEBUI_SIZE',
  'COMFYUI_URL',
  'COMFYUI_CHECKPOINT',
  'COMFYUI_WORKFLOW_PATH',
  'LOCAL_OPENAI_URL',
  'LOCAL_OPENAI_API_KEY',
  'LOCAL_OPENAI_MODEL',
  'LOCAL_OPENAI_HEADERS',
]);

/**
 * Parse un fichier `.env` / `.env.local` côté client (gère commentaires `#`,
 * `export`, guillemets simples/doubles, lignes vides et valeurs contenant `=`).
 */
export function parseEnvFile(content: string): ParsedEnvResult {
  const rawMap: Record<string, string> = {};
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  let recognizedCount = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const withoutExport = trimmed.startsWith('export ')
      ? trimmed.slice(7).trim()
      : trimmed;

    const eqIndex = withoutExport.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = withoutExport.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    const value = parseEnvValue(withoutExport.slice(eqIndex + 1));
    rawMap[key] = value;
    if (KNOWN_ENV_KEYS.has(key)) {
      recognizedCount += 1;
    }
  }

  const config: Partial<AiClientConfig> = {};

  const provider = parseProvider(rawMap.AI_PROVIDER);
  if (provider) config.aiProvider = provider;

  if ('GEMINI_API_KEY' in rawMap) config.geminiApiKey = rawMap.GEMINI_API_KEY;
  if ('GEMINI_IMAGE_MODEL' in rawMap && rawMap.GEMINI_IMAGE_MODEL) {
    config.geminiImageModel = rawMap.GEMINI_IMAGE_MODEL;
  }
  if ('OPENAI_API_KEY' in rawMap) config.openaiApiKey = rawMap.OPENAI_API_KEY;
  if ('OPENAI_IMAGE_MODEL' in rawMap && rawMap.OPENAI_IMAGE_MODEL) {
    config.openaiImageModel = rawMap.OPENAI_IMAGE_MODEL;
  }
  if ('CLOUDFLARE_ACCOUNT_ID' in rawMap) {
    config.cloudflareAccountId = rawMap.CLOUDFLARE_ACCOUNT_ID;
  }
  if ('CLOUDFLARE_API_TOKEN' in rawMap) {
    config.cloudflareApiToken = rawMap.CLOUDFLARE_API_TOKEN;
  }
  if ('CLOUDFLARE_IMAGE_MODEL' in rawMap && rawMap.CLOUDFLARE_IMAGE_MODEL) {
    config.cloudflareImageModel = rawMap.CLOUDFLARE_IMAGE_MODEL;
  }
  if ('CLOUDFLARE_PROXY_URL' in rawMap) {
    config.cloudflareProxyUrl = rawMap.CLOUDFLARE_PROXY_URL;
  }
  if ('SD_WEBUI_URL' in rawMap && rawMap.SD_WEBUI_URL) {
    config.sdWebuiUrl = rawMap.SD_WEBUI_URL;
  }
  if ('SD_WEBUI_STEPS' in rawMap) {
    config.sdWebuiSteps = parseIntSafe(rawMap.SD_WEBUI_STEPS, 24, 1, 150);
  }
  if ('SD_WEBUI_CFG_SCALE' in rawMap) {
    config.sdWebuiCfgScale = parseFloatSafe(
      rawMap.SD_WEBUI_CFG_SCALE,
      7,
      1,
      30
    );
  }
  if ('SD_WEBUI_SIZE' in rawMap) {
    config.sdWebuiSize = parseIntSafe(rawMap.SD_WEBUI_SIZE, 512, 256, 1024);
  }
  if ('COMFYUI_URL' in rawMap && rawMap.COMFYUI_URL) {
    config.comfyuiUrl = rawMap.COMFYUI_URL;
  }
  if ('COMFYUI_CHECKPOINT' in rawMap) {
    config.comfyuiCheckpoint = rawMap.COMFYUI_CHECKPOINT;
  }
  if ('COMFYUI_WORKFLOW_PATH' in rawMap) {
    config.comfyuiWorkflowPath = rawMap.COMFYUI_WORKFLOW_PATH;
  }
  if ('LOCAL_OPENAI_URL' in rawMap && rawMap.LOCAL_OPENAI_URL) {
    config.localOpenaiUrl = rawMap.LOCAL_OPENAI_URL;
  }
  if ('LOCAL_OPENAI_API_KEY' in rawMap) {
    config.localOpenaiApiKey = rawMap.LOCAL_OPENAI_API_KEY;
  }
  if ('LOCAL_OPENAI_MODEL' in rawMap) {
    config.localOpenaiModel = rawMap.LOCAL_OPENAI_MODEL;
  }
  if ('LOCAL_OPENAI_HEADERS' in rawMap) {
    config.localOpenaiHeaders = rawMap.LOCAL_OPENAI_HEADERS;
  }

  return { config, rawMap, recognizedCount };
}

export function mergeWithDefaultAiConfig(
  partial: Partial<AiClientConfig>
): AiClientConfig {
  return {
    ...DEFAULT_AI_CLIENT_CONFIG,
    ...partial,
    geminiImageModel:
      partial.geminiImageModel?.trim() ||
      DEFAULT_AI_CLIENT_CONFIG.geminiImageModel,
    openaiImageModel:
      partial.openaiImageModel?.trim() ||
      DEFAULT_AI_CLIENT_CONFIG.openaiImageModel,
    cloudflareImageModel:
      partial.cloudflareImageModel?.trim() ||
      DEFAULT_AI_CLIENT_CONFIG.cloudflareImageModel,
    sdWebuiUrl:
      partial.sdWebuiUrl?.trim() || DEFAULT_AI_CLIENT_CONFIG.sdWebuiUrl,
    comfyuiUrl:
      partial.comfyuiUrl?.trim() || DEFAULT_AI_CLIENT_CONFIG.comfyuiUrl,
    localOpenaiUrl:
      partial.localOpenaiUrl?.trim() || DEFAULT_AI_CLIENT_CONFIG.localOpenaiUrl,
  };
}

function formatEnvValue(value: string): string {
  if (value.length === 0) return '';
  const needsQuotes = /[\s#"'\n\r]/.test(value);
  if (!needsQuotes) return value;
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
  return `"${escaped}"`;
}

function configToEnvRecord(config: AiClientConfig): Record<string, string> {
  return {
    AI_PROVIDER: config.aiProvider,
    CLOUDFLARE_ACCOUNT_ID: config.cloudflareAccountId.trim(),
    CLOUDFLARE_API_TOKEN: config.cloudflareApiToken.trim(),
    CLOUDFLARE_IMAGE_MODEL:
      config.cloudflareImageModel.trim() ||
      DEFAULT_AI_CLIENT_CONFIG.cloudflareImageModel,
    CLOUDFLARE_PROXY_URL: config.cloudflareProxyUrl.trim(),
    GEMINI_API_KEY: config.geminiApiKey.trim(),
    GEMINI_IMAGE_MODEL:
      config.geminiImageModel.trim() ||
      DEFAULT_AI_CLIENT_CONFIG.geminiImageModel,
    OPENAI_API_KEY: config.openaiApiKey.trim(),
    OPENAI_IMAGE_MODEL:
      config.openaiImageModel.trim() ||
      DEFAULT_AI_CLIENT_CONFIG.openaiImageModel,
    SD_WEBUI_URL:
      config.sdWebuiUrl.trim() || DEFAULT_AI_CLIENT_CONFIG.sdWebuiUrl,
    SD_WEBUI_STEPS: String(config.sdWebuiSteps),
    SD_WEBUI_CFG_SCALE: String(config.sdWebuiCfgScale),
    SD_WEBUI_SIZE: String(config.sdWebuiSize),
    COMFYUI_URL:
      config.comfyuiUrl.trim() || DEFAULT_AI_CLIENT_CONFIG.comfyuiUrl,
    COMFYUI_CHECKPOINT: config.comfyuiCheckpoint.trim(),
    COMFYUI_WORKFLOW_PATH: config.comfyuiWorkflowPath.trim(),
    LOCAL_OPENAI_URL:
      config.localOpenaiUrl.trim() || DEFAULT_AI_CLIENT_CONFIG.localOpenaiUrl,
    LOCAL_OPENAI_API_KEY: config.localOpenaiApiKey.trim(),
    LOCAL_OPENAI_MODEL: config.localOpenaiModel.trim(),
    LOCAL_OPENAI_HEADERS: config.localOpenaiHeaders.trim(),
  };
}

/**
 * Sérialise la configuration en fichier `.env.local` propre en préservant
 * les commentaires, l'ordre et les variables personnalisées d'un fichier existant.
 */
export function serializeEnvFile(
  config: AiClientConfig,
  existingRawText?: string
): string {
  const entries = configToEnvRecord(config);

  if (existingRawText && existingRawText.trim().length > 0) {
    const seen = new Set<string>();
    const inputLines = existingRawText.replace(/^\uFEFF/, '').split(/\r?\n/);
    const outputLines = inputLines.map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return line;

      const hasExport = trimmed.startsWith('export ');
      const body = hasExport ? trimmed.slice(7).trim() : trimmed;
      const eqIdx = body.indexOf('=');
      if (eqIdx <= 0) return line;

      const key = body.slice(0, eqIdx).trim();
      if (!(key in entries)) return line;

      seen.add(key);
      const prefix = hasExport ? 'export ' : '';
      return `${prefix}${key}=${formatEnvValue(entries[key])}`;
    });

    const missingLines: string[] = [];
    for (const [key, val] of Object.entries(entries)) {
      if (!seen.has(key) && val.length > 0) {
        missingLines.push(`${key}=${formatEnvValue(val)}`);
      }
    }

    if (missingLines.length > 0) {
      if (
        outputLines.length > 0 &&
        outputLines[outputLines.length - 1].trim() !== ''
      ) {
        outputLines.push('');
      }
      outputLines.push(...missingLines);
    }

    const joined = outputLines.join('\n').replace(/\n*$/, '\n');
    return joined;
  }

  const lines = [
    '# Configuration locale JDR Skill Sheet Builder (ne jamais commiter sur Git)',
    '# Fournisseur par défaut : cloudflare | gemini | openai | sd-webui | comfyui | openai-compatible',
    `AI_PROVIDER=${formatEnvValue(entries.AI_PROVIDER)}`,
    '',
    '# --- Cloudflare Workers AI (Gratuit : 10 000 Neurons/jour, sans CB) ---',
    `CLOUDFLARE_ACCOUNT_ID=${formatEnvValue(entries.CLOUDFLARE_ACCOUNT_ID)}`,
    `CLOUDFLARE_API_TOKEN=${formatEnvValue(entries.CLOUDFLARE_API_TOKEN)}`,
    `CLOUDFLARE_IMAGE_MODEL=${formatEnvValue(entries.CLOUDFLARE_IMAGE_MODEL)}`,
    `CLOUDFLARE_PROXY_URL=${formatEnvValue(entries.CLOUDFLARE_PROXY_URL)}`,
    '',
    '# --- API Cloud ---',
    `GEMINI_API_KEY=${formatEnvValue(entries.GEMINI_API_KEY)}`,
    `GEMINI_IMAGE_MODEL=${formatEnvValue(entries.GEMINI_IMAGE_MODEL)}`,
    `OPENAI_API_KEY=${formatEnvValue(entries.OPENAI_API_KEY)}`,
    `OPENAI_IMAGE_MODEL=${formatEnvValue(entries.OPENAI_IMAGE_MODEL)}`,
    '',
    '# --- IA Locale (GPU PC) ---',
    `SD_WEBUI_URL=${formatEnvValue(entries.SD_WEBUI_URL)}`,
    `SD_WEBUI_STEPS=${formatEnvValue(entries.SD_WEBUI_STEPS)}`,
    `SD_WEBUI_CFG_SCALE=${formatEnvValue(entries.SD_WEBUI_CFG_SCALE)}`,
    `SD_WEBUI_SIZE=${formatEnvValue(entries.SD_WEBUI_SIZE)}`,
    '',
    `COMFYUI_URL=${formatEnvValue(entries.COMFYUI_URL)}`,
    `COMFYUI_CHECKPOINT=${formatEnvValue(entries.COMFYUI_CHECKPOINT)}`,
    `COMFYUI_WORKFLOW_PATH=${formatEnvValue(entries.COMFYUI_WORKFLOW_PATH)}`,
    '',
    '# --- API Universelle / OpenAI-compatible ---',
    `LOCAL_OPENAI_URL=${formatEnvValue(entries.LOCAL_OPENAI_URL)}`,
    `LOCAL_OPENAI_API_KEY=${formatEnvValue(entries.LOCAL_OPENAI_API_KEY)}`,
    `LOCAL_OPENAI_MODEL=${formatEnvValue(entries.LOCAL_OPENAI_MODEL)}`,
    `LOCAL_OPENAI_HEADERS=${formatEnvValue(entries.LOCAL_OPENAI_HEADERS)}`,
    '',
  ];

  return lines.join('\n');
}

// ─── File System Access API (Chrome/Edge) & téléchargement fallback ───────────

export interface EnvFileHandleLike {
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

interface WindowWithFsPicker {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    excludeAcceptAllOption?: boolean;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<EnvFileHandleLike[]>;
}

export function supportsFileSystemAccess(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as WindowWithFsPicker).showOpenFilePicker ===
      'function'
  );
}

export async function pickEnvFileWithFsApi(): Promise<{
  content: string;
  filename: string;
  handle: EnvFileHandleLike;
} | null> {
  if (!supportsFileSystemAccess()) return null;
  const picker = (window as unknown as WindowWithFsPicker).showOpenFilePicker;
  if (!picker) return null;

  try {
    const handles = await picker({
      multiple: false,
      excludeAcceptAllOption: false,
      types: [
        {
          description: 'Fichiers .env / texte',
          accept: { 'text/plain': ['.env', '.local', '.txt'] },
        },
      ],
    });
    const handle = handles[0];
    if (!handle) return null;
    const file = await handle.getFile();
    const content = await file.text();
    return { content, filename: handle.name || file.name, handle };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }
}

export async function writeEnvFileToHandle(
  handle: EnvFileHandleLike,
  content: string
): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(content);
  await writable.close();
}

export function downloadEnvFile(
  content: string,
  filename = '.env.local'
): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// ─── Stockage navigateur local (sessionStorage par défaut ou localStorage opt-in) ───

export function loadStoredAiConfig(): {
  config: AiClientConfig;
  mode: ConfigStorageMode;
  hasStoredConfig: boolean;
} {
  if (typeof window === 'undefined') {
    return {
      config: { ...DEFAULT_AI_CLIENT_CONFIG },
      mode: 'session',
      hasStoredConfig: false,
    };
  }

  let mode: ConfigStorageMode = 'session';
  try {
    const rawMode = window.localStorage.getItem(STORAGE_MODE_KEY);
    if (rawMode === 'local' || rawMode === 'session') {
      mode = rawMode;
    }
  } catch {
    mode = 'session';
  }

  try {
    const storage =
      mode === 'local' ? window.localStorage : window.sessionStorage;
    const raw = storage.getItem(STORAGE_DATA_KEY);
    if (!raw) {
      return {
        config: { ...DEFAULT_AI_CLIENT_CONFIG },
        mode,
        hasStoredConfig: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<AiClientConfig>;
    return {
      config: mergeWithDefaultAiConfig(parsed),
      mode,
      hasStoredConfig: true,
    };
  } catch {
    return {
      config: { ...DEFAULT_AI_CLIENT_CONFIG },
      mode,
      hasStoredConfig: false,
    };
  }
}

export function saveStoredAiConfig(
  config: AiClientConfig,
  mode: ConfigStorageMode
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_MODE_KEY, mode);
    const serialized = JSON.stringify(config);
    if (mode === 'local') {
      window.localStorage.setItem(STORAGE_DATA_KEY, serialized);
      window.sessionStorage.removeItem(STORAGE_DATA_KEY);
    } else {
      window.sessionStorage.setItem(STORAGE_DATA_KEY, serialized);
      window.localStorage.removeItem(STORAGE_DATA_KEY);
    }
  } catch {
    // Stockage navigateur bloqué (navigation privée stricte)
  }
}

export function clearAllStoredAiKeys(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(STORAGE_DATA_KEY);
    window.localStorage.removeItem(STORAGE_DATA_KEY);
    window.localStorage.removeItem(STORAGE_MODE_KEY);
  } catch {
    // Ignorer
  }
}

export function parseCustomHeadersJson(
  raw: string
): { ok: true; headers: Record<string, string> } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, headers: {} };

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return {
        ok: false,
        error: 'Les en-têtes JSON doivent être un objet clé/valeur.',
      };
    }
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' || typeof v === 'number') {
        headers[k] = String(v);
      }
    }
    return { ok: true, headers };
  } catch {
    return {
      ok: false,
      error: 'JSON invalide dans les en-têtes personnalisés (ex. {"X-Title":"JDR"}).',
    };
  }
}
