import { useId, type CSSProperties } from 'react';
import { SkillCard } from '../components/canvas/SkillCard';
import { StatsBlock } from '../components/canvas/StatsBlock';
import type { CharacterSheet, Section } from '../types/sheet';
import {
  SECTION_DENSITY_CLASSES,
  distributeSheetByPages,
  getSkillFlexContainerStyle,
  getSkillFlexItemStyle,
  resolveOrphanJustifyClass,
} from './layoutHelpers';

export interface ScrollThemeProps {
  sheet: CharacterSheet;
  pageIndex?: number;
  mobileFluid?: boolean;
}

function sanitizeSvgId(rawId: string): string {
  return rawId.replace(/[^a-zA-Z0-9_-]/g, '');
}

function LeftParchmentCylinder() {
  const uid = sanitizeSvgId(useId());
  const topRimId = `scroll-top-rim-${uid}`;
  const topFaceId = `scroll-top-face-${uid}`;
  const botCapId = `scroll-bot-cap-${uid}`;
  const botShadeId = `scroll-bot-shade-${uid}`;

  return (
    <div className="w-[108px] shrink-0 relative z-20 flex flex-col">
      {/* Sommet enroulé en spirale 3D */}
      <div className="h-[46px] shrink-0 relative z-10 -mb-[14px]">
        <svg
          viewBox="0 0 108 46"
          className="w-full h-full block"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={topRimId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#7c5e1a" />
              <stop offset="14%" stopColor="#b79030" />
              <stop offset="32%" stopColor="#e5cd6f" />
              <stop offset="47%" stopColor="#f6ebaa" />
              <stop offset="66%" stopColor="#dfc363" />
              <stop offset="86%" stopColor="#ad872b" />
              <stop offset="100%" stopColor="#684e14" />
            </linearGradient>
            <radialGradient id={topFaceId} cx="46%" cy="46%" r="54%">
              <stop offset="0%" stopColor="#f3ebd2" />
              <stop offset="55%" stopColor="#ded2ab" />
              <stop offset="85%" stopColor="#b99e5b" />
              <stop offset="100%" stopColor="#846a2c" />
            </radialGradient>
          </defs>
          {/* Base cylindrique haute */}
          <path
            d="M2 24 C2 36, 106 36, 106 24 L106 46 L2 46 Z"
            fill={`url(#${topRimId})`}
          />
          {/* Ellipse supérieure du papier enroulé */}
          <ellipse
            cx="54"
            cy="22"
            rx="52"
            ry="19"
            fill={`url(#${topFaceId})`}
            stroke="#73591f"
            strokeWidth="1.2"
          />
          {/* Anneaux concentriques du rouleau */}
          <ellipse
            cx="54"
            cy="22"
            rx="44"
            ry="15.5"
            fill="none"
            stroke="#8e7438"
            strokeWidth="0.9"
            strokeOpacity="0.65"
          />
          <ellipse
            cx="54"
            cy="22"
            rx="36"
            ry="12.2"
            fill="none"
            stroke="#8e7438"
            strokeWidth="0.85"
            strokeOpacity="0.6"
          />
          <ellipse
            cx="54"
            cy="22"
            rx="28"
            ry="9.2"
            fill="none"
            stroke="#78602c"
            strokeWidth="0.85"
            strokeOpacity="0.6"
          />
          {/* Cœur creux sombre */}
          <ellipse
            cx="54"
            cy="21.5"
            rx="21"
            ry="6.8"
            fill="#17130d"
            stroke="#4a3a1a"
            strokeWidth="1"
          />
          <ellipse
            cx="54"
            cy="20.5"
            rx="16"
            ry="4.2"
            fill="#0b0906"
          />
        </svg>
      </div>

      {/* Fût cylindrique doré extensible à l'infini en hauteur */}
      <div
        className="flex-1 w-[104px] mx-auto relative"
        style={{
          background:
            'linear-gradient(90deg, #7c5e1a 0%, #b79030 14%, #e5cd6f 32%, #f6ebaa 47%, #dfc363 66%, #ad872b 86%, #684e14 100%)',
          boxShadow:
            '6px 0 18px rgba(0, 0, 0, 0.45), inset 0 26px 24px -12px rgba(72, 48, 12, 0.4)',
        }}
      >
        {/* Bande dorée supérieure du cylindre */}
        <div
          className="h-[18px] w-full mt-[14px]"
          style={{
            background:
              'linear-gradient(90deg, rgba(112, 80, 16, 0.5) 0%, rgba(214, 173, 56, 0.3) 45%, rgba(92, 62, 12, 0.6) 100%)',
            borderBottom: '1px solid rgba(94, 65, 16, 0.4)',
          }}
        />
      </div>

      {/* Base arrondie inférieure du cylindre (même dégradé horizontal + ombrage vertical continu) */}
      <div className="h-[34px] shrink-0 relative z-10 -mt-[2px]">
        <svg
          viewBox="0 0 108 34"
          className="w-full h-full block"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={botCapId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#7c5e1a" />
              <stop offset="14%" stopColor="#b79030" />
              <stop offset="32%" stopColor="#e5cd6f" />
              <stop offset="47%" stopColor="#f6ebaa" />
              <stop offset="66%" stopColor="#dfc363" />
              <stop offset="86%" stopColor="#ad872b" />
              <stop offset="100%" stopColor="#684e14" />
            </linearGradient>
            <linearGradient id={botShadeId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#3b2608" stopOpacity="0" />
              <stop offset="55%" stopColor="#3b2608" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#261704" stopOpacity="0.58" />
            </linearGradient>
          </defs>
          <path
            d="M2 0 L106 0 L106 11 C106 25, 82 32, 54 32 C26 32, 2 25, 2 11 Z"
            fill={`url(#${botCapId})`}
          />
          <path
            d="M2 0 L106 0 L106 11 C106 25, 82 32, 54 32 C26 32, 2 25, 2 11 Z"
            fill={`url(#${botShadeId})`}
          />
          <path
            d="M2 11 C2 25, 26 32, 54 32 C82 32, 106 25, 106 11"
            fill="none"
            stroke="#594010"
            strokeWidth="1"
          />
        </svg>
      </div>
    </div>
  );
}

function RightCarvedRoller() {
  const uid = sanitizeSvgId(useId());
  const rodTopId = `rod-grad-top-${uid}`;
  const rodBotId = `rod-grad-bot-${uid}`;

  return (
    <div className="w-[26px] shrink-0 relative z-20 flex flex-col mt-[18px] mb-[12px]">
      {/* Pommeau supérieur */}
      <div className="h-[24px] shrink-0">
        <svg viewBox="0 0 26 24" className="w-full h-full block" aria-hidden="true">
          <defs>
            <linearGradient id={rodTopId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#1e1915" />
              <stop offset="35%" stopColor="#726557" />
              <stop offset="55%" stopColor="#9d8f7d" />
              <stop offset="82%" stopColor="#3c342c" />
              <stop offset="100%" stopColor="#14100d" />
            </linearGradient>
          </defs>
          <rect
            x="2"
            y="1"
            width="22"
            height="23"
            rx="4"
            fill={`url(#${rodTopId})`}
            stroke="#16120f"
            strokeWidth="1"
          />
          <path
            d="M6 12 C9 7, 17 7, 20 12 C17 17, 9 17, 6 12 Z"
            fill="none"
            stroke="#c8ba9f"
            strokeWidth="1"
            strokeOpacity="0.65"
          />
        </svg>
      </div>

      {/* Baguette sculptée extensible */}
      <div
        className="flex-1 w-[22px] mx-auto"
        style={{
          background:
            'linear-gradient(90deg, #1b1612 0%, #5c5044 34%, #877868 52%, #393129 78%, #120e0b 100%)',
          boxShadow: '-4px 0 12px rgba(0, 0, 0, 0.35)',
        }}
      />

      {/* Pommeau inférieur */}
      <div className="h-[24px] shrink-0">
        <svg viewBox="0 0 26 24" className="w-full h-full block" aria-hidden="true">
          <defs>
            <linearGradient id={rodBotId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#1e1915" />
              <stop offset="35%" stopColor="#726557" />
              <stop offset="55%" stopColor="#9d8f7d" />
              <stop offset="82%" stopColor="#3c342c" />
              <stop offset="100%" stopColor="#14100d" />
            </linearGradient>
          </defs>
          <rect
            x="2"
            y="0"
            width="22"
            height="23"
            rx="4"
            fill={`url(#${rodBotId})`}
            stroke="#16120f"
            strokeWidth="1"
          />
          <circle
            cx="13"
            cy="12"
            r="4.5"
            fill="none"
            stroke="#c8ba9f"
            strokeWidth="1"
            strokeOpacity="0.65"
          />
        </svg>
      </div>
    </div>
  );
}

function ScrollWatermark() {
  return (
    <svg
      viewBox="0 0 560 520"
      className="pointer-events-none select-none absolute right-2 bottom-2 w-[500px] h-[460px] opacity-[0.085] z-0"
      fill="none"
      aria-hidden="true"
    >
      {/* Silhouette calligraphique Sumi-e (volutes de brume / dragon stylisé) */}
      <path
        d="M490 480 C430 430, 410 340, 455 265 C495 198, 460 115, 378 88 C308 65, 226 112, 240 184 C252 246, 336 254, 348 202 C358 158, 308 136, 286 164"
        stroke="#27221d"
        strokeWidth="22"
        strokeLinecap="round"
      />
      <path
        d="M412 490 C320 440, 260 365, 290 278 C312 214, 386 196, 434 228"
        stroke="#27221d"
        strokeWidth="14"
        strokeLinecap="round"
      />
      <path
        d="M170 465 C228 415, 290 420, 355 462 C412 498, 488 492, 535 445"
        stroke="#27221d"
        strokeWidth="11"
        strokeLinecap="round"
      />
      <path
        d="M195 148 C136 122, 92 162, 118 214 C138 254, 198 248, 212 210"
        stroke="#27221d"
        strokeWidth="10"
        strokeLinecap="round"
      />
      {/* Éclaboussures d'encre discrètes */}
      <circle cx="442" cy="112" r="14" fill="#27221d" />
      <circle cx="478" cy="144" r="7" fill="#27221d" />
      <circle cx="215" cy="312" r="9" fill="#27221d" />
      <circle cx="182" cy="340" r="5" fill="#27221d" />
      <circle cx="320" cy="70" r="6" fill="#27221d" />
    </svg>
  );
}

function ScrollSectionColumn({
  section,
  sheet,
}: {
  section: Section;
  sheet: CharacterSheet;
}) {
  const density = sheet.layoutDensity;
  const densityClasses = SECTION_DENSITY_CLASSES[density];
  const orphanJustifyClass = resolveOrphanJustifyClass(
    section.orphanAlign,
    sheet.orphanAlign
  );

  return (
    <section
      className="min-w-0 flex flex-col"
      style={{ gridColumn: `span ${section.columnsCount} / span ${section.columnsCount}` }}
    >
      <h2
        className={[
          'font-display font-small-caps font-semibold tracking-[0.04em] text-[#110e0a]',
          densityClasses.sectionTitleClass,
          densityClasses.sectionTitleMarginClass,
        ].join(' ')}
      >
        {section.title.replace(/\s+:$/, '\u00A0:')}
      </h2>

      {section.skills.length > 0 ? (
        <div
          className={`flex flex-wrap ${orphanJustifyClass} items-start book-skills-grid`}
          style={getSkillFlexContainerStyle(density)}
        >
          {section.skills.map((skill) => (
            <SkillCard
              key={skill.id}
              skill={skill}
              density={density}
              sectionId={section.id}
              sheetFontScale={sheet.skillFontScale}
              sheetTitleFontScale={sheet.skillTitleFontScale}
              sheetDescFontScale={sheet.skillDescFontScale}
              sectionFontScale={section.fontScale}
              sectionTitleFontScale={section.titleFontScale}
              sectionDescFontScale={section.descFontScale}
              variant="scroll"
              textTone="dark"
              style={getSkillFlexItemStyle(
                section.columnsCount,
                skill.isFeatured
              )}
            />
          ))}
        </div>
      ) : (
        <p className="text-xs italic text-[#736756] py-2">
          Aucune compétence.
        </p>
      )}
    </section>
  );
}

export function ScrollTheme({
  sheet,
  pageIndex = 0,
  mobileFluid = false,
}: ScrollThemeProps) {
  const { pages, sectionsByPage, statsPageIndex } =
    distributeSheetByPages(sheet);
  const clampedPageIdx = Math.max(
    0,
    Math.min(pageIndex, Math.max(0, pages.length - 1))
  );
  const pageSections = sectionsByPage[clampedPageIdx] ?? [];
  const showStatsHere =
    sheet.stats.length > 0 && statsPageIndex === clampedPageIdx;
  const pageTitle = pages[clampedPageIdx]?.title?.trim();
  const showPageFooter = pages.length > 1 || Boolean(pageTitle);

  const totalColumnUnits = Math.max(
    1,
    pageSections.reduce((sum, section) => sum + section.columnsCount, 0)
  );

  // Largeur adaptative pour supporter 2, 5, 6 ou 7+ colonnes sans écrasement
  const baseUnitWidth =
    sheet.layoutDensity === 'ultra-compact'
      ? 248
      : sheet.layoutDensity === 'compact'
        ? 268
        : 290;

  const sideStatsBonus =
    sheet.statsPlacement !== 'bottom' && showStatsHere ? 250 : 0;

  const scrollWidth = Math.max(
    1340,
    totalColumnUnits * baseUnitWidth + 240 + sideStatsBonus
  );

  const sectionColumnGapClass =
    sheet.layoutDensity === 'ultra-compact' ? 'gap-x-5 gap-y-5' : 'gap-x-6 gap-y-6';

  const paperStyle: CSSProperties = {
    backgroundColor: '#e6e2d9',
    backgroundImage: [
      'radial-gradient(ellipse at 22% 18%, rgba(255, 255, 252, 0.55) 0%, transparent 55%)',
      'radial-gradient(ellipse at 82% 80%, rgba(162, 152, 134, 0.22) 0%, transparent 52%)',
      'linear-gradient(180deg, #e5e1d7 0%, #edeae3 22%, #e6e2d8 78%, #d7d1c4 100%)',
    ].join(', '),
  };

  const goldRibbonStyle: CSSProperties = {
    background:
      'linear-gradient(180deg, #b88d24 0%, #e1bf51 28%, #f0d776 52%, #cca537 82%, #926d18 100%)',
  };

  if (mobileFluid) {
    return (
      <div
        data-book-spread={clampedPageIdx}
        className="w-full max-w-[560px] mx-auto px-2.5 pt-3 pb-7 select-none book-mobile-fluid"
        style={{
          background:
            'radial-gradient(ellipse at 50% 0%, #141210 0%, #050506 60%, #020203 100%)',
        }}
      >
        {sheet.sheetTitle.trim().length > 0 && (
          <header className="text-center mb-3">
            <h1
              className="font-display font-bold uppercase tracking-[0.1em] text-[22px] leading-tight text-[#e8d9b5]"
              style={{
                textShadow:
                  '0 2px 6px rgba(0, 0, 0, 0.92), 0 0 16px rgba(214, 178, 92, 0.16)',
              }}
            >
              {sheet.sheetTitle}
            </h1>
          </header>
        )}

        <div
          className="rounded-md overflow-hidden border border-[#8e6d24]/75 shadow-2xl"
          style={{ boxShadow: '0 18px 40px rgba(0, 0, 0, 0.8)' }}
        >
          <div
            className="h-[14px] border-b border-[#7a5b14]/70"
            style={goldRibbonStyle}
          />
          <div
            className="relative px-4 py-5 space-y-5 overflow-hidden"
            style={paperStyle}
          >
            <ScrollWatermark />
            <div className="relative z-10 space-y-5">
              {pageSections.map((section) => (
                <ScrollSectionColumn
                  key={section.id}
                  section={section}
                  sheet={sheet}
                />
              ))}
              {showStatsHere && (
                <div className="pt-3 border-t border-[#9e9381]/45 flex justify-center">
                  <StatsBlock
                    title={sheet.statsTitle}
                    stats={sheet.stats}
                    density={sheet.layoutDensity}
                    columns={1}
                    align="center"
                    orphanAlign={sheet.statsOrphanAlign}
                  />
                </div>
              )}
              {showPageFooter && (
                <footer className="pt-2 text-center font-display text-[11px] font-semibold tracking-[0.12em] text-[#5e4d37]/80">
                  {pageTitle
                    ? `${pageTitle} · ${clampedPageIdx + 1}`
                    : `${clampedPageIdx + 1}`}
                </footer>
              )}
            </div>
          </div>
          <div
            className="h-[14px] border-t border-[#7a5b14]/70"
            style={goldRibbonStyle}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      data-book-spread={clampedPageIdx}
      className="px-9 pt-6 pb-10 select-none book-scroll-root"
      style={{
        width: `${scrollWidth}px`,
        background:
          'radial-gradient(ellipse at 50% 0%, #141210 0%, #050506 60%, #020203 100%)',
      }}
    >
      {/* Titre global centré au-dessus du parchemin */}
      {sheet.sheetTitle.trim().length > 0 && (
        <header className="text-center mb-4">
          <h1
            className="font-display font-bold uppercase tracking-[0.11em] text-[38px] leading-tight text-[#e8d9b5] book-sheet-title"
            style={{
              textShadow:
                '0 2px 6px rgba(0, 0, 0, 0.92), 0 0 16px rgba(214, 178, 92, 0.16)',
            }}
          >
            {sheet.sheetTitle}
          </h1>
        </header>
      )}

      {/* Ensemble Parchemin : Cylindre gauche + Feuille centrale + Baguette droite */}
      <div className="relative flex items-stretch min-h-[760px] book-scroll-shell">
        {/* Rouleau gauche */}
        <LeftParchmentCylinder />

        {/* Corps central du parchemin déroulé */}
        <div
          className="flex-1 min-w-0 flex flex-col mt-[28px] mb-[20px] -ml-[10px] -mr-[4px] relative z-10 book-scroll-body"
          style={{
            boxShadow: '0 22px 48px rgba(0, 0, 0, 0.78)',
          }}
        >
          {/* Bandeau doré supérieur */}
          <div
            className="h-[26px] shrink-0 relative z-10 border-b border-[#7a5b14]/70"
            style={{
              ...goldRibbonStyle,
              boxShadow: '0 3px 8px rgba(42, 30, 10, 0.28)',
            }}
          />

          {/* Zone papier parchemin clair */}
          <div
            className="flex-1 relative overflow-hidden flex flex-col justify-between pl-11 pr-9 pt-6 pb-7 book-scroll-paper"
            style={paperStyle}
          >
            {/* Ombre portée douce du cylindre gauche sur le papier (décalée après le recouvrement -ml-[10px]) */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 left-[8px] w-11 z-10"
              style={{
                background:
                  'linear-gradient(90deg, rgba(44, 32, 14, 0.34) 0%, rgba(44, 32, 14, 0.13) 45%, rgba(44, 32, 14, 0) 100%)',
              }}
            />

            {/* Filigrane discret calligraphique en arrière-plan */}
            <ScrollWatermark />

            {/* Zone principale : Sections en colonnes + stats latérales si left/right */}
            <div className="relative z-10 flex items-start gap-7 flex-1 book-scroll-columns-wrap">
              {sheet.statsPlacement === 'left' && showStatsHere && (
                <div className="w-[220px] shrink-0 pr-5 border-r border-[#9e9381]/45 self-stretch book-scroll-side-stats">
                  <StatsBlock
                    title={sheet.statsTitle}
                    stats={sheet.stats}
                    density={sheet.layoutDensity}
                    columns={1}
                    align="left"
                    orphanAlign={sheet.statsOrphanAlign}
                  />
                </div>
              )}

              <div
                className={`flex-1 min-w-0 grid items-start book-scroll-sections-grid ${sectionColumnGapClass}`}
                style={{
                  gridTemplateColumns: `repeat(${totalColumnUnits}, minmax(0, 1fr))`,
                }}
              >
                {pageSections.map((section) => (
                  <ScrollSectionColumn
                    key={section.id}
                    section={section}
                    sheet={sheet}
                  />
                ))}
              </div>

              {sheet.statsPlacement === 'right' && showStatsHere && (
                <div className="w-[220px] shrink-0 pl-5 border-l border-[#9e9381]/45 self-stretch book-scroll-side-stats">
                  <StatsBlock
                    title={sheet.statsTitle}
                    stats={sheet.stats}
                    density={sheet.layoutDensity}
                    columns={1}
                    align="left"
                    orphanAlign={sheet.statsOrphanAlign}
                  />
                </div>
              )}
            </div>

            {/* Bloc Statistiques centré en bas (mode par défaut Parchemin) */}
            {sheet.statsPlacement === 'bottom' && showStatsHere && (
              <div className="relative z-10 mt-10 pt-3 flex justify-center">
                <StatsBlock
                  title={sheet.statsTitle}
                  stats={sheet.stats}
                  density={sheet.layoutDensity}
                  columns={sheet.stats.length >= 4 ? 2 : 1}
                  align="center"
                  orphanAlign={sheet.statsOrphanAlign}
                />
              </div>
            )}

            {showPageFooter && (
              <footer className="relative z-10 pt-4 text-right font-display text-[11px] font-semibold tracking-[0.12em] text-[#5e4d37]/80">
                {pageTitle
                  ? `${pageTitle} · ${clampedPageIdx + 1}`
                  : `Page ${clampedPageIdx + 1}`}
              </footer>
            )}
          </div>

          {/* Bandeau doré inférieur */}
          <div
            className="h-[26px] shrink-0 relative z-10 border-t border-[#7a5b14]/70"
            style={{
              ...goldRibbonStyle,
              boxShadow: '0 -3px 8px rgba(42, 30, 10, 0.24)',
            }}
          />
        </div>

        {/* Baguette droite sculptée */}
        <RightCarvedRoller />
      </div>
    </div>
  );
}
