import type { CSSProperties } from 'react';
import { RotateCcw } from 'lucide-react';
import { useSheetStore } from '../../store/useSheetStore';
import {
  FONT_SCALE_STEP,
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  type LayoutDensity,
  type Skill,
} from '../../types/sheet';
import { useCanvasInteraction } from './CanvasInteractionContext';

export type SkillCardVariant = 'grimoire' | 'scroll' | 'neutral';

export interface SkillCardProps {
  skill: Skill;
  density: LayoutDensity;
  sectionId?: string;
  sheetFontScale?: number;
  sheetTitleFontScale?: number;
  sheetDescFontScale?: number;
  sectionFontScale?: number;
  sectionTitleFontScale?: number;
  sectionDescFontScale?: number;
  variant?: SkillCardVariant;
  textTone?: 'dark' | 'light';
  className?: string;
  style?: CSSProperties;
}

interface DensityNumericTokens {
  iconSizeClass: string;
  featuredIconSizeClass: string;
  gapClass: string;
  featuredGapClass: string;
  titlePx: number;
  featuredTitlePx: number;
  titleLineHeight: number;
  featuredTitleLineHeight: number;
  descPx: number;
  featuredDescPx: number;
  descLineHeight: number;
  featuredDescLineHeight: number;
  featuredPaddingClass: string;
}

const DENSITY_TOKENS: Record<LayoutDensity, DensityNumericTokens> = {
  comfortable: {
    iconSizeClass: 'w-14 h-14',
    featuredIconSizeClass: 'w-[74px] h-[74px]',
    gapClass: 'gap-2.5',
    featuredGapClass: 'gap-3.5',
    titlePx: 14.5,
    featuredTitlePx: 27,
    titleLineHeight: 1.18,
    featuredTitleLineHeight: 1.1,
    descPx: 11.5,
    featuredDescPx: 13.5,
    descLineHeight: 1.35,
    featuredDescLineHeight: 1.35,
    featuredPaddingClass: 'py-2 my-1',
  },
  compact: {
    iconSizeClass: 'w-12 h-12',
    featuredIconSizeClass: 'w-16 h-16',
    gapClass: 'gap-2',
    featuredGapClass: 'gap-3',
    titlePx: 13,
    featuredTitlePx: 24,
    titleLineHeight: 1.16,
    featuredTitleLineHeight: 1.1,
    descPx: 10.5,
    featuredDescPx: 12.5,
    descLineHeight: 1.28,
    featuredDescLineHeight: 1.32,
    featuredPaddingClass: 'py-1.5 my-0.5',
  },
  'ultra-compact': {
    iconSizeClass: 'w-10 h-10',
    featuredIconSizeClass: 'w-14 h-14',
    gapClass: 'gap-1.5',
    featuredGapClass: 'gap-2.5',
    titlePx: 11.5,
    featuredTitlePx: 20,
    titleLineHeight: 1.15,
    featuredTitleLineHeight: 1.1,
    descPx: 9.5,
    featuredDescPx: 11.5,
    descLineHeight: 1.24,
    featuredDescLineHeight: 1.26,
    featuredPaddingClass: 'py-1 my-0.5',
  },
};

export function getSkillIconFrameOuterStyle(
  variant: SkillCardVariant,
  isFeatured: boolean
): CSSProperties {
  if (variant === 'scroll') {
    return {
      background:
        'linear-gradient(145deg, #dec690 0%, #b39259 42%, #7d6134 100%)',
      border: '1px solid #594322',
      boxShadow: isFeatured
        ? '0 3px 6px rgba(34, 24, 10, 0.38), inset 0 1px 0 rgba(255, 249, 227, 0.55)'
        : '0 1.5px 3px rgba(34, 24, 10, 0.3), inset 0 1px 0 rgba(255, 249, 227, 0.5)',
    };
  }

  return {
    background: isFeatured
      ? 'linear-gradient(145deg, #8f7b5b 0%, #524538 38%, #28211c 72%, #6e5d46 100%)'
      : 'linear-gradient(145deg, #74695d 0%, #423a33 38%, #211c18 74%, #574e44 100%)',
    border: '1px solid #14100d',
    boxShadow: isFeatured
      ? '0 3px 8px rgba(14, 9, 4, 0.62), inset 0 1px 0 rgba(255, 244, 218, 0.35), inset 0 -1px 0 rgba(0, 0, 0, 0.72)'
      : '0 2px 5px rgba(14, 9, 4, 0.55), inset 0 1px 0 rgba(255, 245, 225, 0.28), inset 0 -1px 0 rgba(0, 0, 0, 0.68)',
  };
}

export function getSkillIconFrameInnerStyle(
  variant: SkillCardVariant
): CSSProperties {
  if (variant === 'scroll') {
    return {
      background:
        'radial-gradient(circle at 35% 30%, #f5efe2 0%, #e4dac5 100%)',
      border: '1px solid rgba(94, 71, 38, 0.65)',
      boxShadow: 'inset 0 1px 3px rgba(64, 46, 20, 0.28)',
    };
  }

  return {
    background: 'radial-gradient(circle at 35% 30%, #332922 0%, #17120e 100%)',
    border: '1px solid #0d0a08',
    boxShadow: 'inset 0 2px 5px rgba(0, 0, 0, 0.78)',
  };
}

function PlaceholderEmblem({
  variant,
  isFeatured,
}: {
  variant: SkillCardVariant;
  isFeatured: boolean;
}) {
  const strokeColor =
    variant === 'scroll'
      ? isFeatured
        ? '#7d5b24'
        : '#8b7350'
      : isFeatured
        ? '#c9a66b'
        : '#9a8462';

  return (
    <div className="w-full h-full flex items-center justify-center select-none">
      <svg
        viewBox="0 0 40 40"
        className="w-[62%] h-[62%] opacity-75"
        fill="none"
        aria-hidden="true"
      >
        <rect
          x="7"
          y="7"
          width="26"
          height="26"
          transform="rotate(45 20 20)"
          stroke={strokeColor}
          strokeWidth="1.25"
          strokeOpacity="0.65"
        />
        <path
          d="M20 7.5L22.8 17.2L32.5 20L22.8 22.8L20 32.5L17.2 22.8L7.5 20L17.2 17.2L20 7.5Z"
          fill={strokeColor}
          fillOpacity={isFeatured ? '0.45' : '0.3'}
          stroke={strokeColor}
          strokeWidth="1.15"
        />
        <circle cx="20" cy="20" r="2.2" fill={strokeColor} fillOpacity="0.85" />
      </svg>
    </div>
  );
}

export function SkillCard({
  skill,
  density,
  sectionId,
  sheetFontScale,
  sheetTitleFontScale,
  sheetDescFontScale,
  sectionFontScale,
  sectionTitleFontScale,
  sectionDescFontScale,
  variant = 'grimoire',
  textTone = 'dark',
  className = '',
  style,
}: SkillCardProps) {
  const stepSkillTitleFontScale = useSheetStore(
    (state) => state.stepSkillTitleFontScale
  );
  const setSkillTitleFontScale = useSheetStore(
    (state) => state.setSkillTitleFontScale
  );
  const stepSkillDescFontScale = useSheetStore(
    (state) => state.stepSkillDescFontScale
  );
  const setSkillDescFontScale = useSheetStore(
    (state) => state.setSkillDescFontScale
  );
  const { readOnly, onSelectSkill } = useCanvasInteraction();
  const isReadOnly = Boolean(readOnly);
  const isInteractive = Boolean(!isReadOnly && sectionId && onSelectSkill);

  const tokens = DENSITY_TOKENS[density];
  const isFeatured = Boolean(skill.isFeatured);

  // Deux cascades indépendantes : Global × Section × Compétence (avec fallback rétrocompatible)
  const resolvedSheetTitle = sheetTitleFontScale ?? sheetFontScale ?? 1;
  const resolvedSheetDesc = sheetDescFontScale ?? sheetFontScale ?? 1;
  const resolvedSectionTitle = sectionTitleFontScale ?? sectionFontScale ?? 1;
  const resolvedSectionDesc = sectionDescFontScale ?? sectionFontScale ?? 1;
  const localTitleScale = skill.titleFontScale ?? skill.fontScale ?? 1;
  const localDescScale = skill.descFontScale ?? skill.fontScale ?? 1;

  const rawTitleScale =
    resolvedSheetTitle * resolvedSectionTitle * localTitleScale;
  const rawDescScale =
    resolvedSheetDesc * resolvedSectionDesc * localDescScale;

  const effectiveTitleScale = Math.max(0.5, Math.min(2.2, rawTitleScale));
  const effectiveDescScale = Math.max(0.5, Math.min(2.2, rawDescScale));

  const computedTitlePx =
    Math.round(
      (isFeatured ? tokens.featuredTitlePx : tokens.titlePx) *
        effectiveTitleScale *
        10
    ) / 10;
  const computedDescPx =
    Math.round(
      (isFeatured ? tokens.featuredDescPx : tokens.descPx) *
        effectiveDescScale *
        10
    ) / 10;

  const titleColorClass =
    textTone === 'light' ? 'text-parchment-100' : 'text-[#140f0b]';
  const descColorClass =
    textTone === 'light' ? 'text-parchment-200/90' : 'text-[#241c15]';

  const localTitlePercent = Math.round(localTitleScale * 100);
  const localDescPercent = Math.round(localDescScale * 100);
  const effectiveTitlePercent = Math.round(effectiveTitleScale * 100);
  const effectiveDescPercent = Math.round(effectiveDescScale * 100);
  const hasLocalTitleOverride = localTitlePercent !== 100;
  const hasLocalDescOverride = localDescPercent !== 100;

  return (
    <article
      style={style}
      data-skill-id={skill.id}
      data-section-id={sectionId}
      onClick={
        isInteractive && sectionId && onSelectSkill
          ? () => onSelectSkill(sectionId, skill.id)
          : undefined
      }
      title={
        isInteractive
          ? `Cliquer pour éditer « ${skill.name || 'cette compétence'} »`
          : undefined
      }
      className={[
        'relative group/skill grid grid-cols-[auto_minmax(0,1fr)] items-start rounded-[4px]',
        isInteractive ? 'cursor-pointer' : '',
        isFeatured ? tokens.featuredGapClass : tokens.gapClass,
        isFeatured ? tokens.featuredPaddingClass : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Léger contour de survol cliquable — strictement exclu de l'export PNG */}
      {isInteractive && (
        <div
          data-export-ignore="true"
          aria-hidden="true"
          className={[
            'pointer-events-none absolute -inset-1 rounded-[6px] opacity-0 transition-opacity duration-150',
            'group-hover/skill:opacity-100',
            textTone === 'light'
              ? 'ring-1 ring-amber-300/45 bg-amber-200/[0.06]'
              : 'ring-1 ring-amber-700/40 bg-amber-600/[0.06]',
          ].join(' ')}
        />
      )}

      {/* Mini-pilule flottante d'édition rapide au survol (Titre + Texte) — exclue en lecture seule et de l'export PNG */}
      {!isReadOnly && sectionId && (
        <div
          data-export-ignore="true"
          role="group"
          aria-label={`Taille de police de ${skill.name}`}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className={[
            'absolute -top-3 right-0 z-30 flex flex-col gap-0.5 rounded-md',
            'border border-slate-700/90 bg-slate-950/95 px-1.5 py-1 shadow-xl',
            'opacity-0 pointer-events-none transition-opacity duration-150',
            'group-hover/skill:opacity-100 group-hover/skill:pointer-events-auto',
            'focus-within:opacity-100 focus-within:pointer-events-auto',
          ].join(' ')}
        >
          {/* Ligne Titre (Cinzel) */}
          <div className="flex items-center justify-end gap-0.5">
            <span className="text-[9px] font-sans uppercase tracking-wider text-amber-300/80 pr-0.5 select-none">
              Titre
            </span>
            <button
              type="button"
              disabled={localTitleScale <= MIN_FONT_SCALE + 0.001}
              onClick={(e) => {
                e.stopPropagation();
                stepSkillTitleFontScale(sectionId, skill.id, -FONT_SCALE_STEP);
              }}
              title="Réduire la taille du titre (-5 %)"
              aria-label={`Réduire le titre de ${skill.name}`}
              className="px-1 py-0.5 text-[10px] font-sans font-semibold text-slate-200 rounded hover:bg-slate-800 hover:text-amber-200 disabled:opacity-30 disabled:pointer-events-none transition-colors leading-none"
            >
              T-
            </button>
            <span
              title={`Titre effectif : ${effectiveTitlePercent} % (carte : ${localTitlePercent} %)`}
              className={[
                'min-w-[30px] text-center text-[10px] font-mono tabular-nums leading-none',
                hasLocalTitleOverride
                  ? 'text-amber-300 font-semibold'
                  : 'text-slate-400',
              ].join(' ')}
            >
              {effectiveTitlePercent}%
            </span>
            <button
              type="button"
              disabled={localTitleScale >= MAX_FONT_SCALE - 0.001}
              onClick={(e) => {
                e.stopPropagation();
                stepSkillTitleFontScale(sectionId, skill.id, FONT_SCALE_STEP);
              }}
              title="Agrandir la taille du titre (+5 %)"
              aria-label={`Agrandir le titre de ${skill.name}`}
              className="px-1 py-0.5 text-[10px] font-sans font-semibold text-slate-200 rounded hover:bg-slate-800 hover:text-amber-200 disabled:opacity-30 disabled:pointer-events-none transition-colors leading-none"
            >
              T+
            </button>
            {hasLocalTitleOverride && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSkillTitleFontScale(sectionId, skill.id, undefined);
                }}
                title="Réinitialiser la taille du titre à 100 %"
                aria-label={`Réinitialiser le titre de ${skill.name}`}
                className="p-0.5 rounded text-slate-400 hover:text-amber-200 hover:bg-slate-800 transition-colors"
              >
                <RotateCcw className="w-2.5 h-2.5" />
              </button>
            )}
          </div>

          {/* Ligne Texte (Inter) */}
          <div className="flex items-center justify-end gap-0.5 border-t border-slate-800/80 pt-0.5">
            <span className="text-[9px] font-sans uppercase tracking-wider text-slate-400 pr-0.5 select-none">
              Texte
            </span>
            <button
              type="button"
              disabled={localDescScale <= MIN_FONT_SCALE + 0.001}
              onClick={(e) => {
                e.stopPropagation();
                stepSkillDescFontScale(sectionId, skill.id, -FONT_SCALE_STEP);
              }}
              title="Réduire la taille de la description (-5 %)"
              aria-label={`Réduire la description de ${skill.name}`}
              className="px-1 py-0.5 text-[10px] font-sans font-semibold text-slate-200 rounded hover:bg-slate-800 hover:text-amber-200 disabled:opacity-30 disabled:pointer-events-none transition-colors leading-none"
            >
              A-
            </button>
            <span
              title={`Description effective : ${effectiveDescPercent} % (carte : ${localDescPercent} %)`}
              className={[
                'min-w-[30px] text-center text-[10px] font-mono tabular-nums leading-none',
                hasLocalDescOverride
                  ? 'text-amber-300 font-semibold'
                  : 'text-slate-400',
              ].join(' ')}
            >
              {effectiveDescPercent}%
            </span>
            <button
              type="button"
              disabled={localDescScale >= MAX_FONT_SCALE - 0.001}
              onClick={(e) => {
                e.stopPropagation();
                stepSkillDescFontScale(sectionId, skill.id, FONT_SCALE_STEP);
              }}
              title="Agrandir la taille de la description (+5 %)"
              aria-label={`Agrandir la description de ${skill.name}`}
              className="px-1 py-0.5 text-[10px] font-sans font-semibold text-slate-200 rounded hover:bg-slate-800 hover:text-amber-200 disabled:opacity-30 disabled:pointer-events-none transition-colors leading-none"
            >
              A+
            </button>
            {hasLocalDescOverride && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSkillDescFontScale(sectionId, skill.id, undefined);
                }}
                title="Réinitialiser la taille de la description à 100 %"
                aria-label={`Réinitialiser la description de ${skill.name}`}
                className="p-0.5 rounded text-slate-400 hover:text-amber-200 hover:bg-slate-800 transition-colors"
              >
                <RotateCcw className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Cadre carré métallique / biseauté */}
      <div
        className={[
          'shrink-0 p-[3px] rounded-[4px] self-start',
          isFeatured ? tokens.featuredIconSizeClass : tokens.iconSizeClass,
        ].join(' ')}
        style={getSkillIconFrameOuterStyle(variant, isFeatured)}
      >
        <div
          className="w-full h-full rounded-[2px] overflow-hidden"
          style={getSkillIconFrameInnerStyle(variant)}
        >
          {skill.iconDataUrl ? (
            <img
              src={skill.iconDataUrl}
              alt={skill.name}
              className="w-full h-full object-cover object-center block"
              draggable={false}
            />
          ) : (
            <PlaceholderEmblem variant={variant} isFeatured={isFeatured} />
          )}
        </div>
      </div>

      {/* Bloc titre + description strictement aligné en haut */}
      <div className="min-w-0 flex flex-col justify-start">
        <h3
          className={[
            'font-display font-small-caps font-semibold tracking-[0.02em] break-words',
            titleColorClass,
          ].join(' ')}
          style={{
            fontSize: `${computedTitlePx}px`,
            lineHeight: isFeatured
              ? tokens.featuredTitleLineHeight
              : tokens.titleLineHeight,
          }}
        >
          {skill.name || 'Compétence sans titre'}
        </h3>

        {skill.description.trim().length > 0 && (
          <p
            className={[
              'font-sans whitespace-pre-line break-words',
              isFeatured ? 'mt-1' : 'mt-0.5',
              descColorClass,
            ].join(' ')}
            style={{
              fontSize: `${computedDescPx}px`,
              lineHeight: isFeatured
                ? tokens.featuredDescLineHeight
                : tokens.descLineHeight,
            }}
          >
            {skill.description}
          </p>
        )}
      </div>
    </article>
  );
}
