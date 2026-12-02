import type { LayoutDensity, StatItem } from '../../types/sheet';

export interface StatsBlockProps {
  title: string;
  stats: StatItem[];
  density: LayoutDensity;
  columns?: 1 | 2 | 'auto';
  align?: 'left' | 'center';
  textTone?: 'dark' | 'light';
  className?: string;
}

const STATS_DENSITY_TOKENS: Record<
  LayoutDensity,
  {
    titleClass: string;
    itemClass: string;
    rowGapClass: string;
    colGapClass: string;
    titleMarginClass: string;
  }
> = {
  comfortable: {
    titleClass: 'text-[26px] leading-[1.1]',
    itemClass: 'text-[14.5px] leading-[1.42]',
    rowGapClass: 'space-y-1',
    colGapClass: 'gap-x-10',
    titleMarginClass: 'mb-2.5',
  },
  compact: {
    titleClass: 'text-[23px] leading-[1.1]',
    itemClass: 'text-[13.5px] leading-[1.36]',
    rowGapClass: 'space-y-0.5',
    colGapClass: 'gap-x-8',
    titleMarginClass: 'mb-2',
  },
  'ultra-compact': {
    titleClass: 'text-[20px] leading-[1.1]',
    itemClass: 'text-[12px] leading-[1.3]',
    rowGapClass: 'space-y-0.5',
    colGapClass: 'gap-x-9',
    titleMarginClass: 'mb-1.5',
  },
};

export function StatsBlock({
  title,
  stats,
  density,
  columns = 'auto',
  align = 'left',
  textTone = 'dark',
  className = '',
}: StatsBlockProps) {
  if (stats.length === 0) {
    return null;
  }

  const tokens = STATS_DENSITY_TOKENS[density];
  const resolvedColumns: 1 | 2 =
    columns === 'auto' ? (stats.length >= 5 ? 2 : 1) : columns;

  const titleColorClass =
    textTone === 'light' ? 'text-parchment-100' : 'text-[#120d09]';
  const itemColorClass =
    textTone === 'light' ? 'text-parchment-200' : 'text-[#1d150f]';

  const normalizedTitle = title.trim().replace(/\s+:$/, '\u00A0:');
  const displayTitle = normalizedTitle.endsWith(':')
    ? normalizedTitle
    : `${normalizedTitle}\u00A0:`;

  // Découpe en 2 colonnes verticales naturelles (comme sur les fiches multi-colonnes)
  const splitIndex = Math.ceil(stats.length / 2);
  const firstColumn =
    resolvedColumns === 2 ? stats.slice(0, splitIndex) : stats;
  const secondColumn = resolvedColumns === 2 ? stats.slice(splitIndex) : [];

  return (
    <section
      className={[
        align === 'center' ? 'flex flex-col items-center' : 'flex flex-col items-start',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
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
          className={[
            tokens.rowGapClass,
            align === 'center' ? 'text-center' : 'text-left',
          ].join(' ')}
        >
          {firstColumn.map((stat) => (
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
        <div
          className={[
            'grid grid-cols-2 items-start',
            tokens.colGapClass,
          ].join(' ')}
        >
          <dl className={[tokens.rowGapClass, 'text-left'].join(' ')}>
            {firstColumn.map((stat) => (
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

          <dl className={[tokens.rowGapClass, 'text-left'].join(' ')}>
            {secondColumn.map((stat) => (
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
        </div>
      )}
    </section>
  );
}
