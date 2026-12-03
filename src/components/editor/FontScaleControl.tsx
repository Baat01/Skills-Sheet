import { RotateCcw } from 'lucide-react';
import {
  FONT_SCALE_STEP,
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  clampFontScale,
} from '../../types/sheet';

export interface FontScaleControlProps {
  value: number | undefined;
  onChange: (nextScale: number | undefined) => void;
  label?: string;
  prefix?: 'T' | 'A';
  compact?: boolean;
}

export function FontScaleControl({
  value,
  onChange,
  label = 'Taille de police',
  prefix = 'A',
  compact = false,
}: FontScaleControlProps) {
  const current = value ?? 1;
  const percent = Math.round(current * 100);
  const isModified = percent !== 100;
  const isAtMin = current <= MIN_FONT_SCALE + 0.001;
  const isAtMax = current >= MAX_FONT_SCALE - 0.001;

  const handleStep = (delta: number) => {
    const next = clampFontScale(current + delta);
    onChange(Math.abs(next - 1) < 0.001 ? undefined : next);
  };

  return (
    <div
      role="group"
      aria-label={label}
      className={[
        'inline-flex items-center rounded border border-slate-800 bg-slate-950/90',
        compact ? 'p-0.5 gap-0.5' : 'p-0.5 gap-1',
      ].join(' ')}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleStep(-FONT_SCALE_STEP);
        }}
        disabled={isAtMin}
        title={`Réduire ${label.toLowerCase()} (-5 %)`}
        aria-label={`Réduire ${label}`}
        className={[
          'rounded font-semibold text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors',
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]',
        ].join(' ')}
      >
        {prefix}-
      </button>

      <span
        className={[
          'font-mono text-center select-none tabular-nums',
          compact ? 'text-[10px] min-w-[32px]' : 'text-[11px] min-w-[38px]',
          isModified ? 'text-amber-300 font-semibold' : 'text-slate-400',
        ].join(' ')}
      >
        {percent}%
      </span>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleStep(FONT_SCALE_STEP);
        }}
        disabled={isAtMax}
        title={`Agrandir ${label.toLowerCase()} (+5 %)`}
        aria-label={`Agrandir ${label}`}
        className={[
          'rounded font-semibold text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors',
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]',
        ].join(' ')}
      >
        {prefix}+
      </button>

      {isModified && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChange(undefined);
          }}
          title="Réinitialiser à 100 %"
          aria-label={`Réinitialiser ${label}`}
          className="p-1 rounded text-slate-400 hover:text-amber-200 hover:bg-slate-800 transition-colors"
        >
          <RotateCcw className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
        </button>
      )}
    </div>
  );
}
