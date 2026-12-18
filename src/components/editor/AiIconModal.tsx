import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Cloud,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileUp,
  Gauge,
  History,
  ImagePlus,
  KeyRound,
  Loader2,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AiProviderId, AiStylePreset, SheetTheme } from '../../types/sheet';
import {
  generateSkillIconHybrid,
  probeBrowserCapabilities,
  testProviderConnection,
  type ConnectionTestResult,
} from '../../utils/aiBrowserClient';
import {
  deleteAiIconHistory,
  downloadImageSourceAsPng,
  fetchAiIconsHistory,
  fetchDevLocalCapabilities,
  fetchDevLocalEnv,
  resetAiUsageCounter,
  saveDevAiIconToHistory,
  saveDevLocalEnv,
  type AiIconHistoryItem,
  type AiUsageSummary,
  type DevLocalCapabilities,
} from '../../utils/aiLocalApi';
import {
  deleteWebAiIcon,
  getWebAiUsageSummary,
  listWebAiIcons,
  resetWebAiUsage,
  saveWebAiIcon,
} from '../../utils/aiWebStorage';
import {
  CLOUDFLARE_WORKER_PROXY_SNIPPET,
  DEFAULT_AI_CLIENT_CONFIG,
  clearAllStoredAiKeys,
  downloadEnvFile,
  loadStoredAiConfig,
  mergeWithDefaultAiConfig,
  parseEnvFile,
  pickEnvFileWithFsApi,
  saveStoredAiConfig,
  serializeEnvFile,
  supportsFileSystemAccess,
  writeEnvFileToHandle,
  type AiClientConfig,
  type ConfigStorageMode,
  type EnvFileHandleLike,
} from '../../utils/envConfig';
import {
  ImageProcessingError,
  extractFirstImageFile,
  processReferenceImage,
  processSkillIcon,
} from '../../utils/imageProcessor';
import type {
  LocalCapabilities,
  ProviderCapabilityStatus,
} from '../../utils/localDiskSync';
import { buildManualRpgIconPrompt } from '../../utils/promptBuilder';
import {
  getSkillIconFrameInnerStyle,
  getSkillIconFrameOuterStyle,
} from '../canvas/SkillCard';

export interface AiIconModalProps {
  isOpen: boolean;
  onClose: () => void;
  skillId?: string;
  skillName: string;
  skillDescription: string;
  sheetTheme: SheetTheme;
  localCapabilities: LocalCapabilities;
  onApplyIcon: (iconDataUrl: string) => void;
}

interface ReferenceThumb {
  id: string;
  dataUrl: string;
  width: number;
  height: number;
}

type ModalTab = 'generate' | 'history' | 'config';
type HistoryScope = 'all' | 'current-skill';

const STYLE_PRESET_OPTIONS: readonly {
  value: AiStylePreset;
  label: string;
  subtitle: string;
}[] = [
    {
      value: 'dark-fantasy',
      label: 'Grimoire Dark Fantasy',
      subtitle: 'Peinture digitale RPG, éclairage dramatique',
    },
    {
      value: 'shinobi-ink',
      label: 'Parchemin Shinobi',
      subtitle: 'Illustration stylisée encre & lavis, couleurs franches',
    },
    {
      value: 'custom',
      label: 'Libre',
      subtitle: 'Suit vos instructions artistiques',
    },
  ];

const GEMINI_WEB_URL = 'https://gemini.google.com/app';
const GEMINI_WEB_MODEL_LABEL = 'Gemini Web (Nano Banana)';

const PROVIDER_DISPLAY_META: Record<
  AiProviderId,
  {
    label: string;
    shortLabel: string;
    kind: 'cloud' | 'local';
    supportsReferences: 'native' | 'img2img' | 'none';
  }
> = {
  'gemini-web': {
    label: 'Gemini Web (AI Plus / Gratuit)',
    shortLabel: 'Gemini Web (AI Plus / Gratuit)',
    kind: 'cloud',
    supportsReferences: 'native',
  },
  cloudflare: {
    label: 'Cloudflare (FLUX.2 Gratuit)',
    shortLabel: 'Cloudflare (FLUX.2 Gratuit)',
    kind: 'cloud',
    supportsReferences: 'native',
  },
  gemini: {
    label: 'Gemini',
    shortLabel: 'Gemini',
    kind: 'cloud',
    supportsReferences: 'native',
  },
  openai: {
    label: 'OpenAI',
    shortLabel: 'OpenAI',
    kind: 'cloud',
    supportsReferences: 'native',
  },
  'sd-webui': {
    label: 'Forge / A1111',
    shortLabel: 'Forge / A1111',
    kind: 'local',
    supportsReferences: 'img2img',
  },
  comfyui: {
    label: 'ComfyUI',
    shortLabel: 'ComfyUI',
    kind: 'local',
    supportsReferences: 'none',
  },
  'openai-compatible': {
    label: 'API Universelle',
    shortLabel: 'API Universelle',
    kind: 'local',
    supportsReferences: 'none',
  },
};

const CLOUDFLARE_MODEL_OPTIONS: readonly {
  id: string;
  label: string;
  hint: string;
  supportsReferences: boolean;
}[] = [
    {
      id: '@cf/black-forest-labs/flux-2-klein-9b',
      label: 'FLUX.2 Klein 9B',
      hint: 'Meilleure qualité · Réf.',
      supportsReferences: true,
    },
    {
      id: '@cf/black-forest-labs/flux-2-klein-4b',
      label: 'FLUX.2 Klein 4B',
      hint: 'Économe · Réf.',
      supportsReferences: true,
    },
    {
      id: '@cf/black-forest-labs/flux-1-schnell',
      label: 'FLUX.1 Schnell',
      hint: 'Très léger · Texte seul',
      supportsReferences: false,
    },
  ];

const CLOUD_PROVIDER_IDS: readonly AiProviderId[] = [
  'cloudflare',
  'gemini',
  'openai',
];
const LOCAL_PROVIDER_IDS: readonly AiProviderId[] = [
  'sd-webui',
  'comfyui',
  'openai-compatible',
];

const MAX_REFERENCE_IMAGES = 3;

function formatNumberFr(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '\u202F');
}

function formatHistoryDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

function getShortModelLabel(model: string): string {
  const parts = model.split('/');
  return parts[parts.length - 1] || model;
}

function extractClipboardImageOnly(
  clipboardData: DataTransfer | null
): File | null {
  if (!clipboardData) return null;
  if (clipboardData.items && clipboardData.items.length > 0) {
    for (let i = 0; i < clipboardData.items.length; i += 1) {
      const item = clipboardData.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
  }
  if (clipboardData.files && clipboardData.files.length > 0) {
    for (let i = 0; i < clipboardData.files.length; i += 1) {
      const file = clipboardData.files[i];
      if (file && file.type.startsWith('image/')) {
        return file;
      }
    }
  }
  return null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        resolve(reader.result);
      } else {
        reject(new Error("Impossible de lire l'image collée ou sélectionnée."));
      }
    };
    reader.onerror = () =>
      reject(new Error("Erreur lors de la lecture du fichier image."));
    reader.readAsDataURL(file);
  });
}

function getProviderBadgeText(status: ProviderCapabilityStatus | undefined): {
  label: string;
  dotClass: string;
  textClass: string;
} {
  if (!status) {
    return {
      label: 'Inconnu',
      dotClass: 'bg-slate-500',
      textClass: 'text-slate-400',
    };
  }

  if (status.id === 'gemini-web') {
    return {
      label: 'Zéro clé API • 100 % Web',
      dotClass: 'bg-emerald-400',
      textClass: 'text-emerald-300',
    };
  }

  if (status.kind === 'cloud') {
    return status.ready
      ? {
        label: 'Prêt',
        dotClass: 'bg-emerald-400',
        textClass: 'text-emerald-300',
      }
      : {
        label: status.detail?.includes('CORS')
          ? 'Proxy CORS'
          : 'Non configuré',
        dotClass: 'bg-amber-400',
        textClass: 'text-amber-300',
      };
  }

  if (status.id === 'openai-compatible' && status.ready) {
    return {
      label: status.reachable ? 'Configuré' : 'Configuré',
      dotClass: 'bg-emerald-400',
      textClass: 'text-emerald-300',
    };
  }

  if (status.reachable && status.ready) {
    return {
      label: 'Serveur détecté',
      dotClass: 'bg-emerald-400',
      textClass: 'text-emerald-300',
    };
  }

  if (status.detail?.includes('--api')) {
    return {
      label: '--api requis',
      dotClass: 'bg-amber-400',
      textClass: 'text-amber-300',
    };
  }

  return {
    label: 'Hors ligne',
    dotClass: 'bg-slate-500',
    textClass: 'text-slate-400',
  };
}

function SecretInput({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded border border-slate-800 bg-slate-950/90 pl-2.5 pr-8 py-1.5 text-xs font-mono text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? 'Masquer la clé' : 'Afficher la clé'}
        title={visible ? 'Masquer' : 'Afficher'}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-100 transition-colors"
      >
        {visible ? (
          <EyeOff className="w-3.5 h-3.5" />
        ) : (
          <Eye className="w-3.5 h-3.5" />
        )}
      </button>
    </div>
  );
}

export function AiIconModal({
  isOpen,
  onClose,
  skillId,
  skillName,
  skillDescription,
  sheetTheme,
  localCapabilities,
  onApplyIcon,
}: AiIconModalProps) {
  const isDevRelayActive = Boolean(
    import.meta.env.DEV && localCapabilities.available
  );
  const defaultStyle: AiStylePreset =
    sheetTheme === 'scroll' ? 'shinobi-ink' : 'dark-fantasy';

  const [activeTab, setActiveTab] = useState<ModalTab>('generate');
  const [capabilities, setCapabilities] =
    useState<DevLocalCapabilities>(localCapabilities);
  const [usage, setUsage] = useState<AiUsageSummary | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<AiProviderId>(
    localCapabilities.aiProvider ?? 'gemini'
  );
  const [cloudflareModel, setCloudflareModel] = useState<string>(
    DEFAULT_AI_CLIENT_CONFIG.cloudflareImageModel
  );

  // Configuration BYOK / .env.local côté client
  const [clientConfig, setClientConfig] = useState<AiClientConfig>(() => {
    return loadStoredAiConfig().config;
  });
  const [storageMode, setStorageMode] = useState<ConfigStorageMode>(() => {
    return loadStoredAiConfig().mode;
  });
  const [envRawSource, setEnvRawSource] = useState<string>('');
  const [envFilename, setEnvFilename] = useState<string | null>(null);
  const [envFileHandle, setEnvFileHandle] = useState<EnvFileHandleLike | null>(
    null
  );
  const [isEnvDragging, setIsEnvDragging] = useState(false);
  const [isSavingEnv, setIsSavingEnv] = useState(false);
  const [isTestingConn, setIsTestingConn] = useState(false);
  const [connTestResult, setConnTestResult] =
    useState<ConnectionTestResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showWorkerSnippet, setShowWorkerSnippet] = useState(false);

  // Calibration manuelle du quota Cloudflare
  const [isCalibratingCf, setIsCalibratingCf] = useState(false);
  const [cfUsedInput, setCfUsedInput] = useState('0');
  const [isResettingUsage, setIsResettingUsage] = useState(false);

  // Onglet Générer
  const [rawText, setRawText] = useState('');
  const [stylePreset, setStylePreset] = useState<AiStylePreset>(defaultStyle);
  const [instructions, setInstructions] = useState('');
  const [references, setReferences] = useState<ReferenceThumb[]>([]);
  const [refError, setRefError] = useState<string | null>(null);
  const [isRefDragging, setIsRefDragging] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isCheckingCaps, setIsCheckingCaps] = useState(false);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(
    null
  );
  const [generatedMeta, setGeneratedMeta] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Mode Gemini Web (Sans clé API)
  const [manualPromptOverride, setManualPromptOverride] = useState<string | null>(
    null
  );
  const [isPromptPreviewOpen, setIsPromptPreviewOpen] = useState(true);
  const [isGeminiDropDragging, setIsGeminiDropDragging] = useState(false);
  const [isArchivingManual, setIsArchivingManual] = useState(false);

  // Onglet Historique
  const [historyItems, setHistoryItems] = useState<AiIconHistoryItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyScope, setHistoryScope] = useState<HistoryScope>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [busyHistoryId, setBusyHistoryId] = useState<string | null>(null);

  const refDropZoneRef = useRef<HTMLDivElement | null>(null);
  const refInputRef = useRef<HTMLInputElement | null>(null);
  const geminiFileInputRef = useRef<HTMLInputElement | null>(null);
  const envFileInputRef = useRef<HTMLInputElement | null>(null);
  const ingestGeminiWebLatestRef = useRef<(file: File) => Promise<void>>(
    async () => {}
  );

  const refreshBrowserState = async (
    cfg: AiClientConfig,
    pingLocal: boolean
  ) => {
    const providers = await probeBrowserCapabilities(cfg, { pingLocal });
    const webUsage = getWebAiUsageSummary(cfg.cloudflareAccountId);
    setCapabilities({
      available: false,
      aiAvailable: providers.some((p) => p.ready),
      aiProvider: cfg.aiProvider,
      providers,
      aiUsage: webUsage,
    });
    setUsage(webUsage);
    setCfUsedInput(String(webUsage.cloudflare.neuronsUsed));
  };

  useEffect(() => {
    if (!isOpen) return;

    const initialText = [skillName.trim(), skillDescription.trim()]
      .filter(Boolean)
      .join('\n');
    setActiveTab('generate');
    setRawText(initialText);
    setStylePreset(sheetTheme === 'scroll' ? 'shinobi-ink' : 'dark-fantasy');
    setErrorMessage(null);
    setStatusNote(null);
    setRefError(null);
    setConnTestResult(null);
    setGeneratedImageUrl(null);
    setGeneratedMeta(null);
    setManualPromptOverride(null);
    setIsPromptPreviewOpen(true);
    setIsGeminiDropDragging(false);
    setIsArchivingManual(false);
    setIsCalibratingCf(false);
    setHistoryScope('all');
    setHistorySearch('');

    let cancelled = false;
    setIsCheckingCaps(true);
    setIsLoadingHistory(true);

    if (isDevRelayActive) {
      void Promise.all([
        fetchDevLocalCapabilities(),
        fetchAiIconsHistory(),
        fetchDevLocalEnv(),
      ])
        .then(([caps, items, localEnv]) => {
          if (cancelled) return;
          if (caps.available) {
            setCapabilities(caps);
            setSelectedProvider(caps.aiProvider);
            const cfProvider = caps.providers?.find(
              (p) => p.id === 'cloudflare'
            );
            if (cfProvider?.model) {
              setCloudflareModel(cfProvider.model);
            }
            if (caps.aiUsage) {
              setUsage(caps.aiUsage);
              setCfUsedInput(String(caps.aiUsage.cloudflare.neuronsUsed));
            }
          }
          if (localEnv?.ok) {
            setEnvRawSource(localEnv.rawText);
            if (localEnv.exists) {
              const parsed = parseEnvFile(localEnv.rawText);
              const merged = mergeWithDefaultAiConfig(parsed.config);
              setClientConfig(merged);
              setCloudflareModel(merged.cloudflareImageModel);
              setEnvFilename('.env.local (racine projet)');
            }
          }
          setHistoryItems(items);
        })
        .finally(() => {
          if (!cancelled) {
            setIsCheckingCaps(false);
            setIsLoadingHistory(false);
          }
        });
    } else {
      const stored = loadStoredAiConfig();
      setClientConfig(stored.config);
      setStorageMode(stored.mode);
      setSelectedProvider(stored.config.aiProvider);
      setCloudflareModel(stored.config.cloudflareImageModel);

      void Promise.all([
        refreshBrowserState(stored.config, true),
        listWebAiIcons(),
      ])
        .then(([, items]) => {
          if (!cancelled) {
            setHistoryItems(items);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsCheckingCaps(false);
            setIsLoadingHistory(false);
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, skillName, skillDescription, sheetTheme, isDevRelayActive]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isGenerating && !isApplying) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, isGenerating, isApplying, onClose]);

  const providerStatusMap = useMemo(() => {
    const map = new Map<AiProviderId, ProviderCapabilityStatus>();
    for (const p of capabilities.providers ?? []) {
      map.set(p.id, p);
    }
    return map;
  }, [capabilities.providers]);

  const normalizedCurrentSkillName = skillName.trim().toLowerCase();

  const matchesCurrentSkill = (item: AiIconHistoryItem): boolean => {
    if (skillId && item.skillId && item.skillId === skillId) return true;
    if (
      normalizedCurrentSkillName &&
      item.skillName.trim().toLowerCase() === normalizedCurrentSkillName
    ) {
      return true;
    }
    return false;
  };

  const currentSkillHistoryCount = useMemo(
    () => historyItems.filter(matchesCurrentSkill).length,
    [historyItems, skillId, normalizedCurrentSkillName]
  );

  const filteredHistoryItems = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return historyItems.filter((item) => {
      if (historyScope === 'current-skill' && !matchesCurrentSkill(item)) {
        return false;
      }
      if (!q) return true;
      return (
        item.skillName.toLowerCase().includes(q) ||
        item.model.toLowerCase().includes(q) ||
        item.provider.toLowerCase().includes(q) ||
        item.prompt.toLowerCase().includes(q)
      );
    });
  }, [
    historyItems,
    historyScope,
    historySearch,
    skillId,
    normalizedCurrentSkillName,
  ]);

  const autoManualPrompt = useMemo(
    () =>
      buildManualRpgIconPrompt({
        skillName,
        rawText,
        instructions,
        stylePreset,
        hasReferenceImages: references.length > 0,
      }),
    [skillName, rawText, instructions, stylePreset, references.length]
  );
  const effectiveManualPrompt = manualPromptOverride ?? autoManualPrompt;

  useEffect(() => {
    if (
      !isOpen ||
      activeTab !== 'generate' ||
      selectedProvider !== 'gemini-web'
    ) {
      return;
    }

    const handleGlobalPaste = (event: globalThis.ClipboardEvent) => {
      if (
        refDropZoneRef.current &&
        event.target instanceof Node &&
        refDropZoneRef.current.contains(event.target)
      ) {
        return;
      }

      const imageFile = extractClipboardImageOnly(event.clipboardData);
      if (!imageFile) {
        return;
      }

      event.preventDefault();
      void ingestGeminiWebLatestRef.current(imageFile);
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [isOpen, activeTab, selectedProvider]);

  if (!isOpen) {
    return null;
  }

  const activeProviderStatus = providerStatusMap.get(selectedProvider);
  const activeProviderMeta = PROVIDER_DISPLAY_META[selectedProvider];
  const activeBadge =
    selectedProvider === 'gemini-web'
      ? {
          label: 'Zéro clé API • 100 % Web',
          dotClass: 'bg-emerald-400',
          textClass: 'text-emerald-300',
        }
      : getProviderBadgeText(activeProviderStatus);
  const isSelectedProviderReady =
    selectedProvider === 'gemini-web' || Boolean(activeProviderStatus?.ready);

  const effectiveSupportsReferences: 'native' | 'img2img' | 'none' =
    selectedProvider === 'cloudflare'
      ? cloudflareModel.toLowerCase().includes('flux-2')
        ? 'native'
        : 'none'
      : activeProviderMeta.supportsReferences;

  const updateConfigField = <K extends keyof AiClientConfig>(
    key: K,
    value: AiClientConfig[K]
  ) => {
    setClientConfig((prev) => {
      const next = { ...prev, [key]: value };
      if (!isDevRelayActive) {
        saveStoredAiConfig(next, storageMode);
        void refreshBrowserState(next, false);
      }
      return next;
    });
    if (key === 'cloudflareImageModel' && typeof value === 'string') {
      setCloudflareModel(value);
    }
    if (key === 'aiProvider' && typeof value === 'string') {
      setSelectedProvider(value as AiProviderId);
    }
    setConnTestResult(null);
  };

  const handleStorageModeChange = (nextMode: ConfigStorageMode) => {
    setStorageMode(nextMode);
    saveStoredAiConfig(clientConfig, nextMode);
    setStatusNote(
      nextMode === 'local'
        ? 'Clés mémorisées localement dans ce navigateur (localStorage).'
        : 'Mode session activé : vos clés seront effacées à la fermeture de l’onglet.'
    );
  };

  const applyImportedEnvContent = (
    content: string,
    filename: string,
    handle: EnvFileHandleLike | null
  ) => {
    const parsed = parseEnvFile(content);
    const merged = mergeWithDefaultAiConfig(parsed.config);
    setClientConfig(merged);
    setEnvRawSource(content);
    setEnvFilename(filename);
    setEnvFileHandle(handle);
    setSelectedProvider(merged.aiProvider);
    setCloudflareModel(merged.cloudflareImageModel);
    setConnTestResult(null);
    setErrorMessage(null);

    if (!isDevRelayActive) {
      saveStoredAiConfig(merged, storageMode);
      void refreshBrowserState(merged, true);
    }

    setStatusNote(
      `Fichier « ${filename} » chargé localement (${parsed.recognizedCount} variable${parsed.recognizedCount > 1 ? 's' : ''} reconnue${parsed.recognizedCount > 1 ? 's' : ''}).`
    );
  };

  const handlePickEnvFile = async () => {
    setErrorMessage(null);
    if (supportsFileSystemAccess()) {
      try {
        const picked = await pickEnvFileWithFsApi();
        if (picked) {
          applyImportedEnvContent(
            picked.content,
            picked.filename,
            picked.handle
          );
        }
        return;
      } catch {
        // Fallback vers input file classique si le navigateur refuse le picker
      }
    }
    envFileInputRef.current?.click();
  };

  const handleEnvFileInputChange = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      applyImportedEnvContent(content, file.name, null);
    } catch {
      setErrorMessage('Impossible de lire le fichier .env sélectionné.');
    }
  };

  const handleEnvDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsEnvDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      applyImportedEnvContent(content, file.name, null);
    } catch {
      setErrorMessage('Impossible de lire le fichier déposé.');
    }
  };

  const handleSaveEnvFile = async (forceDownload = false) => {
    if (isSavingEnv) return;
    setIsSavingEnv(true);
    setErrorMessage(null);
    setStatusNote(null);

    try {
      const content = serializeEnvFile(clientConfig, envRawSource || undefined);
      setEnvRawSource(content);

      if (!forceDownload && isDevRelayActive) {
        const res = await saveDevLocalEnv(content);
        if (!res.ok) {
          setErrorMessage(res.error);
          return;
        }
        setEnvFilename('.env.local (racine projet)');
        const caps = await fetchDevLocalCapabilities();
        if (caps.available) {
          setCapabilities(caps);
          if (caps.aiUsage) {
            setUsage(caps.aiUsage);
            setCfUsedInput(String(caps.aiUsage.cloudflare.neuronsUsed));
          }
        }
        setStatusNote(
          'Enregistré directement dans .env.local et rechargé à chaud (aucun redémarrage requis).'
        );
        return;
      }

      if (!forceDownload && envFileHandle) {
        try {
          await writeEnvFileToHandle(envFileHandle, content);
          setStatusNote(
            `Modifications écrites directement dans « ${envFileHandle.name} » sur votre disque.`
          );
          return;
        } catch {
          // Si permission refusée, bascule proprement vers téléchargement
        }
      }

      downloadEnvFile(content, '.env.local');
      setStatusNote('Fichier .env.local téléchargé sur votre machine.');
    } finally {
      setIsSavingEnv(false);
    }
  };

  const handleClearAllKeys = () => {
    clearAllStoredAiKeys();
    const fresh = { ...DEFAULT_AI_CLIENT_CONFIG };
    setClientConfig(fresh);
    setStorageMode('session');
    setEnvRawSource('');
    setEnvFilename(null);
    setEnvFileHandle(null);
    setConnTestResult(null);
    setErrorMessage(null);
    if (!isDevRelayActive) {
      void refreshBrowserState(fresh, false);
    }
    setStatusNote('Toutes les clés ont été effacées de ce navigateur.');
  };

  const handleTestConnection = async (provider: AiProviderId) => {
    if (isTestingConn) return;
    setIsTestingConn(true);
    setConnTestResult(null);
    try {
      const res = await testProviderConnection(
        provider,
        clientConfig,
        isDevRelayActive
      );
      setConnTestResult(res);
    } finally {
      setIsTestingConn(false);
    }
  };

  const copySnippet = async (key: string, text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const helper = document.createElement('textarea');
        helper.value = text;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
      }
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2200);
      return true;
    } catch {
      setErrorMessage('Impossible de copier dans le presse-papiers.');
      return false;
    }
  };

  const handleCopyGeminiPrompt = async (openGeminiTab: boolean) => {
    setErrorMessage(null);
    const copied = await copySnippet('gemini-web-prompt', effectiveManualPrompt);
    if (copied) {
      setStatusNote(
        openGeminiTab
          ? 'Prompt copié ! Collez-le dans Gemini puis copiez l’image générée (Ctrl+V ici au retour).'
          : 'Prompt copié dans le presse-papiers !'
      );
    }
    if (openGeminiTab) {
      window.open(GEMINI_WEB_URL, '_blank', 'noopener,noreferrer');
    }
  };

  const ingestGeminiWebImageFile = async (file: File) => {
    if (!file || !file.type.startsWith('image/')) {
      setErrorMessage(
        'Le fichier collé ou déposé n’est pas une image valide (PNG, JPG, WebP…).'
      );
      return;
    }

    setErrorMessage(null);
    setStatusNote(null);
    setIsArchivingManual(true);

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setGeneratedImageUrl(dataUrl);
      setGeneratedMeta(GEMINI_WEB_MODEL_LABEL);

      const resolvedSkillName =
        skillName.trim() ||
        rawText.split('\n')[0]?.trim() ||
        'Icône Gemini Web';

      const archiveInput = {
        imageDataUrl: dataUrl,
        skillId,
        skillName: resolvedSkillName,
        prompt: effectiveManualPrompt,
        provider: 'gemini-web' as const,
        model: GEMINI_WEB_MODEL_LABEL,
      };

      const savedItem = isDevRelayActive
        ? await saveDevAiIconToHistory(archiveInput)
        : await saveWebAiIcon(archiveInput);

      if (savedItem) {
        setHistoryItems((prev) => [
          savedItem,
          ...prev.filter((item) => item.id !== savedItem.id),
        ]);
      }

      setStatusNote(
        'Image collée depuis Gemini Web et ajoutée à l’historique !'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Impossible de charger l'image depuis Gemini Web."
      );
    } finally {
      setIsArchivingManual(false);
    }
  };

  ingestGeminiWebLatestRef.current = ingestGeminiWebImageFile;

  const addReferenceFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setRefError(null);

    const remainingSlots = MAX_REFERENCE_IMAGES - references.length;
    if (remainingSlots <= 0) {
      setRefError(`Maximum ${MAX_REFERENCE_IMAGES} images de référence atteint.`);
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    const added: ReferenceThumb[] = [];

    for (const file of toProcess) {
      try {
        const processed = await processReferenceImage(file, 768);
        added.push({
          id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          dataUrl: processed.dataUrl,
          width: processed.width,
          height: processed.height,
        });
      } catch (err) {
        setRefError(
          err instanceof ImageProcessingError
            ? err.message
            : "Impossible de charger l'image de référence."
        );
      }
    }

    if (added.length > 0) {
      setReferences((prev) =>
        [...prev, ...added].slice(0, MAX_REFERENCE_IMAGES)
      );
    }
  };

  const handleRefInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const list = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    void addReferenceFiles(list);
  };

  const handleRefDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsRefDragging(false);

    const files = event.dataTransfer.files
      ? Array.from(event.dataTransfer.files)
      : [];
    if (files.length > 0) {
      void addReferenceFiles(files);
      return;
    }
    const fallback = extractFirstImageFile(event.dataTransfer);
    if (fallback) {
      void addReferenceFiles([fallback]);
    }
  };

  const handleRefPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const file = extractFirstImageFile(event.clipboardData);
    if (!file) {
      setRefError('Aucune image trouvée dans le presse-papiers.');
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    void addReferenceFiles([file]);
  };

  const handleRefreshCapabilities = async () => {
    setIsCheckingCaps(true);
    try {
      if (isDevRelayActive) {
        const caps = await fetchDevLocalCapabilities();
        if (caps.available) {
          setCapabilities(caps);
          if (caps.aiUsage) {
            setUsage(caps.aiUsage);
            setCfUsedInput(String(caps.aiUsage.cloudflare.neuronsUsed));
          }
          const refreshedActive = caps.providers?.find(
            (p) => p.id === selectedProvider
          );
          if (refreshedActive?.ready) setErrorMessage(null);
        }
      } else {
        await refreshBrowserState(clientConfig, true);
      }
    } finally {
      setIsCheckingCaps(false);
    }
  };

  const handleRefreshHistory = async () => {
    setIsLoadingHistory(true);
    try {
      const items = isDevRelayActive
        ? await fetchAiIconsHistory()
        : await listWebAiIcons();
      setHistoryItems(items);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const handleGenerate = async () => {
    if (isGenerating) return;
    setErrorMessage(null);
    setStatusNote(null);
    setIsGenerating(true);

    try {
      const response = await generateSkillIconHybrid({
        useDevRelay: isDevRelayActive,
        config: clientConfig,
        provider: selectedProvider,
        model: selectedProvider === 'cloudflare' ? cloudflareModel : undefined,
        skillId,
        skillName,
        rawText,
        instructions,
        stylePreset,
        referenceImages: references.map((ref) => ref.dataUrl),
      });

      if (!response.ok) {
        setErrorMessage(response.error);
        return;
      }

      setGeneratedImageUrl(response.imageDataUrl);
      const label =
        PROVIDER_DISPLAY_META[response.provider]?.label ?? response.provider;
      setGeneratedMeta(
        `${label}${response.model ? ` · ${getShortModelLabel(response.model)}` : ''}`
      );
      if (response.historyItem) {
        setHistoryItems((prev) => [
          response.historyItem!,
          ...prev.filter((item) => item.id !== response.historyItem!.id),
        ]);
      }
      if (response.usage) {
        setUsage(response.usage);
        setCfUsedInput(String(response.usage.cloudflare.neuronsUsed));
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApplyImageSource = async (
    sourceUrl: string,
    historyId?: string
  ) => {
    if (isApplying || busyHistoryId) return;
    setIsApplying(true);
    if (historyId) setBusyHistoryId(historyId);
    setErrorMessage(null);

    try {
      const blob = await (await fetch(sourceUrl, { cache: 'no-store' })).blob();
      const processed = await processSkillIcon(blob, {
        size: 160,
        quality: 0.88,
      });
      onApplyIcon(processed.dataUrl);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof ImageProcessingError
          ? err.message
          : "Impossible de finaliser l'icône en 160×160."
      );
    } finally {
      setIsApplying(false);
      setBusyHistoryId(null);
    }
  };

  const handleDownloadHd = async (
    sourceUrl: string,
    name: string,
    historyId?: string
  ) => {
    if (isDownloading || busyHistoryId) return;
    setIsDownloading(true);
    if (historyId) setBusyHistoryId(historyId);
    setErrorMessage(null);
    setStatusNote(null);

    try {
      const filename = await downloadImageSourceAsPng(sourceUrl, name);
      setStatusNote(`Image HD enregistrée (${filename}).`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Impossible d'enregistrer l'image PNG."
      );
    } finally {
      setIsDownloading(false);
      setBusyHistoryId(null);
    }
  };

  const handleDeleteHistoryItem = async (id: string) => {
    if (busyHistoryId) return;
    setBusyHistoryId(id);
    setErrorMessage(null);
    try {
      const ok = isDevRelayActive
        ? await deleteAiIconHistory(id)
        : await deleteWebAiIcon(id);
      if (ok) {
        setHistoryItems((prev) => prev.filter((item) => item.id !== id));
      } else {
        setErrorMessage("Impossible de supprimer cette image de l'historique.");
      }
    } finally {
      setBusyHistoryId(null);
    }
  };

  const handleResetUsage = async (
    provider: 'cloudflare' | 'gemini' | 'openai',
    neuronsUsed?: number
  ) => {
    if (isResettingUsage) return;
    setIsResettingUsage(true);
    try {
      const updated = isDevRelayActive
        ? await resetAiUsageCounter(provider, neuronsUsed)
        : resetWebAiUsage(
          provider,
          neuronsUsed,
          clientConfig.cloudflareAccountId
        );
      if (updated) {
        setUsage(updated);
        setCfUsedInput(String(updated.cloudflare.neuronsUsed));
        setIsCalibratingCf(false);
      }
    } finally {
      setIsResettingUsage(false);
    }
  };

  const previewVariant =
    sheetTheme === 'scroll'
      ? 'scroll'
      : sheetTheme === 'system'
        ? 'system'
        : sheetTheme === 'comic'
          ? 'comic'
          : 'grimoire';

  const renderProviderButton = (providerId: AiProviderId) => {
    const meta = PROVIDER_DISPLAY_META[providerId];
    const status = providerStatusMap.get(providerId);
    const badge = getProviderBadgeText(status);
    const isSelected = selectedProvider === providerId;

    return (
      <button
        key={providerId}
        type="button"
        onClick={() => {
          setSelectedProvider(providerId);
          setErrorMessage(null);
          setIsCalibratingCf(false);
        }}
        title={status?.detail ?? meta.label}
        className={[
          'text-left rounded-md border px-2 py-1.5 transition-colors',
          isSelected
            ? 'border-amber-500/75 bg-amber-500/15 text-amber-100'
            : 'border-slate-800 bg-slate-950/75 text-slate-300 hover:border-slate-700 hover:bg-slate-900',
        ].join(' ')}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[11px] font-semibold truncate">
            {meta.shortLabel}
          </span>
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${badge.dotClass}`}
            aria-hidden="true"
          />
        </div>
        <div className={`mt-0.5 text-[10px] truncate ${badge.textClass}`}>
          {badge.label}
        </div>
      </button>
    );
  };

  const renderUsageBanner = () => {
    if (selectedProvider === 'gemini-web') {
      return (
        <div
          data-usage-banner="gemini-web"
          className="rounded-lg border border-emerald-500/35 bg-emerald-950/25 px-3 py-2 flex items-center justify-between gap-2 flex-wrap"
        >
          <div className="flex items-center gap-2 text-xs text-emerald-100 flex-wrap">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Zéro clé API • 100 % Web
            </span>
            <span className="text-[11px] text-emerald-200/90">
              Abonnement Gemini (Gratuit / AI Plus · Nano Banana 2 / Pro) — aucun appel API
            </span>
          </div>
          <a
            href={GEMINI_WEB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[10.5px] text-emerald-300 hover:text-emerald-200 underline-offset-2 hover:underline shrink-0"
          >
            <span>gemini.google.com</span>
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
        </div>
      );
    }

    if (activeProviderMeta.kind === 'local') {
      return (
        <div
          data-usage-banner="local"
          className="rounded-lg border border-emerald-500/35 bg-emerald-950/25 px-3 py-2 flex items-center justify-between gap-2 flex-wrap"
        >
          <div className="flex items-center gap-2 text-xs text-emerald-200">
            <Gauge className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="font-semibold">Crédits : Illimité (Local)</span>
          </div>
          <span className="text-[10.5px] font-mono text-emerald-300/80">
            {usage
              ? `${usage.local.totalGenerations} génération${usage.local.totalGenerations > 1 ? 's' : ''} locale${usage.local.totalGenerations > 1 ? 's' : ''}`
              : '100 % sur votre machine'}
          </span>
        </div>
      );
    }

    if (selectedProvider === 'cloudflare') {
      const cf = usage?.cloudflare ?? {
        limit: 10_000,
        neuronsUsed: 0,
        neuronsRemaining: 10_000,
        generationsToday: 0,
        totalGenerations: 0,
        source: 'estimated' as const,
        dashboardUrl: 'https://dash.cloudflare.com/?to=/:account/ai/workers-ai',
      };
      const remainingRatio = Math.max(
        0,
        Math.min(1, cf.neuronsRemaining / cf.limit)
      );
      const remainingPct = Math.round(remainingRatio * 100);
      const barColorClass =
        remainingPct > 35
          ? 'bg-emerald-400'
          : remainingPct > 15
            ? 'bg-amber-400'
            : 'bg-rose-400';

      return (
        <div
          data-usage-banner="cloudflare"
          className="rounded-lg border border-sky-500/30 bg-sky-950/20 px-3 py-2.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <Gauge className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="text-xs font-semibold text-sky-100 tabular-nums">
                {cf.source === 'estimated' ? '~' : ''}
                {formatNumberFr(cf.neuronsRemaining)} /{' '}
                {formatNumberFr(cf.limit)} Neurons restants
              </span>
              <span
                className={[
                  'rounded-full border px-1.5 py-0.5 text-[9.5px] font-medium',
                  cf.source === 'cloudflare-api'
                    ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                    : 'border-sky-500/35 bg-sky-950/60 text-sky-300',
                ].join(' ')}
              >
                {cf.source === 'cloudflare-api'
                  ? 'API Cloudflare'
                  : 'Estimé • reset 00h UTC'}
              </span>
            </div>

            <div className="flex items-center gap-2 text-[10.5px]">
              <a
                href={cf.dashboardUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 underline-offset-2 hover:underline"
              >
                <span>Dashboard</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
              <button
                type="button"
                onClick={() => setIsCalibratingCf((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900/90 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-sky-400/50 hover:text-sky-200 transition-colors"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Calibrer / Reset</span>
              </button>
            </div>
          </div>

          <div
            role="progressbar"
            aria-label="Neurons Cloudflare restants aujourd'hui"
            aria-valuemin={0}
            aria-valuemax={cf.limit}
            aria-valuenow={cf.neuronsRemaining}
            className="w-full h-1.5 rounded-full bg-slate-900/90 overflow-hidden border border-slate-800/80"
          >
            <div
              className={`h-full transition-all duration-300 ${barColorClass}`}
              style={{ width: `${remainingPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>
              {cf.generationsToday} icône{cf.generationsToday > 1 ? 's' : ''}{' '}
              générée{cf.generationsToday > 1 ? 's' : ''} aujourd&apos;hui
              {cf.totalGenerations > cf.generationsToday
                ? ` · ${cf.totalGenerations} au total`
                : ''}
            </span>
            {cf.rateLimitRemaining && (
              <span className="font-mono text-slate-500">
                Rate-limit : {cf.rateLimitRemaining}
              </span>
            )}
          </div>

          {isCalibratingCf && (
            <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
              <label className="flex items-center gap-1.5 text-[10.5px] text-slate-300">
                <span>Neurons utilisés aujourd&apos;hui :</span>
                <input
                  type="number"
                  min={0}
                  max={cf.limit}
                  step={1}
                  value={cfUsedInput}
                  onChange={(e) => setCfUsedInput(e.target.value)}
                  className="w-20 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[11px] font-mono text-slate-100 focus:border-sky-400 focus:outline-none"
                />
              </label>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isResettingUsage}
                  onClick={() => {
                    const parsed = Number.parseInt(cfUsedInput, 10);
                    void handleResetUsage(
                      'cloudflare',
                      Number.isFinite(parsed) ? parsed : 0
                    );
                  }}
                  className="rounded border border-sky-500/50 bg-sky-500/20 px-2 py-0.5 text-[10.5px] font-medium text-sky-100 hover:bg-sky-500/30 disabled:opacity-50"
                >
                  Appliquer
                </button>
                <button
                  type="button"
                  disabled={isResettingUsage}
                  onClick={() => void handleResetUsage('cloudflare', 0)}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10.5px] text-slate-300 hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-50"
                >
                  Reset à 0
                </button>
              </div>
            </div>
          )}
        </div>
      );
    }

    const isOpenAi = selectedProvider === 'openai';
    const providerUsage = isOpenAi ? usage?.openai : usage?.gemini;
    const dashboardUrl =
      providerUsage?.dashboardUrl ??
      (isOpenAi
        ? 'https://platform.openai.com/usage'
        : 'https://aistudio.google.com/rate-limit');
    const todayCount = providerUsage?.generationsToday ?? 0;
    const totalCount = providerUsage?.totalGenerations ?? 0;

    return (
      <div
        data-usage-banner={selectedProvider}
        className="rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2 flex items-center justify-between gap-2 flex-wrap"
      >
        <div className="flex items-center gap-2 text-xs text-slate-200">
          <Gauge className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>
            <strong>{todayCount}</strong> génération
            {todayCount > 1 ? 's' : ''} aujourd&apos;hui
            {totalCount > 0 ? (
              <span className="text-slate-400"> · {totalCount} au total</span>
            ) : null}
          </span>
          {providerUsage?.rateLimitRemaining && (
            <span className="rounded bg-slate-900 border border-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-400">
              Reste : {providerUsage.rateLimitRemaining}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-[10.5px]">
          <a
            href={dashboardUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 underline-offset-2 hover:underline"
          >
            <span>{isOpenAi ? 'Crédits OpenAI' : 'Quotas AI Studio'}</span>
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
          {todayCount > 0 && (
            <button
              type="button"
              disabled={isResettingUsage}
              onClick={() =>
                void handleResetUsage(isOpenAi ? 'openai' : 'gemini')
              }
              title="Remettre le compteur du jour à 0"
              className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-400 hover:text-slate-200"
            >
              Reset
            </button>
          )}
        </div>
      </div>
    );
  };

  const saveEnvButtonLabel = isDevRelayActive
    ? 'Enregistrer dans .env.local'
    : envFileHandle
      ? `Réécrire ${envFileHandle.name}`
      : 'Télécharger .env.local';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Générer une icône de compétence par IA"
      onClick={() => {
        if (!isGenerating && !isApplying) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm p-4 flex items-center justify-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-xl border border-slate-700/90 bg-[#0d1017] text-slate-100 shadow-2xl overflow-hidden"
      >
        {/* En-tête */}
        <header className="shrink-0 border-b border-slate-800 bg-slate-950/90">
          <div className="flex items-center justify-between gap-2 px-4 py-3">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <h2 className="font-display text-sm font-semibold tracking-wider text-parchment-100 truncate">
                Générateur d&apos;icône IA
              </h2>
              <span
                className={[
                  'shrink-0 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-mono',
                  isSelectedProviderReady
                    ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                    : 'border-amber-500/40 bg-amber-950/40 text-amber-300',
                ].join(' ')}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${activeBadge.dotClass}`}
                  aria-hidden="true"
                />
                {activeProviderMeta.shortLabel} · {activeBadge.label}
              </span>
              <span className="hidden sm:inline-block rounded-full border border-slate-800 bg-slate-900 px-2 py-0.5 text-[9.5px] font-mono text-slate-400">
                {isDevRelayActive ? 'Relais dev local' : 'Mode Web BYOK'}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('config')}
                title="Configurer mes clés API et mon fichier .env.local"
                aria-label="Ouvrir la configuration .env et clés API"
                className={[
                  'p-1.5 rounded transition-colors',
                  activeTab === 'config'
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800',
                ].join(' ')}
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onClose}
                disabled={isGenerating || isApplying}
                aria-label="Fermer le générateur d'icône IA"
                className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 3 onglets : Générer / Historique / Config & .env */}
          <div role="tablist" className="grid grid-cols-3 px-4 gap-1.5">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'generate'}
              onClick={() => setActiveTab('generate')}
              className={[
                'inline-flex items-center justify-center gap-1.5 rounded-t-md border-b-2 px-2 py-1.5 text-xs font-medium transition-colors',
                activeTab === 'generate'
                  ? 'border-amber-400 bg-[#0d1017] text-amber-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/60',
              ].join(' ')}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Générer</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'history'}
              onClick={() => {
                setActiveTab('history');
                void handleRefreshHistory();
              }}
              className={[
                'inline-flex items-center justify-center gap-1.5 rounded-t-md border-b-2 px-2 py-1.5 text-xs font-medium transition-colors',
                activeTab === 'history'
                  ? 'border-amber-400 bg-[#0d1017] text-amber-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/60',
              ].join(' ')}
            >
              <History className="w-3.5 h-3.5" />
              <span>Historique ({historyItems.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'config'}
              onClick={() => setActiveTab('config')}
              className={[
                'inline-flex items-center justify-center gap-1.5 rounded-t-md border-b-2 px-2 py-1.5 text-xs font-medium transition-colors',
                activeTab === 'config'
                  ? 'border-amber-400 bg-[#0d1017] text-amber-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/60',
              ].join(' ')}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Config / .env</span>
            </button>
          </div>
        </header>

        {/* Corps scrollable */}
        <div className="flex-1 min-h-0 overflow-y-auto editor-scrollbar p-4 space-y-4">
          {activeTab === 'generate' && (
            <>
              {/* Bandeau suivi des crédits / quotas IA */}
              {renderUsageBanner()}

              {/* Sélecteur de fournisseur IA */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-300">
                    Moteur de génération (Cloud ou IA locale PC)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setActiveTab('config')}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:border-amber-500/60 transition-colors"
                    >
                      <KeyRound className="w-3 h-3" />
                      Clés / .env
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRefreshCapabilities()}
                      disabled={isCheckingCaps}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-50 transition-colors"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${isCheckingCaps ? 'animate-spin' : ''}`}
                      />
                      Revérifier
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {/* Option sans clé API : Gemini Web (AI Plus / Gratuit) */}
                  <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-emerald-950/15 p-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                        <ClipboardPaste className="w-3 h-3 text-emerald-400" />
                        Sans clé API (Abonnement Web personnel)
                      </span>
                      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-200">
                        Zéro clé API • 100 % Web
                      </span>
                    </div>
                    <button
                      type="button"
                      data-provider-id="gemini-web"
                      onClick={() => {
                        setSelectedProvider('gemini-web');
                        setErrorMessage(null);
                        setIsCalibratingCf(false);
                      }}
                      className={[
                        'w-full text-left rounded-md border px-2.5 py-2 transition-colors',
                        selectedProvider === 'gemini-web'
                          ? 'border-emerald-400/80 bg-emerald-500/15 text-emerald-50'
                          : 'border-slate-800 bg-slate-950/75 text-slate-300 hover:border-emerald-500/45 hover:bg-slate-900',
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold">
                            Gemini Web (AI Plus / Gratuit)
                          </span>
                          <span className="rounded border border-emerald-500/40 bg-emerald-950/60 px-1.5 py-0.5 text-[9.5px] font-medium text-emerald-300">
                            Nano Banana 2 / Pro
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                          <span className="w-2 h-2 rounded-full bg-emerald-400" />
                          Prêt sans configuration
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-slate-400">
                        Copier le prompt optimisé → Générer sur gemini.google.com → Coller l&apos;image directement (Ctrl+V)
                      </p>
                    </button>
                  </div>

                  {/* Groupe Cloud */}
                  <div className="space-y-1.5 rounded-lg border border-slate-800/80 bg-slate-950/50 p-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      <Cloud className="w-3 h-3 text-sky-400" />
                      Cloud (API)
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      {CLOUD_PROVIDER_IDS.map(renderProviderButton)}
                    </div>

                    {selectedProvider === 'cloudflare' && (
                      <div className="pt-1.5 border-t border-slate-800/70 space-y-1">
                        <span className="block text-[10px] font-medium text-slate-400">
                          Modèle Cloudflare Workers AI (10 000 Neurons/jour
                          gratuits)
                        </span>
                        <div
                          role="group"
                          aria-label="Modèle Cloudflare Workers AI"
                          className="grid grid-cols-3 gap-1.5"
                        >
                          {CLOUDFLARE_MODEL_OPTIONS.map((opt) => {
                            const isModelSelected = cloudflareModel === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  setCloudflareModel(opt.id);
                                  setErrorMessage(null);
                                }}
                                className={[
                                  'text-left rounded border px-2 py-1 transition-colors',
                                  isModelSelected
                                    ? 'border-sky-400/70 bg-sky-500/15 text-sky-100'
                                    : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700',
                                ].join(' ')}
                              >
                                <div className="text-[10.5px] font-semibold leading-tight">
                                  {opt.label}
                                </div>
                                <div className="text-[9.5px] text-slate-400 leading-tight mt-0.5">
                                  {opt.hint}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Groupe IA Locale / Universelle */}
                  <div className="space-y-1.5 rounded-lg border border-slate-800/80 bg-slate-950/50 p-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      <Cpu className="w-3 h-3 text-emerald-400" />
                      IA Locale (GPU PC) &amp; API Universelle
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      {LOCAL_PROVIDER_IDS.map(renderProviderButton)}
                    </div>
                  </div>
                </div>

                {/* Guide contextuel si le moteur sélectionné n'est pas prêt */}
                {!isSelectedProviderReady && (
                  <div className="rounded-lg border border-amber-500/35 bg-amber-950/20 p-3 space-y-2 text-[11px] text-amber-100/85">
                    {selectedProvider === 'cloudflare' && !isDevRelayActive ? (
                      <>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="flex items-center gap-1.5 font-semibold text-amber-200">
                            <KeyRound className="w-3.5 h-3.5 shrink-0" />
                            Cloudflare sur GitHub Pages : proxy CORS requis
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveTab('config')}
                            className="rounded border border-amber-500/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-100 hover:bg-amber-500/25"
                          >
                            Configurer dans Config / .env →
                          </button>
                        </div>
                        <p className="leading-relaxed">
                          <code>api.cloudflare.com</code> bloque les requêtes
                          directes depuis un navigateur (CORS). Lancez{' '}
                          <code>npm run dev</code> en local (sans proxy) ou
                          déployez votre mini Cloudflare Worker gratuit (snippet
                          de ~15 lignes prêt à copier dans l&apos;onglet{' '}
                          <strong>Config / .env</strong>).
                        </p>
                      </>
                    ) : selectedProvider === 'cloudflare' ||
                      selectedProvider === 'gemini' ||
                      selectedProvider === 'openai' ? (
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                            <KeyRound className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Clé API requise pour {activeProviderMeta.label}
                            </span>
                          </div>
                          <p className="leading-relaxed">
                            Importez votre fichier <code>.env.local</code> ou
                            collez votre clé directement dans l&apos;onglet{' '}
                            <strong>Config / .env</strong> (100 % local sur votre
                            machine).
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('config')}
                          className="shrink-0 rounded border border-amber-500/50 bg-amber-500/15 px-2.5 py-1 text-[10.5px] font-medium text-amber-100 hover:bg-amber-500/25"
                        >
                          Ouvrir Config / .env
                        </button>
                      </div>
                    ) : selectedProvider === 'sd-webui' ? (
                      <>
                        <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                          <Server className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Forge / Automatic1111 non détecté (
                            {clientConfig.sdWebuiUrl})
                          </span>
                        </div>
                        <p className="leading-relaxed">
                          {isDevRelayActive
                            ? 'Lancez Forge / Automatic1111 avec --api dans webui-user.bat / webui-user.sh.'
                            : 'Depuis le Web (GitHub Pages), lancez Forge / Automatic1111 avec :'}
                        </p>
                        {!isDevRelayActive && (
                          <div className="flex items-center justify-between gap-2 rounded bg-slate-950/90 border border-slate-800 px-2 py-1 font-mono text-[10.5px] text-amber-200">
                            <code className="truncate">
                              set COMMANDLINE_ARGS=--api --cors-allow-origins=*
                            </code>
                            <button
                              type="button"
                              onClick={() =>
                                void copySnippet(
                                  'forge-cors',
                                  'set COMMANDLINE_ARGS=--api --cors-allow-origins=*'
                                )
                              }
                              className="shrink-0 inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 hover:text-amber-200"
                            >
                              {copiedKey === 'forge-cors' ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              Copier
                            </button>
                          </div>
                        )}
                      </>
                    ) : selectedProvider === 'comfyui' ? (
                      <>
                        <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                          <Server className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            ComfyUI non détecté ({clientConfig.comfyuiUrl})
                          </span>
                        </div>
                        <p className="leading-relaxed">
                          {isDevRelayActive
                            ? 'Démarrez ComfyUI sur votre PC (port 8188 par défaut), puis cliquez sur Revérifier.'
                            : 'Depuis le Web (GitHub Pages), démarrez ComfyUI avec le flag CORS :'}
                        </p>
                        {!isDevRelayActive && (
                          <div className="flex items-center justify-between gap-2 rounded bg-slate-950/90 border border-slate-800 px-2 py-1 font-mono text-[10.5px] text-amber-200">
                            <code className="truncate">
                              python main.py --enable-cors-header
                            </code>
                            <button
                              type="button"
                              onClick={() =>
                                void copySnippet(
                                  'comfy-cors',
                                  'python main.py --enable-cors-header'
                                )
                              }
                              className="shrink-0 inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 hover:text-amber-200"
                            >
                              {copiedKey === 'comfy-cors' ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              Copier
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="leading-relaxed">
                          Configurez l&apos;URL, la clé optionnelle, le modèle
                          et les en-têtes JSON de votre API compatible OpenAI
                          dans <strong>Config / .env</strong>.
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('config')}
                          className="shrink-0 rounded border border-amber-500/50 bg-amber-500/15 px-2.5 py-1 text-[10.5px] font-medium text-amber-100 hover:bg-amber-500/25"
                        >
                          Configurer
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Texte de la compétence */}
              <div className="space-y-1">
                <label
                  htmlFor="ai-icon-raw-text"
                  className="block text-[11px] font-medium text-slate-300"
                >
                  Texte de la compétence (nom + description ou extrait brut)
                </label>
                <textarea
                  id="ai-icon-raw-text"
                  rows={3}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Collez le nom et la description de la compétence…"
                  className="w-full rounded-md border border-slate-800 bg-slate-950/90 px-2.5 py-2 text-xs leading-relaxed text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none resize-y"
                />
              </div>

              {/* Sélecteur de style */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-medium text-slate-300">
                  Style visuel
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {STYLE_PRESET_OPTIONS.map((option) => {
                    const isSelected = stylePreset === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setStylePreset(option.value)}
                        className={[
                          'text-left rounded-md border p-2 transition-colors',
                          isSelected
                            ? 'border-amber-500/70 bg-amber-500/15 text-amber-100'
                            : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700',
                        ].join(' ')}
                      >
                        <div className="text-[11px] font-semibold leading-tight">
                          {option.label}
                        </div>
                        <p className="mt-1 text-[10px] leading-snug text-slate-400">
                          {option.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Instructions complémentaires */}
              <div className="space-y-1">
                <label
                  htmlFor="ai-icon-instructions"
                  className="block text-[11px] font-medium text-slate-300"
                >
                  Instructions complémentaires (optionnel)
                </label>
                <input
                  id="ai-icon-instructions"
                  type="text"
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Ex : palette violet/noir, symbole d'œil cosmique, fond sombre"
                  className="w-full rounded-md border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
                />
              </div>

              {/* Zone images de référence */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-medium text-slate-300">
                    Images de référence (optionnel, max {MAX_REFERENCE_IMAGES})
                  </span>
                  <span
                    className={[
                      'rounded-full border px-2 py-0.5 text-[10px] font-medium',
                      selectedProvider === 'gemini-web'
                        ? 'border-emerald-500/35 bg-emerald-950/40 text-emerald-200'
                        : effectiveSupportsReferences === 'native'
                          ? 'border-sky-500/35 bg-sky-950/40 text-sky-200'
                          : effectiveSupportsReferences === 'img2img'
                            ? 'border-purple-500/40 bg-purple-950/40 text-purple-200'
                            : 'border-slate-700 bg-slate-900 text-slate-400',
                    ].join(' ')}
                  >
                    {selectedProvider === 'gemini-web'
                      ? `À joindre manuellement dans Gemini (${references.length}/${MAX_REFERENCE_IMAGES})`
                      : effectiveSupportsReferences === 'native'
                        ? `Multimodal natif jusqu'à ${MAX_REFERENCE_IMAGES} réf. (${references.length}/${MAX_REFERENCE_IMAGES} · ≤768px)`
                        : effectiveSupportsReferences === 'img2img'
                          ? 'Mode img2img Forge/A1111 (1ʳᵉ ref · denoising 0.65)'
                          : selectedProvider === 'cloudflare'
                            ? 'Texte seul (références ignorées pour FLUX.1 Schnell)'
                            : 'Texte seul (références ignorées sur ce moteur)'}
                  </span>
                </div>

                <div
                  ref={refDropZoneRef}
                  role="button"
                  tabIndex={0}
                  aria-label="Zone d'images de référence IA — cliquer, glisser-déposer ou coller Ctrl+V"
                  onClick={() => {
                    if (references.length < MAX_REFERENCE_IMAGES) {
                      refInputRef.current?.click();
                    }
                  }}
                  onKeyDown={(e) => {
                    if (
                      (e.key === 'Enter' || e.key === ' ') &&
                      references.length < MAX_REFERENCE_IMAGES
                    ) {
                      e.preventDefault();
                      refInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsRefDragging(true);
                  }}
                  onDragLeave={() => setIsRefDragging(false)}
                  onDrop={handleRefDrop}
                  onPaste={handleRefPaste}
                  className={[
                    'rounded-md border border-dashed p-3 transition-colors outline-none',
                    'focus:border-amber-400 focus:ring-1 focus:ring-amber-400/50',
                    effectiveSupportsReferences === 'none' ? 'opacity-65' : '',
                    isRefDragging
                      ? 'border-amber-400 bg-amber-500/15'
                      : 'border-slate-700 bg-slate-950/70 hover:border-slate-500',
                  ].join(' ')}
                >
                  {references.length === 0 ? (
                    <div className="flex items-center justify-center gap-2 py-2 text-xs text-slate-400">
                      <ImagePlus className="w-4 h-4 text-slate-500" />
                      <span>
                        Cliquer, glisser-déposer ou coller (
                        <kbd className="rounded bg-slate-800 px-1 py-0.5 text-[10px] text-slate-200">
                          Ctrl+V
                        </kbd>
                        ) une image de référence
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {references.map((ref, idx) => (
                        <div
                          key={ref.id}
                          onClick={(e) => e.stopPropagation()}
                          className="relative group w-16 h-16 rounded border border-slate-700 bg-slate-900 overflow-hidden shrink-0"
                        >
                          <img
                            src={ref.dataUrl}
                            alt={`Référence ${idx + 1}`}
                            className="w-full h-full object-cover block"
                          />
                          <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[9px] font-mono text-center text-slate-300 leading-tight py-0.5">
                            {ref.width}×{ref.height}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setReferences((prev) =>
                                prev.filter((item) => item.id !== ref.id)
                              )
                            }
                            aria-label="Supprimer cette image de référence"
                            title="Retirer cette référence"
                            className="absolute top-0.5 right-0.5 p-0.5 rounded bg-slate-950/85 text-slate-300 hover:bg-rose-600 hover:text-white transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}

                      {references.length < MAX_REFERENCE_IMAGES && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            refInputRef.current?.click();
                          }}
                          className="w-16 h-16 rounded border border-dashed border-slate-700 bg-slate-900/70 hover:border-amber-500/60 hover:text-amber-200 text-slate-400 flex flex-col items-center justify-center gap-0.5 text-[10px] transition-colors"
                        >
                          <ImagePlus className="w-4 h-4" />
                          <span>Ajouter</span>
                        </button>
                      )}
                    </div>
                  )}

                  <input
                    ref={refInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleRefInputChange}
                    className="hidden"
                  />
                </div>

                {selectedProvider === 'gemini-web' && references.length > 0 && (
                  <p className="text-[10.5px] text-emerald-300/90">
                    Rappel : pensez à glisser ou joindre également vos images de référence dans Gemini si besoin.
                  </p>
                )}

                {refError && (
                  <p role="alert" className="text-[11px] text-rose-400">
                    {refError}
                  </p>
                )}
              </div>

              {/* Flux manuel Gemini Web (Prompt optimisé + Copier/Ouvrir + Réception Ctrl+V) */}
              {selectedProvider === 'gemini-web' && (
                <div className="space-y-3 rounded-lg border border-emerald-500/30 bg-slate-950/80 p-3">
                  {/* Aperçu repliable/éditable du prompt */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() =>
                          setIsPromptPreviewOpen((prev) => !prev)
                        }
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200 hover:text-emerald-100 transition-colors"
                      >
                        {isPromptPreviewOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        <span>Aperçu du prompt optimisé (éditable)</span>
                      </button>

                      {manualPromptOverride !== null && (
                        <button
                          type="button"
                          onClick={() => setManualPromptOverride(null)}
                          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300 hover:border-emerald-500/50 hover:text-emerald-200 transition-colors"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>Réinitialiser le prompt</span>
                        </button>
                      )}
                    </div>

                    {isPromptPreviewOpen && (
                      <textarea
                        data-gemini-web-prompt="true"
                        aria-label="Prompt optimisé pour Gemini Web"
                        rows={6}
                        value={effectiveManualPrompt}
                        onChange={(e) =>
                          setManualPromptOverride(e.target.value)
                        }
                        className="w-full rounded-md border border-slate-800 bg-slate-950 px-2.5 py-2 text-[11px] font-mono leading-relaxed text-slate-200 focus:border-emerald-500/70 focus:outline-none resize-y"
                      />
                    )}
                  </div>

                  {/* Deux boutons principaux côte à côte */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyGeminiPrompt(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-emerald-500/60 bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 hover:border-emerald-400 transition-colors"
                    >
                      {copiedKey === 'gemini-web-prompt' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                          <span>Prompt copié ! Ouverture…</span>
                        </>
                      ) : (
                        <>
                          <ExternalLink className="w-3.5 h-3.5 text-emerald-300" />
                          <span>Copier le prompt &amp; Ouvrir Gemini</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyGeminiPrompt(false)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-emerald-500/50 hover:text-emerald-200 transition-colors"
                    >
                      {copiedKey === 'gemini-web-prompt' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Prompt copié !</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                          <span>Copier le prompt seul</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Zone de réception Ctrl+V / Glisser-déposer / Clic */}
                  <div
                    role="button"
                    tabIndex={0}
                    data-gemini-web-paste-zone="true"
                    aria-label="Zone de réception Gemini Web — collez Ctrl+V, glissez-déposez ou cliquez pour importer l'image générée"
                    onClick={() => geminiFileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        geminiFileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsGeminiDropDragging(true);
                    }}
                    onDragLeave={() => setIsGeminiDropDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsGeminiDropDragging(false);
                      const file =
                        extractClipboardImageOnly(e.dataTransfer) ??
                        e.dataTransfer.files?.[0] ??
                        null;
                      if (file) {
                        void ingestGeminiWebImageFile(file);
                      }
                    }}
                    className={[
                      'rounded-lg border-2 border-dashed p-3.5 cursor-pointer transition-colors outline-none',
                      'focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400/50',
                      isGeminiDropDragging
                        ? 'border-emerald-400 bg-emerald-500/15'
                        : 'border-emerald-500/40 bg-emerald-950/20 hover:border-emerald-400/70 hover:bg-emerald-950/30',
                    ].join(' ')}
                  >
                    <div className="flex flex-col items-center text-center gap-2">
                      <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-100">
                        {isArchivingManual ? (
                          <Loader2 className="w-4 h-4 animate-spin text-emerald-300" />
                        ) : (
                          <ClipboardPaste className="w-4 h-4 text-emerald-300" />
                        )}
                        <span>
                          Collez votre image générée ici (
                          <kbd className="rounded bg-slate-800 border border-slate-700 px-1.5 py-0.5 text-[10.5px] font-mono text-emerald-200">
                            Ctrl+V
                          </kbd>{' '}
                          n&apos;importe où dans la fenêtre)
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10.5px] text-slate-300">
                        <span>
                          <strong className="text-emerald-300">1.</strong> Copiez &amp; générez dans Gemini (menu ⋮ → Refaire avec Pro si besoin)
                        </span>
                        <span>
                          <strong className="text-emerald-300">2.</strong> Clic droit → Copier l&apos;image
                        </span>
                        <span>
                          <strong className="text-emerald-300">3.</strong> Revenez ici et faites Ctrl+V
                        </span>
                      </div>

                      <div className="inline-flex items-center gap-1.5 text-[10px] text-slate-400">
                        <Upload className="w-3 h-3" />
                        <span>
                          Ou glissez-déposez / cliquez pour sélectionner un fichier image
                        </span>
                      </div>
                    </div>

                    <input
                      ref={geminiFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          void ingestGeminiWebImageFile(file);
                        }
                      }}
                      className="hidden"
                    />
                  </div>
                </div>
              )}

              {/* Aperçu généré */}
              {generatedImageUrl && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-3.5 flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-4">
                    <div
                      className="w-28 h-28 p-[4px] rounded-[5px] shrink-0"
                      style={getSkillIconFrameOuterStyle(previewVariant, false)}
                    >
                      <div
                        className="w-full h-full rounded-[2px] overflow-hidden"
                        style={getSkillIconFrameInnerStyle(previewVariant)}
                      >
                        <img
                          src={generatedImageUrl}
                          alt="Icône générée"
                          className="w-full h-full object-cover block"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                        Rendu réel (56×56 px)
                      </span>
                      <div
                        className="w-14 h-14 p-[3px] rounded-[4px]"
                        style={getSkillIconFrameOuterStyle(
                          previewVariant,
                          false
                        )}
                      >
                        <div
                          className="w-full h-full rounded-[2px] overflow-hidden"
                          style={getSkillIconFrameInnerStyle(previewVariant)}
                        >
                          <img
                            src={generatedImageUrl}
                            alt="Aperçu 56px"
                            className="w-full h-full object-cover block"
                          />
                        </div>
                      </div>
                      {generatedMeta && (
                        <p className="text-[10px] font-mono text-slate-500">
                          {generatedMeta}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadHd(generatedImageUrl, skillName)
                      }
                      disabled={isDownloading}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/60 hover:text-amber-200 disabled:opacity-50 transition-colors"
                    >
                      {isDownloading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      <span>Enregistrer (PNG)</span>
                    </button>
                    <span className="text-[10px] text-slate-500">
                      Résolution originale (archivée dans l&apos;historique)
                    </span>
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'history' && (
            /* ─── Onglet Historique (Disque local en dev / IndexedDB sur Web) ─── */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div
                  role="group"
                  aria-label="Filtrer l'historique"
                  className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5 gap-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setHistoryScope('all')}
                    className={[
                      'rounded px-2.5 py-1 text-[11px] font-medium transition-colors',
                      historyScope === 'all'
                        ? 'bg-slate-800 text-amber-200'
                        : 'text-slate-400 hover:text-slate-200',
                    ].join(' ')}
                  >
                    Toutes ({historyItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryScope('current-skill')}
                    className={[
                      'rounded px-2.5 py-1 text-[11px] font-medium transition-colors',
                      historyScope === 'current-skill'
                        ? 'bg-slate-800 text-amber-200'
                        : 'text-slate-400 hover:text-slate-200',
                    ].join(' ')}
                  >
                    Cette compétence ({currentSkillHistoryCount})
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-1 min-w-[180px] max-w-xs">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Rechercher par nom ou modèle…"
                      aria-label="Rechercher dans l'historique IA"
                      className="w-full rounded-md border border-slate-800 bg-slate-950 pl-7 pr-2 py-1 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500/70 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRefreshHistory()}
                    disabled={isLoadingHistory}
                    title="Actualiser l'historique"
                    aria-label="Actualiser l'historique"
                    className="p-1.5 rounded-md border border-slate-800 bg-slate-950 text-slate-400 hover:text-amber-200 hover:border-slate-700 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isLoadingHistory ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>
              </div>

              {isLoadingHistory ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
                  <span>Chargement de l&apos;historique…</span>
                </div>
              ) : filteredHistoryItems.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/50 py-10 px-4 text-center space-y-1.5">
                  <History className="w-6 h-6 text-slate-600 mx-auto" />
                  <p className="text-xs font-medium text-slate-300">
                    {historyItems.length === 0
                      ? 'Aucune icône générée enregistrée pour le moment.'
                      : 'Aucune image ne correspond à ce filtre.'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {isDevRelayActive
                      ? 'Chaque icône générée est archivée en haute résolution sur votre disque local.'
                      : 'Chaque icône générée est archivée en haute résolution dans la base locale IndexedDB de votre navigateur.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {filteredHistoryItems.map((item) => {
                    const isItemBusy = busyHistoryId === item.id;
                    const providerLabel =
                      PROVIDER_DISPLAY_META[item.provider]?.label ??
                      item.provider;
                    return (
                      <div
                        key={item.id}
                        data-history-item-id={item.id}
                        className="rounded-lg border border-slate-800 bg-slate-950/85 overflow-hidden flex flex-col"
                      >
                        <div className="relative aspect-square bg-slate-900 overflow-hidden">
                          <img
                            src={item.url}
                            alt={item.skillName}
                            loading="lazy"
                            className="w-full h-full object-cover block"
                          />
                          <span className="absolute top-1.5 left-1.5 rounded bg-slate-950/85 border border-slate-700/80 px-1.5 py-0.5 text-[9.5px] font-mono text-slate-200 max-w-[85%] truncate">
                            {getShortModelLabel(item.model)}
                          </span>
                        </div>

                        <div className="p-2 flex-1 flex flex-col justify-between gap-2">
                          <div className="min-w-0">
                            <p
                              className="text-[11px] font-display font-semibold text-parchment-100 truncate"
                              title={item.skillName}
                            >
                              {item.skillName}
                            </p>
                            <p
                              className="text-[9.5px] text-slate-400 truncate"
                              title={`${providerLabel} · ${item.model}`}
                            >
                              {formatHistoryDate(item.createdAt)} ·{' '}
                              {item.provider === 'gemini-web'
                                ? 'Gemini Web'
                                : providerLabel.split(' ')[0]}
                            </p>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isItemBusy || isApplying}
                              onClick={() =>
                                void handleApplyImageSource(item.url, item.id)
                              }
                              className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-emerald-500/45 bg-emerald-500/15 px-1.5 py-1 text-[10.5px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 transition-colors"
                              title="Appliquer cette icône en 160×160 WebP"
                            >
                              {isItemBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Check className="w-3 h-3" />
                              )}
                              <span>Appliquer</span>
                            </button>

                            <button
                              type="button"
                              disabled={isItemBusy || isDownloading}
                              onClick={() =>
                                void handleDownloadHd(
                                  item.url,
                                  item.skillName,
                                  item.id
                                )
                              }
                              aria-label={`Télécharger ${item.skillName} en PNG HD`}
                              title="Télécharger l'image originale HD (PNG)"
                              className="p-1.5 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-50 transition-colors"
                            >
                              <Download className="w-3 h-3" />
                            </button>

                            <button
                              type="button"
                              disabled={isItemBusy}
                              onClick={() =>
                                void handleDeleteHistoryItem(item.id)
                              }
                              aria-label={`Supprimer ${item.skillName} de l'historique`}
                              title="Supprimer de l'historique"
                              className="p-1.5 rounded border border-slate-800 bg-slate-900 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 hover:bg-rose-950/30 disabled:opacity-50 transition-colors"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'config' && (
            /* ─── Onglet Config / .env (100 % local BYOK) ─── */
            <div className="space-y-4">
              {/* Bandeau confidentialité */}
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/25 px-3 py-2.5 flex items-start gap-2.5 text-xs text-emerald-100/90">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>100 % local sur votre machine :</strong> vos clés API
                  et votre fichier <code>.env.local</code> ne sont jamais
                  envoyés à aucun serveur de cette application. Les appels
                  partent directement de votre navigateur vers le fournisseur IA
                  que vous choisissez.
                </p>
              </div>

              {/* Zone import / glisser-déposer / sauvegarde .env.local */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsEnvDragging(true);
                }}
                onDragLeave={() => setIsEnvDragging(false)}
                onDrop={(e) => void handleEnvDrop(e)}
                className={[
                  'rounded-lg border border-dashed p-3 space-y-2.5 transition-colors',
                  isEnvDragging
                    ? 'border-amber-400 bg-amber-500/15'
                    : 'border-slate-700 bg-slate-950/70',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="space-y-0.5">
                    <span className="block text-xs font-semibold text-slate-200">
                      Fichier <code>.env.local</code>
                    </span>
                    <span className="block text-[10.5px] text-slate-400">
                      {envFilename
                        ? `Chargé : ${envFilename}${envFileHandle ? ' (écriture directe activée)' : ''}`
                        : 'Importez ou glissez-déposez un .env / .env.local existant'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => void handlePickEnvFile()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-amber-500/60 hover:text-amber-200 transition-colors"
                    >
                      <FileUp className="w-3.5 h-3.5 text-amber-400" />
                      <span>Charger un .env.local</span>
                    </button>

                    <button
                      type="button"
                      disabled={isSavingEnv}
                      onClick={() => void handleSaveEnvFile(false)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/25 disabled:opacity-50 transition-colors"
                    >
                      {isSavingEnv ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>{saveEnvButtonLabel}</span>
                    </button>

                    {(isDevRelayActive || envFileHandle) && (
                      <button
                        type="button"
                        disabled={isSavingEnv}
                        onClick={() => void handleSaveEnvFile(true)}
                        title="Télécharger une copie .env.local"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-300 hover:text-white hover:border-slate-700"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <input
                  ref={envFileInputRef}
                  type="file"
                  accept=".env,.local,.txt,text/plain"
                  onChange={(e) => void handleEnvFileInputChange(e)}
                  className="hidden"
                />

                {/* Mode de stockage navigateur + Effacer toutes les clés */}
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10.5px] font-medium text-slate-400">
                      Persistance navigateur :
                    </span>
                    <div
                      role="group"
                      aria-label="Mode de stockage des clés dans le navigateur"
                      className="inline-flex rounded border border-slate-800 bg-slate-950 p-0.5 gap-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => handleStorageModeChange('session')}
                        className={[
                          'rounded px-2 py-0.5 text-[10.5px] transition-colors',
                          storageMode === 'session'
                            ? 'bg-slate-800 text-emerald-200 font-medium'
                            : 'text-slate-400 hover:text-slate-200',
                        ].join(' ')}
                      >
                        Session RAM (défaut)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStorageModeChange('local')}
                        className={[
                          'rounded px-2 py-0.5 text-[10.5px] transition-colors',
                          storageMode === 'local'
                            ? 'bg-slate-800 text-amber-200 font-medium'
                            : 'text-slate-400 hover:text-slate-200',
                        ].join(' ')}
                      >
                        Mémoriser (cet appareil)
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleClearAllKeys}
                    className="inline-flex items-center gap-1 rounded border border-rose-500/35 bg-rose-950/30 px-2 py-1 text-[10.5px] font-medium text-rose-300 hover:bg-rose-900/45 hover:text-rose-200 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Effacer toutes les clés</span>
                  </button>
                </div>

                {storageMode === 'local' && (
                  <p className="text-[10px] text-amber-300/85">
                    Les clés sont stockées uniquement dans le{' '}
                    <code>localStorage</code> de cet appareil (évitez sur un PC
                    partagé).
                  </p>
                )}
              </div>

              {/* Bouton Tester la connexion pour le moteur actif */}
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <PlugZap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>
                    Moteur par défaut :{' '}
                    <select
                      aria-label="Fournisseur IA par défaut"
                      value={clientConfig.aiProvider}
                      onChange={(e) =>
                        updateConfigField(
                          'aiProvider',
                          e.target.value as AiProviderId
                        )
                      }
                      className="ml-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-xs text-amber-200 focus:border-amber-500 focus:outline-none"
                    >
                      <option value="gemini-web">
                        Gemini Web (AI Plus / Gratuit · Sans clé API)
                      </option>
                      <option value="cloudflare">
                        Cloudflare (FLUX.2 Gratuit)
                      </option>
                      <option value="gemini">Gemini</option>
                      <option value="openai">OpenAI</option>
                      <option value="sd-webui">Forge / A1111 (Local)</option>
                      <option value="comfyui">ComfyUI (Local)</option>
                      <option value="openai-compatible">API Universelle</option>
                    </select>
                  </span>
                </div>

                <button
                  type="button"
                  disabled={isTestingConn}
                  onClick={() =>
                    void handleTestConnection(clientConfig.aiProvider)
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-100 hover:bg-sky-500/25 disabled:opacity-50 transition-colors"
                >
                  {isTestingConn ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <PlugZap className="w-3 h-3" />
                  )}
                  <span>Tester la connexion</span>
                </button>
              </div>

              {connTestResult && (
                <div
                  role={connTestResult.ok ? 'status' : 'alert'}
                  className={[
                    'rounded-md border px-3 py-2 text-xs flex items-start gap-2',
                    connTestResult.ok
                      ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                      : 'border-amber-500/40 bg-amber-950/30 text-amber-200',
                  ].join(' ')}
                >
                  {connTestResult.ok ? (
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <span className="leading-snug">{connTestResult.message}</span>
                </div>
              )}

              {/* Formulaire groupé par moteur */}
              <div className="space-y-3">
                {/* 1. Cloudflare Workers AI */}
                <fieldset className="rounded-lg border border-slate-800/90 bg-slate-950/50 p-3 space-y-2.5">
                  <legend className="px-1.5 text-[11px] font-semibold text-sky-300">
                    Cloudflare Workers AI (Gratuit · 10 000 Neurons/jour)
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="cfg-cf-account"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        CLOUDFLARE_ACCOUNT_ID
                      </label>
                      <SecretInput
                        id="cfg-cf-account"
                        value={clientConfig.cloudflareAccountId}
                        onChange={(v) =>
                          updateConfigField('cloudflareAccountId', v)
                        }
                        placeholder="Votre Account ID Cloudflare"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cfg-cf-token"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        CLOUDFLARE_API_TOKEN
                      </label>
                      <SecretInput
                        id="cfg-cf-token"
                        value={clientConfig.cloudflareApiToken}
                        onChange={(v) =>
                          updateConfigField('cloudflareApiToken', v)
                        }
                        placeholder="Token Workers AI"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="cfg-cf-model"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        CLOUDFLARE_IMAGE_MODEL (libre)
                      </label>
                      <input
                        id="cfg-cf-model"
                        type="text"
                        value={clientConfig.cloudflareImageModel}
                        onChange={(e) =>
                          updateConfigField(
                            'cloudflareImageModel',
                            e.target.value
                          )
                        }
                        placeholder="@cf/black-forest-labs/flux-2-klein-9b"
                        className="w-full rounded border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cfg-cf-proxy"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        CLOUDFLARE_PROXY_URL (GitHub Pages CORS)
                      </label>
                      <input
                        id="cfg-cf-proxy"
                        type="url"
                        value={clientConfig.cloudflareProxyUrl}
                        onChange={(e) =>
                          updateConfigField(
                            'cloudflareProxyUrl',
                            e.target.value
                          )
                        }
                        placeholder="https://mon-proxy.mon-compte.workers.dev"
                        className="w-full rounded border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Snippet mini Worker Cloudflare proxy CORS */}
                  <div className="pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowWorkerSnippet((prev) => !prev)}
                        className="text-[10.5px] text-sky-300 hover:text-sky-200 underline underline-offset-2"
                      >
                        {showWorkerSnippet
                          ? 'Masquer le snippet Cloudflare Worker (~18 lignes)'
                          : 'Voir le snippet Cloudflare Worker Proxy (~18 lignes) pour GitHub Pages'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void copySnippet(
                            'cf-worker',
                            CLOUDFLARE_WORKER_PROXY_SNIPPET
                          )
                        }
                        className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-200 hover:border-sky-400 hover:text-sky-200"
                      >
                        {copiedKey === 'cf-worker' ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>
                          {copiedKey === 'cf-worker'
                            ? 'Copié !'
                            : 'Copier le Worker'}
                        </span>
                      </button>
                    </div>
                    {showWorkerSnippet && (
                      <pre className="mt-2 rounded border border-slate-800 bg-slate-950 p-2 text-[10px] font-mono text-slate-300 overflow-x-auto leading-relaxed">
                        {CLOUDFLARE_WORKER_PROXY_SNIPPET}
                      </pre>
                    )}
                  </div>
                </fieldset>

                {/* 2. Gemini & OpenAI */}
                <fieldset className="rounded-lg border border-slate-800/90 bg-slate-950/50 p-3 space-y-2.5">
                  <legend className="px-1.5 text-[11px] font-semibold text-amber-300">
                    Google Gemini &amp; OpenAI (appels directs navigateur)
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="cfg-gemini-key"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        GEMINI_API_KEY
                      </label>
                      <SecretInput
                        id="cfg-gemini-key"
                        value={clientConfig.geminiApiKey}
                        onChange={(v) => updateConfigField('geminiApiKey', v)}
                        placeholder="AIza..."
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cfg-gemini-model"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        GEMINI_IMAGE_MODEL (libre)
                      </label>
                      <input
                        id="cfg-gemini-model"
                        type="text"
                        value={clientConfig.geminiImageModel}
                        onChange={(e) =>
                          updateConfigField('geminiImageModel', e.target.value)
                        }
                        placeholder="gemini-2.5-flash-image"
                        className="w-full rounded border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cfg-openai-key"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        OPENAI_API_KEY
                      </label>
                      <SecretInput
                        id="cfg-openai-key"
                        value={clientConfig.openaiApiKey}
                        onChange={(v) => updateConfigField('openaiApiKey', v)}
                        placeholder="sk-..."
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cfg-openai-model"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        OPENAI_IMAGE_MODEL (libre)
                      </label>
                      <input
                        id="cfg-openai-model"
                        type="text"
                        value={clientConfig.openaiImageModel}
                        onChange={(e) =>
                          updateConfigField('openaiImageModel', e.target.value)
                        }
                        placeholder="gpt-image-1"
                        className="w-full rounded border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
                      />
                    </div>
                  </div>
                </fieldset>

                {/* 3. IA Locales (Forge/A1111 & ComfyUI) */}
                <fieldset className="rounded-lg border border-slate-800/90 bg-slate-950/50 p-3 space-y-2.5">
                  <legend className="px-1.5 text-[11px] font-semibold text-emerald-300">
                    IA Locales PC (Forge / Automatic1111 &amp; ComfyUI)
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="cfg-sd-url"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        SD_WEBUI_URL
                      </label>
                      <input
                        id="cfg-sd-url"
                        type="url"
                        value={clientConfig.sdWebuiUrl}
                        onChange={(e) =>
                          updateConfigField('sdWebuiUrl', e.target.value)
                        }
                        placeholder="http://127.0.0.1:7860"
                        className="w-full rounded border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs font-mono text-slate-100 focus:border-amber-500/70 focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label
                          htmlFor="cfg-sd-steps"
                          className="block text-[10px] text-slate-400 mb-1"
                        >
                          Steps
                        </label>
                        <input
                          id="cfg-sd-steps"
                          type="number"
                          min={1}
                          max={150}
                          value={clientConfig.sdWebuiSteps}
                          onChange={(e) =>
                            updateConfigField(
                              'sdWebuiSteps',
                              Number(e.target.value) || 24
                            )
                          }
                          className="w-full rounded border border-slate-800 bg-slate-950/90 px-2 py-1.5 text-xs font-mono text-slate-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="cfg-sd-cfg"
                          className="block text-[10px] text-slate-400 mb-1"
                        >
                          CFG
                        </label>
                        <input
                          id="cfg-sd-cfg"
                          type="number"
                          min={1}
                          max={30}
                          step={0.5}
                          value={clientConfig.sdWebuiCfgScale}
                          onChange={(e) =>
                            updateConfigField(
                              'sdWebuiCfgScale',
                              Number(e.target.value) || 7
                            )
                          }
                          className="w-full rounded border border-slate-800 bg-slate-950/90 px-2 py-1.5 text-xs font-mono text-slate-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="cfg-sd-size"
                          className="block text-[10px] text-slate-400 mb-1"
                        >
                          Taille
                        </label>
                        <input
                          id="cfg-sd-size"
                          type="number"
                          min={256}
                          max={1024}
                          step={64}
                          value={clientConfig.sdWebuiSize}
                          onChange={(e) =>
                            updateConfigField(
                              'sdWebuiSize',
                              Number(e.target.value) || 512
                            )
                          }
                          className="w-full rounded border border-slate-800 bg-slate-950/90 px-2 py-1.5 text-xs font-mono text-slate-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="cfg-comfy-url"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        COMFYUI_URL
                      </label>
                      <input
                        id="cfg-comfy-url"
                        type="url"
                        value={clientConfig.comfyuiUrl}
                        onChange={(e) =>
                          updateConfigField('comfyuiUrl', e.target.value)
                        }
                        placeholder="http://127.0.0.1:8188"
                        className="w-full rounded border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs font-mono text-slate-100 focus:border-amber-500/70 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cfg-comfy-ckpt"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        COMFYUI_CHECKPOINT (optionnel)
                      </label>
                      <input
                        id="cfg-comfy-ckpt"
                        type="text"
                        value={clientConfig.comfyuiCheckpoint}
                        onChange={(e) =>
                          updateConfigField('comfyuiCheckpoint', e.target.value)
                        }
                        placeholder="Vide = auto 1er modèle"
                        className="w-full rounded border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
                      />
                    </div>
                  </div>
                </fieldset>

                {/* 4. Moteur Universel / OpenAI-compatible */}
                <fieldset className="rounded-lg border border-slate-800/90 bg-slate-950/50 p-3 space-y-2.5">
                  <legend className="px-1.5 text-[11px] font-semibold text-purple-300">
                    API Universelle / Compatible OpenAI Images (toute autre IA)
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="cfg-univ-url"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        LOCAL_OPENAI_URL (base ou endpoint complet)
                      </label>
                      <input
                        id="cfg-univ-url"
                        type="url"
                        value={clientConfig.localOpenaiUrl}
                        onChange={(e) =>
                          updateConfigField('localOpenaiUrl', e.target.value)
                        }
                        placeholder="https://api.together.xyz/v1 ou http://127.0.0.1:8080/v1"
                        className="w-full rounded border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cfg-univ-key"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        LOCAL_OPENAI_API_KEY (optionnel)
                      </label>
                      <SecretInput
                        id="cfg-univ-key"
                        value={clientConfig.localOpenaiApiKey}
                        onChange={(v) =>
                          updateConfigField('localOpenaiApiKey', v)
                        }
                        placeholder="Bearer token optionnel"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="cfg-univ-model"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        LOCAL_OPENAI_MODEL (libre)
                      </label>
                      <input
                        id="cfg-univ-model"
                        type="text"
                        value={clientConfig.localOpenaiModel}
                        onChange={(e) =>
                          updateConfigField('localOpenaiModel', e.target.value)
                        }
                        placeholder="Ex : black-forest-labs/FLUX.1-schnell"
                        className="w-full rounded border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cfg-univ-headers"
                        className="block text-[10.5px] text-slate-400 mb-1"
                      >
                        LOCAL_OPENAI_HEADERS (JSON optionnel)
                      </label>
                      <input
                        id="cfg-univ-headers"
                        type="text"
                        value={clientConfig.localOpenaiHeaders}
                        onChange={(e) =>
                          updateConfigField(
                            'localOpenaiHeaders',
                            e.target.value
                          )
                        }
                        placeholder='{"X-Title":"Skills-Sheet"}'
                        className="w-full rounded border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
                      />
                    </div>
                  </div>
                </fieldset>
              </div>
            </div>
          )}

          {/* Retour d'erreur */}
          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-rose-500/40 bg-rose-950/35 px-3 py-2 text-xs text-rose-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{errorMessage}</span>
            </div>
          )}

          {/* Retour discret succès */}
          {statusNote && (
            <div
              role="status"
              className="rounded-md border border-emerald-500/35 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2"
            >
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{statusNote}</span>
            </div>
          )}
        </div>

        {/* Pied de modale */}
        <footer className="shrink-0 border-t border-slate-800 bg-slate-950/90 px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating || isApplying}
            className="rounded-md border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            Fermer
          </button>

          {activeTab === 'generate' && (
            <div className="flex items-center gap-2 flex-wrap">
              {selectedProvider !== 'gemini-web' && (
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  disabled={isGenerating || isApplying}
                  className="inline-flex items-center gap-1.5 rounded-md border border-purple-500/50 bg-purple-500/20 px-3.5 py-1.5 text-xs font-semibold text-purple-100 hover:bg-purple-500/30 hover:border-purple-400 disabled:opacity-60 transition-colors"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Génération en cours…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-purple-300" />
                      <span>
                        {generatedImageUrl ? 'Régénérer' : "Générer l'icône"}
                      </span>
                    </>
                  )}
                </button>
              )}

              {generatedImageUrl && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void handleDownloadHd(generatedImageUrl, skillName)
                    }
                    disabled={isGenerating || isApplying || isDownloading}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/60 hover:text-amber-200 disabled:opacity-50 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Enregistrer (PNG)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void handleApplyImageSource(generatedImageUrl)
                    }
                    disabled={isGenerating || isApplying}
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/60 bg-emerald-500/20 px-3.5 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 hover:border-emerald-400 disabled:opacity-60 transition-colors"
                  >
                    {isApplying ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>Appliquer (160×160)</span>
                  </button>
                </>
              )}
            </div>
          )}

          {activeTab === 'config' && (
            <button
              type="button"
              onClick={() => setActiveTab('generate')}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/50 bg-amber-500/15 px-3.5 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/25 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Retour à la génération</span>
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body
  );
}
