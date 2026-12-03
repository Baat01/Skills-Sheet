import {
  Suspense,
  lazy,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { ImagePlus, Loader2, Sparkles, X } from 'lucide-react';
import type { SheetTheme } from '../../types/sheet';
import {
  ImageProcessingError,
  extractFirstImageFile,
  processSkillIcon,
} from '../../utils/imageProcessor';
import type { LocalCapabilities } from '../../utils/localDiskSync';

const LazyAiIconModal = import.meta.env.DEV
  ? lazy(() =>
      import('./AiIconModal').then((mod) => ({ default: mod.AiIconModal }))
    )
  : null;

export interface IconUploaderProps {
  value: string | null;
  skillName: string;
  skillDescription?: string;
  sheetTheme?: SheetTheme;
  localCapabilities?: LocalCapabilities;
  onChange: (iconDataUrl: string | null) => void;
  onErrorChange?: (error: string | null) => void;
}

export function IconUploader({
  value,
  skillName,
  skillDescription = '',
  sheetTheme = 'grimoire',
  localCapabilities,
  onChange,
  onErrorChange,
}: IconUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [internalError, setInternalError] = useState<string | null>(null);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);

  const reportError = (message: string | null) => {
    setInternalError(message);
    onErrorChange?.(message);
  };

  const handleFile = async (file: File | null) => {
    if (!file) {
      reportError('Aucune image détectée.');
      return;
    }

    reportError(null);
    setIsProcessing(true);
    try {
      const result = await processSkillIcon(file, { size: 160, quality: 0.88 });
      onChange(result.dataUrl);
    } catch (err) {
      if (err instanceof ImageProcessingError) {
        reportError(err.message);
      } else {
        reportError('Impossible de traiter cette image.');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (file) {
      void handleFile(file);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);

    const file = extractFirstImageFile(event.dataTransfer);
    void handleFile(file);
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const file = extractFirstImageFile(event.clipboardData);
    if (!file) {
      reportError('Le presse-papiers ne contient pas d’image.');
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    void handleFile(file);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fileInputRef.current?.click();
    } else if (
      (event.key === 'Delete' || event.key === 'Backspace') &&
      value
    ) {
      event.preventDefault();
      reportError(null);
      onChange(null);
    }
  };

  return (
    <div className="w-16 shrink-0 flex flex-col items-start gap-1">
      <div className="relative group">
        <div
          role="button"
          tabIndex={0}
          aria-label={`Icône de ${skillName || 'la compétence'} — cliquer, glisser ou coller Ctrl+V`}
          title="Cliquer pour importer, glisser-déposer ou coller (Ctrl+V)"
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={handleKeyDown}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onPaste={handlePaste}
          className={[
            'w-16 h-16 rounded-md border overflow-hidden cursor-pointer select-none',
            'flex flex-col items-center justify-center relative transition-colors',
            'focus:outline-none focus:ring-2 focus:ring-amber-400/80 focus:border-amber-400',
            isDragging
              ? 'border-amber-400 bg-amber-500/15'
              : value
                ? 'border-slate-700 bg-slate-950 hover:border-amber-500/60'
                : 'border-dashed border-slate-700 bg-slate-950/70 hover:border-slate-500 hover:bg-slate-900',
          ].join(' ')}
        >
          {isProcessing ? (
            <Loader2 className="w-5 h-5 text-amber-400 animate-spin" />
          ) : value ? (
            <>
              <img
                src={value}
                alt={skillName || 'Icône'}
                className="w-full h-full object-cover block"
                draggable={false}
              />
              <div className="absolute inset-0 bg-slate-950/65 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity flex items-center justify-center text-[10px] font-medium text-amber-200 text-center px-1 leading-tight">
                Changer / Ctrl+V
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center gap-0.5 text-slate-400 px-1 text-center">
              <ImagePlus className="w-4 h-4 text-slate-400 group-hover:text-amber-300 transition-colors" />
              <span className="text-[9px] leading-tight text-slate-500 group-hover:text-slate-300">
                Icône
                <br />
                Ctrl+V
              </span>
            </div>
          )}
        </div>

        {value && !isProcessing && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              reportError(null);
              onChange(null);
            }}
            aria-label={`Retirer l'icône de ${skillName || 'la compétence'}`}
            title="Retirer l'icône"
            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 border border-slate-700 text-slate-300 hover:bg-rose-600 hover:border-rose-500 hover:text-white flex items-center justify-center shadow transition-colors"
          >
            <X className="w-3 h-3" />
          </button>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleInputChange}
          className="hidden"
        />
      </div>

      {/* Bouton IA discret — visible uniquement en mode serveur local dev */}
      {import.meta.env.DEV && localCapabilities?.available && (
        <button
          type="button"
          onClick={() => setIsAiModalOpen(true)}
          title="Générer une icône par IA"
          aria-label={`Générer une icône par IA pour ${skillName || 'la compétence'}`}
          className="w-16 inline-flex items-center justify-center gap-1 rounded border border-purple-500/35 bg-purple-950/35 px-1.5 py-0.5 text-[10px] font-medium text-purple-200 hover:border-purple-400/70 hover:bg-purple-900/45 transition-colors"
        >
          <Sparkles className="w-2.5 h-2.5 text-purple-300 shrink-0" />
          <span>IA</span>
        </button>
      )}

      {!onErrorChange && internalError && (
        <p
          role="alert"
          className="w-16 text-[10px] leading-tight text-rose-400 break-words"
        >
          {internalError}
        </p>
      )}

      {import.meta.env.DEV &&
        LazyAiIconModal &&
        localCapabilities?.available &&
        isAiModalOpen && (
          <Suspense fallback={null}>
            <LazyAiIconModal
              isOpen={isAiModalOpen}
              onClose={() => setIsAiModalOpen(false)}
              skillName={skillName}
              skillDescription={skillDescription}
              sheetTheme={sheetTheme}
              localCapabilities={localCapabilities}
              onApplyIcon={(iconDataUrl) => {
                reportError(null);
                onChange(iconDataUrl);
              }}
            />
          </Suspense>
        )}
    </div>
  );
}
