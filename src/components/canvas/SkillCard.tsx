import type { CSSProperties } from 'react';
import type { LayoutDensity, Skill } from '../../types/sheet';

export type SkillCardVariant = 'grimoire' | 'scroll' | 'neutral';

export interface SkillCardProps {
  skill: Skill;
  density: LayoutDensity;
  variant?: SkillCardVariant;
  textTone?: 'dark' | 'light';
}

interface DensityStyleTokens {
  iconSizeClass: string;
  featuredIconSizeClass: string;
  gapClass: string;
  featuredGapClass: string;
  titleClass: string;
  featuredTitleClass: string;
  descClass: string;
  featuredDescClass: string;
  featuredPaddingClass: string;
}

const DENSITY_TOKENS: Record<LayoutDensity, DensityStyleTokens> = {
  comfortable: {
    iconSizeClass: 'w-14 h-14',
    featuredIconSizeClass: 'w-[74px] h-[74px]',
    gapClass: 'gap-2.5',
    featuredGapClass: 'gap-3.5',
    titleClass: 'text-[14.5px] leading-[1.18]',
    featuredTitleClass: 'text-[27px] leading-[1.08]',
    descClass: 'text-[11.5px] leading-[1.35]',
    featuredDescClass: 'text-[13.5px] leading-[1.35]',
    featuredPaddingClass: 'py-2 my-1',
  },
  compact: {
    iconSizeClass: 'w-12 h-12',
    featuredIconSizeClass: 'w-16 h-16',
    gapClass: 'gap-2',
    featuredGapClass: 'gap-3',
    titleClass: 'text-[13px] leading-[1.15]',
    featuredTitleClass: 'text-[24px] leading-[1.08]',
    descClass: 'text-[10.5px] leading-[1.27]',
    featuredDescClass: 'text-[12.5px] leading-[1.3]',
    featuredPaddingClass: 'py-1.5 my-0.5',
  },
  'ultra-compact': {
    iconSizeClass: 'w-10 h-10',
    featuredIconSizeClass: 'w-14 h-14',
    gapClass: 'gap-1.5',
    featuredGapClass: 'gap-2.5',
    titleClass: 'text-[11.5px] leading-[1.12]',
    featuredTitleClass: 'text-[20px] leading-[1.08]',
    descClass: 'text-[9.5px] leading-[1.22]',
    featuredDescClass: 'text-[11.5px] leading-[1.25]',
    featuredPaddingClass: 'py-1 my-0.5',
  },
};

function getFrameOuterStyle(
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

function getFrameInnerStyle(variant: SkillCardVariant): CSSProperties {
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
  variant = 'grimoire',
  textTone = 'dark',
}: SkillCardProps) {
  const tokens = DENSITY_TOKENS[density];
  const isFeatured = Boolean(skill.isFeatured);

  const titleColorClass =
    textTone === 'light' ? 'text-parchment-100' : 'text-[#140f0b]';
  const descColorClass =
    textTone === 'light' ? 'text-parchment-200/90' : 'text-[#241c15]';

  return (
    <article
      className={[
        'grid grid-cols-[auto_minmax(0,1fr)] items-start',
        isFeatured ? 'col-span-full' : '',
        isFeatured ? tokens.featuredGapClass : tokens.gapClass,
        isFeatured ? tokens.featuredPaddingClass : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Cadre carré métallique / biseauté */}
      <div
        className={[
          'shrink-0 p-[3px] rounded-[4px] self-start',
          isFeatured ? tokens.featuredIconSizeClass : tokens.iconSizeClass,
        ].join(' ')}
        style={getFrameOuterStyle(variant, isFeatured)}
      >
        <div
          className="w-full h-full rounded-[2px] overflow-hidden"
          style={getFrameInnerStyle(variant)}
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
            isFeatured ? tokens.featuredTitleClass : tokens.titleClass,
            titleColorClass,
          ].join(' ')}
        >
          {skill.name || 'Compétence sans titre'}
        </h3>

        {skill.description.trim().length > 0 && (
          <p
            className={[
              'font-sans whitespace-pre-line break-words',
              isFeatured ? 'mt-1' : 'mt-0.5',
              isFeatured ? tokens.featuredDescClass : tokens.descClass,
              descColorClass,
            ].join(' ')}
          >
            {skill.description}
          </p>
        )}
      </div>
    </article>
  );
}
