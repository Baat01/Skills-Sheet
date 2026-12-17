import type { CSSProperties } from 'react';
import type { LayoutDensity, OrphanAlign, StatItem } from '../../types/sheet';
import { useCanvasInteraction } from './CanvasInteractionContext';

export interface StatsBlockProps {
  title: string;
  stats: StatItem[];
  density: LayoutDensity;
  columns?: 1 | 2 | 'auto';
  align?: 'left' | 'center';
  orphanAlign?: OrphanAlign;
  textTone?: 'dark' | 'light';
  className?: string;
}

const STATS_DENSITY_TOKENS: Record<
  LayoutDensity,
  {
    titleClass: string;
    itemClass: string;
    rowGapPx: number;
    colGapPx: number;
    containerWidthClass: string;
    titleMarginClass: string;
  }
> = {
  comfortable: {
    titleClass: 'text-[26px] leading-[1.1]',
    itemClass: 'text-[14.5px] leading-[1.42]',
    rowGapPx: 6,
    colGapPx: 32,
    containerWidthClass: 'w-[500px]',
    titleMarginClass: 'mb-2.5',
  },
  compact: {
    titleClass: 'text-[23px] leading-[1.1]',
    itemClass: 'text-[13.5px] leading-[1.36]',
    rowGapPx: 4,
    colGapPx: 28,
    containerWidthClass: 'w-[480px]',
    titleMarginClass: 'mb-2',
  },
  'ultra-compact': {
    titleClass: 'text-[20px] leading-[1.1]',
    itemClass: 'text-[12px] leading-[1.3]',
    rowGapPx: 4,
    colGapPx: 28,
    containerWidthClass: 'w-[460px]',
    titleMarginClass: 'mb-1.5',
  },
};

export function StatsBlock({
  title,
  stats,
  density,
  columns = 'auto',
  align = 'left',
  orphanAlign = 'center',
  textTone = 'dark',
  className = '',
}: StatsBlockProps) {
  const { readOnly, onSelectStats } = useCanvasInteraction();
  const isInteractive = Boolean(!readOnly && onSelectStats);

  if (stats.length === 0) {
    return null;
  }

  const tokens = STATS_DENSITY_TOKENS[density];
  const resolvedColumns: 1 | 2 =
    columns === 'auto' ? (stats.length >= 4 ? 2 : 1) : columns;

  const titleColorClass =
    textTone === 'light' ? 'text-parchment-100' : 'text-[#120d09]';
  const itemColorClass =
    textTone === 'light' ? 'text-parchment-200' : 'text-[#1d150f]';

  const normalizedTitle = title.trim().replace(/\s+:$/, '\u00A0:');
  const displayTitle = normalizedTitle.endsWith(':')
    ? normalizedTitle
    : `${normalizedTitle}\u00A0:`;

  const twoColContainerStyle: CSSProperties = {
    columnGap: `${tokens.colGapPx}px`,
    rowGap: `${tokens.rowGapPx}px`,
    ['--stats-gap' as string]: `${tokens.colGapPx}px`,
  };

  const twoColItemStyle: CSSProperties = {
    width: 'calc((100% - var(--stats-gap)) / 2)',
    flexGrow: 0,
    flexShrink: 0,
  };

  return (
    <section
      onClick={isInteractive && onSelectStats ? () => onSelectStats() : undefined}
      title={isInteractive ? 'Cliquer pour éditer les statistiques' : undefined}
      className={[
        'relative group/stats w-full flex flex-col rounded-[6px]',
        isInteractive ? 'cursor-pointer' : '',
        align === 'center' ? 'items-center' : 'items-start',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {isInteractive && (
        <div
          data-export-ignore="true"
          aria-hidden="true"
          className={[
            'pointer-events-none absolute -inset-1.5 rounded-[6px] opacity-0 transition-opacity duration-150',
            'group-hover/stats:opacity-100',
            textTone === 'light'
              ? 'ring-1 ring-amber-300/45 bg-amber-200/[0.05]'
              : 'ring-1 ring-amber-700/40 bg-amber-600/[0.05]',
          ].join(' ')}
        />
      )}
      <h2
        className={[
          'font-display font-small-caps font-semibold tracking-[0.04em] whitespace-nowrap',
          tokens.titleClass,
          tokens.titleMarginClass,
          titleColorClass,
        ].join(' ')}
      >
        {displayTitle}
      </h2>

      {resolvedColumns === 1 ? (
        <dl
          className={align === 'center' ? 'text-center' : 'text-left'}
          style={{
            display: 'flex',
            flexDirection: 'column',
            rowGap: `${tokens.rowGapPx}px`,
          }}
        >
          {stats.map((stat) => (
            <div
              key={stat.id}
              className={[
                'font-display font-small-caps font-semibold tracking-[0.03em] whitespace-nowrap',
                tokens.itemClass,
                itemColorClass,
              ].join(' ')}
            >
              <dt className="inline">{stat.label}</dt>
              <span className="mx-1">:</span>
              <dd className="inline font-bold">{stat.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        /* Flexbox en 2 colonnes : la stat orpheline s'aligne au centre ou à gauche selon orphanAlign */
        <dl
          className={[
            tokens.containerWidthClass,
            'max-w-full flex flex-wrap items-start',
            orphanAlign === 'left' ? 'justify-start' : 'justify-center',
          ].join(' ')}
          style={twoColContainerStyle}
        >
          {stats.map((stat) => (
            <div
              key={stat.id}
              style={twoColItemStyle}
              className={[
                'font-display font-small-caps font-semibold tracking-[0.03em] whitespace-nowrap text-center',
                tokens.itemClass,
                itemColorClass,
              ].join(' ')}
            >
              <dt className="inline">{stat.label}</dt>
              <span className="mx-1">:</span>
              <dd className="inline font-bold">{stat.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
