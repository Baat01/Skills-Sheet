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
  Cloud,
  Cpu,
  ImagePlus,
  KeyRound,
  Loader2,
  RefreshCw,
  Server,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AiProviderId, AiStylePreset, SheetTheme } from '../../types/sheet';
import {
  ImageProcessingError,
  extractFirstImageFile,
  processReferenceImage,
  processSkillIcon,
} from '../../utils/imageProcessor';
import {
  fetchLocalCapabilities,
  generateAiSkillIcon,
  type LocalCapabilities,
  type ProviderCapabilityStatus,
} from '../../utils/localDiskSync';
import {
  getSkillIconFrameInnerStyle,
  getSkillIconFrameOuterStyle,
} from '../canvas/SkillCard';

export interface AiIconModalProps {
  isOpen: boolean;
  onClose: () => void;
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

const PROVIDER_DISPLAY_META: Record<
  AiProviderId,
  {
    label: string;
    shortLabel: string;
    kind: 'cloud' | 'local';
    supportsReferences: 'native' | 'img2img' | 'none';
  }
> = {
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
    label: 'OpenAI-compat.',
    shortLabel: 'OpenAI-compat.',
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

const DEFAULT_CLOUDFLARE_MODEL = CLOUDFLARE_MODEL_OPTIONS[0].id;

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

  if (status.kind === 'cloud') {
    return status.ready
      ? {
          label: 'Prêt',
          dotClass: 'bg-emerald-400',
          textClass: 'text-emerald-300',
        }
      : {
          label: 'Non configuré',
          dotClass: 'bg-amber-400',
          textClass: 'text-amber-300',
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

export function AiIconModal({
  isOpen,
  onClose,
  skillName,
  skillDescription,
  sheetTheme,
  localCapabilities,
  onApplyIcon,
}: AiIconModalProps) {
  const defaultStyle: AiStylePreset =
    sheetTheme === 'scroll' ? 'shinobi-ink' : 'dark-fantasy';

  const [capabilities, setCapabilities] =
    useState<LocalCapabilities>(localCapabilities);
  const [selectedProvider, setSelectedProvider] = useState<AiProviderId>(
    localCapabilities.aiProvider ?? 'gemini'
  );
  const [cloudflareModel, setCloudflareModel] = useState<string>(
    DEFAULT_CLOUDFLARE_MODEL
  );
  const [rawText, setRawText] = useState('');
  const [stylePreset, setStylePreset] = useState<AiStylePreset>(defaultStyle);
  const [instructions, setInstructions] = useState('');
  const [references, setReferences] = useState<ReferenceThumb[]>([]);
  const [refError, setRefError] = useState<string | null>(null);
  const [isRefDragging, setIsRefDragging] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [isCheckingCaps, setIsCheckingCaps] = useState(false);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(
    null
  );
  const [generatedMeta, setGeneratedMeta] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const refInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const initialText = [skillName.trim(), skillDescription.trim()]
      .filter(Boolean)
      .join('\n');
    setRawText(initialText);
    setStylePreset(sheetTheme === 'scroll' ? 'shinobi-ink' : 'dark-fantasy');
    setErrorMessage(null);
    setRefError(null);
    setGeneratedImageUrl(null);
    setGeneratedMeta(null);

    let cancelled = false;
    setIsCheckingCaps(true);
    void fetchLocalCapabilities()
      .then((caps) => {
        if (!cancelled && caps.available) {
          setCapabilities(caps);
          setSelectedProvider(caps.aiProvider);
          const cfProvider = caps.providers?.find((p) => p.id === 'cloudflare');
          if (cfProvider?.model) {
            setCloudflareModel(cfProvider.model);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setIsCheckingCaps(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, skillName, skillDescription, sheetTheme]);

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

  if (!isOpen) {
    return null;
  }

  const activeProviderStatus = providerStatusMap.get(selectedProvider);
  const activeProviderMeta = PROVIDER_DISPLAY_META[selectedProvider];
  const activeBadge = getProviderBadgeText(activeProviderStatus);
  const isSelectedProviderReady = Boolean(activeProviderStatus?.ready);

  const effectiveSupportsReferences: 'native' | 'img2img' | 'none' =
    selectedProvider === 'cloudflare'
      ? cloudflareModel.toLowerCase().includes('flux-2')
        ? 'native'
        : 'none'
      : activeProviderMeta.supportsReferences;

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
      const caps = await fetchLocalCapabilities();
      if (caps.available) {
        setCapabilities(caps);
        const refreshedActive = caps.providers?.find(
          (p) => p.id === selectedProvider
        );
        if (refreshedActive?.ready) {
          setErrorMessage(null);
        }
      }
    } finally {
      setIsCheckingCaps(false);
    }
  };

  const handleGenerate = async () => {
    if (isGenerating) return;
    setErrorMessage(null);
    setIsGenerating(true);

    try {
      const response = await generateAiSkillIcon({
        provider: selectedProvider,
        model: selectedProvider === 'cloudflare' ? cloudflareModel : undefined,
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
        `${label}${response.model ? ` · ${response.model}` : ''}`
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApply = async () => {
    if (!generatedImageUrl || isApplying) return;
    setIsApplying(true);
    setErrorMessage(null);

    try {
      const blob = await (await fetch(generatedImageUrl)).blob();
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
          : "Impossible de finaliser l'icône générée en 160×160."
      );
    } finally {
      setIsApplying(false);
    }
  };

  const previewVariant = sheetTheme === 'scroll' ? 'scroll' : 'grimoire';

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
        <header className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/90 px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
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
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating || isApplying}
            aria-label="Fermer le générateur d'icône IA"
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Corps scrollable */}
        <div className="flex-1 min-h-0 overflow-y-auto editor-scrollbar p-4 space-y-4">
          {/* Sélecteur de fournisseur IA (Cloud + Local PC) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-300">
                Moteur de génération (Cloud ou IA locale PC)
              </span>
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

            <div className="space-y-2">
              {/* Groupe Cloud */}
              <div className="space-y-1.5 rounded-lg border border-slate-800/80 bg-slate-950/50 p-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <Cloud className="w-3 h-3 text-sky-400" />
                  Cloud (API)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  {CLOUD_PROVIDER_IDS.map(renderProviderButton)}
                </div>

                {/* Mini-sélecteur de modèle Cloudflare Workers AI */}
                {selectedProvider === 'cloudflare' && (
                  <div className="pt-1.5 border-t border-slate-800/70 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium text-slate-400">
                        Modèle Cloudflare Workers AI (10 000 Neurons/jour gratuits)
                      </span>
                    </div>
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

              {/* Groupe IA Locale */}
              <div className="space-y-1.5 rounded-lg border border-slate-800/80 bg-slate-950/50 p-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <Cpu className="w-3 h-3 text-emerald-400" />
                  IA Locale (100% gratuit sur GPU)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  {LOCAL_PROVIDER_IDS.map(renderProviderButton)}
                </div>
              </div>
            </div>

            {/* Guide contextuel si le moteur sélectionné n'est pas prêt */}
            {!isSelectedProviderReady && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-950/20 p-3 space-y-1.5 text-[11px] text-amber-100/85">
                {selectedProvider === 'cloudflare' ? (
                  <>
                    <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Identifiants Cloudflare Workers AI requis (.env.local — gratuit sans CB)
                      </span>
                    </div>
                    <p className="leading-relaxed">
                      Créez un compte gratuit sur{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        dash.cloudflare.com
                      </code>{' '}
                      (10 000 Neurons/jour offerts sans carte bancaire), puis
                      renseignez{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        CLOUDFLARE_ACCOUNT_ID
                      </code>{' '}
                      et{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        CLOUDFLARE_API_TOKEN
                      </code>{' '}
                      dans{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        .env.local
                      </code>
                      , puis cliquez sur <strong>Revérifier</strong>.
                    </p>
                  </>
                ) : selectedProvider === 'gemini' ||
                selectedProvider === 'openai' ? (
                  <>
                    <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Clé API requise pour {activeProviderMeta.label} (.env.local)
                      </span>
                    </div>
                    <p className="leading-relaxed">
                      Copiez{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        .env.example
                      </code>{' '}
                      en{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        .env.local
                      </code>{' '}
                      puis renseignez{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        {selectedProvider === 'openai'
                          ? 'OPENAI_API_KEY'
                          : 'GEMINI_API_KEY'}
                      </code>
                      , puis cliquez sur <strong>Revérifier</strong>.
                    </p>
                  </>
                ) : selectedProvider === 'sd-webui' ? (
                  <>
                    <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                      <Server className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Forge / Automatic1111 non détecté ({activeProviderStatus?.endpoint ?? 'http://127.0.0.1:7860'})
                      </span>
                    </div>
                    <p className="leading-relaxed">
                      {activeProviderStatus?.detail?.includes('--api')
                        ? 'Le serveur répond mais son API REST est désactivée. Ajoutez --api dans COMMANDLINE_ARGS (webui-user.bat / webui-user.sh) puis relancez Forge/A1111.'
                        : 'Lancez Stable Diffusion WebUI Forge ou Automatic1111 avec le flag --api sur votre PC (port 7860 par défaut, configurable via SD_WEBUI_URL dans .env.local), puis cliquez sur Revérifier.'}
                    </p>
                  </>
                ) : selectedProvider === 'comfyui' ? (
                  <>
                    <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                      <Server className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        ComfyUI non détecté ({activeProviderStatus?.endpoint ?? 'http://127.0.0.1:8188'})
                      </span>
                    </div>
                    <p className="leading-relaxed">
                      Démarrez ComfyUI sur votre PC (API native active par défaut
                      sur le port 8188, configurable via{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        COMFYUI_URL
                      </code>
                      ,{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        COMFYUI_CHECKPOINT
                      </code>{' '}
                      ou{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        COMFYUI_WORKFLOW_PATH
                      </code>
                      ), puis cliquez sur <strong>Revérifier</strong>.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                      <Server className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Serveur local OpenAI-compatible non détecté ({activeProviderStatus?.endpoint ?? 'http://127.0.0.1:8080/v1'})
                      </span>
                    </div>
                    <p className="leading-relaxed">
                      Démarrez LocalAI, Fooocus-API ou tout serveur exposant{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        /images/generations
                      </code>{' '}
                      et configurez{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        LOCAL_OPENAI_URL
                      </code>{' '}
                      dans{' '}
                      <code className="rounded bg-slate-950/80 px-1 py-0.5 text-amber-200">
                        .env.local
                      </code>
                      .
                    </p>
                  </>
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

          {/* Zone images de référence (max 3, clic / drag & drop / Ctrl+V) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-medium text-slate-300">
                Images de référence (optionnel, max {MAX_REFERENCE_IMAGES})
              </span>
              <span
                className={[
                  'rounded-full border px-2 py-0.5 text-[10px] font-medium',
                  effectiveSupportsReferences === 'native'
                    ? 'border-sky-500/35 bg-sky-950/40 text-sky-200'
                    : effectiveSupportsReferences === 'img2img'
                      ? 'border-purple-500/40 bg-purple-950/40 text-purple-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400',
                ].join(' ')}
              >
                {effectiveSupportsReferences === 'native'
                  ? `Multimodal natif jusqu'à ${MAX_REFERENCE_IMAGES} réf. (${references.length}/${MAX_REFERENCE_IMAGES} · ≤768px)`
                  : effectiveSupportsReferences === 'img2img'
                    ? 'Mode img2img Forge/A1111 (1ʳᵉ ref · denoising 0.65)'
                    : selectedProvider === 'cloudflare'
                      ? 'Texte seul (références ignorées pour FLUX.1 Schnell)'
                      : 'Texte seul (références ignorées sur ce moteur)'}
              </span>
            </div>

            <div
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
                effectiveSupportsReferences === 'none'
                  ? 'opacity-65'
                  : '',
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

            {refError && (
              <p role="alert" className="text-[11px] text-rose-400">
                {refError}
              </p>
            )}
          </div>

          {/* Retour d'erreur génération */}
          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-rose-500/40 bg-rose-950/35 px-3 py-2 text-xs text-rose-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{errorMessage}</span>
            </div>
          )}

          {/* Aperçu dans le cadre métallique identique à SkillCard */}
          {generatedImageUrl && (
            <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {/* Grande inspection 112px */}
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

                {/* Aperçu taille réelle fiche 56px */}
                <div className="space-y-1.5">
                  <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                    Rendu réel (56×56 px)
                  </span>
                  <div
                    className="w-14 h-14 p-[3px] rounded-[4px]"
                    style={getSkillIconFrameOuterStyle(previewVariant, false)}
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
            </div>
          )}
        </div>

        {/* Pied de modale */}
        <footer className="shrink-0 border-t border-slate-800 bg-slate-950/90 px-4 py-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating || isApplying}
            className="rounded-md border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            Annuler
          </button>

          <div className="flex items-center gap-2">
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

            {generatedImageUrl && (
              <button
                type="button"
                onClick={() => void handleApply()}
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
            )}
          </div>
        </footer>
      </div>
    </div>,
    document.body
  );
}
