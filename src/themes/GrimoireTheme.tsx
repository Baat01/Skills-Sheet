import { useId, type CSSProperties } from 'react';
import { SkillCard } from '../components/canvas/SkillCard';
import { StatsBlock } from '../components/canvas/StatsBlock';
import type { CharacterSheet, RuneAccent, Section } from '../types/sheet';
import {
  SECTION_DENSITY_CLASSES,
  getSkillFlexContainerStyle,
  getSkillFlexItemStyle,
  resolveOrphanJustifyClass,
  splitSectionsForDoublePage,
} from './layoutHelpers';

export interface GrimoireThemeProps {
  sheet: CharacterSheet;
}

interface RunePalette {
  label: string;
  glow: string;
  mid: string;
  core: string;
  orbOuter: string;
  orbInner: string;
  bandGlow: string;
}

const RUNE_PALETTES: Record<RuneAccent, RunePalette> = {
  violet: {
    label: 'Violet',
    glow: '#a855f7',
    mid: '#d87cff',
    core: '#f7dcff',
    orbOuter: '#4c147a',
    orbInner: '#c062ff',
    bandGlow: 'rgba(182, 84, 255, 0.24)',
  },
  gold: {
    label: 'Or',
    glow: '#d97706',
    mid: '#f6c453',
    core: '#fff5cc',
    orbOuter: '#5e3807',
    orbInner: '#eab308',
    bandGlow: 'rgba(245, 190, 72, 0.25)',
  },
  crimson: {
    label: 'Cramoisi',
    glow: '#e11d48',
    mid: '#fb7185',
    core: '#ffe4e6',
    orbOuter: '#610c23',
    orbInner: '#f43f5e',
    bandGlow: 'rgba(244, 63, 94, 0.25)',
  },
  emerald: {
    label: 'Émeraude',
    glow: '#059669',
    mid: '#34d399',
    core: '#d1fae5',
    orbOuter: '#064432',
    orbInner: '#10b981',
    bandGlow: 'rgba(52, 211, 153, 0.24)',
  },
};

// Glyphes runiques géométriques vectoriels dans une boîte 12x12 (sans dépendance de police système)
const RUNE_PATHS: readonly string[] = [
  'M3 10.5V1.5L9 4.5M3 5.5L8.2 7.8', // Fehu
  'M2.5 10.5V2L8.5 5.5L9.5 10.5', // Uruz
  'M3.5 1.5V10.5M3.5 3.2L9 6L3.5 8.8', // Thurisaz
  'M3 10.5V1.5L9 4M3 5L9 7.5', // Ansuz
  'M3 10.5V1.5L8.5 4.2L3.5 6.4L9 10.5', // Raido
  'M8.5 2L3 6L8.5 10', // Kenaz
  'M2.5 2L9.5 10M9.5 2L2.5 10', // Gebo
  'M6 1.5V10.5M2.5 3.5L6 6.2L9.5 3.5', // Algiz
  'M3 10.5V1.5L9 10.5V1.5', // Hagalaz / Nauthiz variant
  'M3.5 2L8.5 4.5L3.5 7.5L8.5 10', // Sowilo
  'M6 1.5V10.5M2.5 4.5L6 1.5L9.5 4.5', // Tiwaz
  'M2.5 10.5V2L6 5.5L9.5 2V10.5', // Ehwaz
];

function buildHorizontalRuneTileDataUrl(palette: RunePalette): string {
  const step = 24;
  const width = step * RUNE_PATHS.length;
  const height = 22;

  const runesSvg = RUNE_PATHS.map((d, idx) => {
    const x = idx * step + 6;
    return [
      `<g transform="translate(${x}, 5)">`,
      `<path d="${d}" fill="none" stroke="${palette.glow}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.45"/>`,
      `<path d="${d}" fill="none" stroke="${palette.mid}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.9"/>`,
      `<path d="${d}" fill="none" stroke="${palette.core}" stroke-width="0.85" stroke-linecap="round" stroke-linejoin="round"/>`,
      `</g>`,
    ].join('');
  }).join('');

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="#1d1a1c"/>`,
    `<line x1="0" y1="1" x2="${width}" y2="1" stroke="#4c474a" stroke-width="1"/>`,
    `<line x1="0" y1="3" x2="${width}" y2="3" stroke="#100e10" stroke-width="1"/>`,
    `<line x1="0" y1="${height - 3}" x2="${width}" y2="${height - 3}" stroke="#100e10" stroke-width="1"/>`,
    `<line x1="0" y1="${height - 1}" x2="${width}" y2="${height - 1}" stroke="#4c474a" stroke-width="1"/>`,
    `<rect x="0" y="3.5" width="${width}" height="${height - 7}" fill="${palette.bandGlow}"/>`,
    runesSvg,
    `</svg>`,
  ].join('');

  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function buildVerticalRuneTileDataUrl(palette: RunePalette): string {
  const step = 24;
  const width = 22;
  const height = step * RUNE_PATHS.length;

  const runesSvg = RUNE_PATHS.map((d, idx) => {
    const y = idx * step + 6;
    return [
      `<g transform="translate(5, ${y})">`,
      `<path d="${d}" fill="none" stroke="${palette.glow}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.45"/>`,
      `<path d="${d}" fill="none" stroke="${palette.mid}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.9"/>`,
      `<path d="${d}" fill="none" stroke="${palette.core}" stroke-width="0.85" stroke-linecap="round" stroke-linejoin="round"/>`,
      `</g>`,
    ].join('');
  }).join('');

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="#1d1a1c"/>`,
    `<line x1="1" y1="0" x2="1" y2="${height}" stroke="#4c474a" stroke-width="1"/>`,
    `<line x1="3" y1="0" x2="3" y2="${height}" stroke="#100e10" stroke-width="1"/>`,
    `<line x1="${width - 3}" y1="0" x2="${width - 3}" y2="${height}" stroke="#100e10" stroke-width="1"/>`,
    `<line x1="${width - 1}" y1="0" x2="${width - 1}" y2="${height}" stroke="#4c474a" stroke-width="1"/>`,
    `<rect x="3.5" y="0" width="${width - 7}" height="${height}" fill="${palette.bandGlow}"/>`,
    runesSvg,
    `</svg>`,
  ].join('');

  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function CornerMedallion({ palette }: { palette: RunePalette }) {
  const rawId = useId();
  const gradientId = `orb-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <div className="w-[28px] h-[28px] shrink-0 relative z-10 flex items-center justify-center">
      <svg
        viewBox="0 0 32 32"
        className="w-[30px] h-[30px] shrink-0 block"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={gradientId} cx="42%" cy="38%" r="60%">
            <stop offset="0%" stopColor={palette.core} />
            <stop offset="35%" stopColor={palette.orbInner} />
            <stop offset="100%" stopColor={palette.orbOuter} />
          </radialGradient>
        </defs>
        {/* Cadre métallique octogonal / ornemental */}
        <path
          d="M5 2H27L30 5V27L27 30H5L2 27V5L5 2Z"
          fill="#262225"
          stroke="#575156"
          strokeWidth="1.2"
        />
        <circle
          cx="16"
          cy="16"
          r="12"
          fill="#151214"
          stroke="#6b6469"
          strokeWidth="1.4"
        />
        <circle
          cx="16"
          cy="16"
          r="9.4"
          fill={`url(#${gradientId})`}
          stroke="#191518"
          strokeWidth="1"
        />
        {/* Rune Algiz centrale */}
        <path
          d="M16 9.5V22.5M11.8 13.5L16 16.5L20.2 13.5"
          fill="none"
          stroke={palette.core}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function SpineCornerCap({
  side,
  vertical,
}: {
  side: 'left' | 'right';
  vertical: 'top' | 'bottom';
}) {
  const scaleX = side === 'left' ? 1 : -1;
  const scaleY = vertical === 'top' ? 1 : -1;

  return (
    <div className="w-[22px] h-[28px] shrink-0 flex items-center justify-center relative z-10">
      <svg
        viewBox="0 0 22 28"
        className="w-[22px] h-[28px] block"
        style={{ transform: `scale(${scaleX}, ${scaleY})` }}
        aria-hidden="true"
      >
        {/* Corps métallique plein raccordant le bandeau horizontal (y=3..25) au filet vertical reliure (x=15..21) */}
        <path
          d="M0 3.5 H14 C18 3.5 21 6.5 21 10.5 V28 H15 V25.5 C15 24.8 14.5 24.5 13.8 24.5 H0 Z"
          fill="#201d1f"
        />
        {/* Bordure métallique extérieure */}
        <path
          d="M0 4 H14 C17.8 4 20.5 6.7 20.5 10.5 V28"
          fill="none"
          stroke="#575156"
          strokeWidth="1.2"
        />
        {/* Bordure métallique intérieure */}
        <path
          d="M0 24 H13.5 C14.6 24 15.5 24.9 15.5 26 V28"
          fill="none"
          stroke="#575156"
          strokeWidth="1.2"
        />
        {/* Sillon sombre intérieur & rivet ornemental */}
        <path
          d="M0 6.5 H13.5 C16 6.5 18 8.5 18 11 V28"
          fill="none"
          stroke="#110f11"
          strokeWidth="1"
        />
        <circle
          cx="10.5"
          cy="14"
          r="3.2"
          fill="#353034"
          stroke="#635c61"
          strokeWidth="1"
        />
        <circle cx="10.5" cy="14" r="1.1" fill="#151214" />
      </svg>
    </div>
  );
}

function GrimoireSectionBlock({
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
    <section className="w-full">
      <h2
        className={[
          'font-display font-small-caps font-semibold tracking-[0.04em] text-[#140f0b]',
          densityClasses.sectionTitleClass,
          densityClasses.sectionTitleMarginClass,
        ].join(' ')}
      >
        {section.title.replace(/\s+:$/, '\u00A0:')}
      </h2>

      {section.skills.length > 0 ? (
        <div
          className={`flex flex-wrap ${orphanJustifyClass} items-start`}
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
              variant="grimoire"
              textTone="dark"
              style={getSkillFlexItemStyle(
                section.columnsCount,
                skill.isFeatured
              )}
            />
          ))}
        </div>
      ) : (
        <p className="text-xs italic text-[#6d5940] py-2">
          Aucune compétence dans cette section.
        </p>
      )}
    </section>
  );
}

function GrimoirePage({
  side,
  palette,
  horizontalTile,
  verticalTile,
  children,
}: {
  side: 'left' | 'right';
  palette: RunePalette;
  horizontalTile: string;
  verticalTile: string;
  children: React.ReactNode;
}) {
  const isLeft = side === 'left';

  const parchmentStyle: CSSProperties = {
    backgroundColor: '#dfd0b0',
    backgroundImage: isLeft
      ? [
          // Vignette subtile sur les bords et côté reliure
          'radial-gradient(ellipse at 28% 22%, rgba(255, 250, 236, 0.36) 0%, transparent 56%)',
          'radial-gradient(ellipse at 72% 78%, rgba(164, 130, 82, 0.16) 0%, transparent 52%)',
          'radial-gradient(ellipse at 12% 85%, rgba(124, 92, 52, 0.18) 0%, transparent 45%)',
          'linear-gradient(90deg, #cdb58b 0%, #e1d2b3 8%, #e5d8bc 62%, #d8c39d 90%, #bfa379 100%)',
        ].join(', ')
      : [
          'radial-gradient(ellipse at 70% 24%, rgba(255, 250, 236, 0.36) 0%, transparent 56%)',
          'radial-gradient(ellipse at 32% 76%, rgba(164, 130, 82, 0.16) 0%, transparent 52%)',
          'radial-gradient(ellipse at 88% 85%, rgba(124, 92, 52, 0.18) 0%, transparent 45%)',
          'linear-gradient(90deg, #bfa379 0%, #d8c39d 10%, #e5d8bc 38%, #e1d2b3 92%, #cdb58b 100%)',
        ].join(', '),
  };

  return (
    <div
      className="relative flex-1 flex flex-col min-w-0"
      style={parchmentStyle}
    >
      {/* Marge parchemin autour du cadre runique */}
      <div
        className={[
          'flex-1 flex flex-col py-3',
          isLeft ? 'pl-3.5 pr-4' : 'pl-4 pr-3.5',
        ].join(' ')}
      >
        {/* Bandeau runique supérieur extensible */}
        <div className="flex items-center">
          {isLeft ? (
            <>
              <CornerMedallion palette={palette} />
              <div className="flex-1 h-[22px] -mx-1 px-[6px] bg-[#1d1a1c] border-y border-[#4c474a]">
                <div
                  className="w-full h-full"
                  style={{
                    backgroundImage: horizontalTile,
                    backgroundRepeat: 'repeat-x',
                    backgroundPosition: 'left center',
                  }}
                />
              </div>
              <SpineCornerCap side="left" vertical="top" />
            </>
          ) : (
            <>
              <SpineCornerCap side="right" vertical="top" />
              <div className="flex-1 h-[22px] -mx-1 px-[6px] bg-[#1d1a1c] border-y border-[#4c474a]">
                <div
                  className="w-full h-full"
                  style={{
                    backgroundImage: horizontalTile,
                    backgroundRepeat: 'repeat-x',
                    backgroundPosition: 'right center',
                  }}
                />
              </div>
              <CornerMedallion palette={palette} />
            </>
          )}
        </div>

        {/* Corps central extensible verticalement à l'infini */}
        <div className="flex-1 flex items-stretch min-h-[680px]">
          {/* Bande runique verticale extérieure (page gauche) */}
          {isLeft && (
            <div className="w-[22px] shrink-0 mx-[3px] -my-1 py-[6px] bg-[#1d1a1c] border-x border-[#4c474a]">
              <div
                className="w-full h-full"
                style={{
                  backgroundImage: verticalTile,
                  backgroundRepeat: 'repeat-y',
                  backgroundPosition: 'center top',
                }}
              />
            </div>
          )}

          {/* Filet ornemental côté reliure (page droite) — continuité tonale et géométrique exacte avec SpineCornerCap */}
          {!isLeft && (
            <div
              className="w-[6px] shrink-0 ml-[1px] -my-[3px] border-l border-r border-[#575156]"
              style={{
                backgroundColor: '#201d1f',
                backgroundImage:
                  'linear-gradient(90deg, transparent 1.5px, #110f11 1.5px, #110f11 2.5px, transparent 2.5px)',
              }}
            />
          )}

          {/* Zone de contenu parchemin avec dégagement propre face à l'ombre de reliure */}
          <div
            className={[
              'flex-1 min-w-0 flex flex-col justify-between py-5',
              isLeft ? 'pl-5 pr-7' : 'pl-7 pr-5',
            ].join(' ')}
          >
            {children}
          </div>

          {/* Filet ornemental côté reliure (page gauche) — continuité tonale et géométrique exacte avec SpineCornerCap */}
          {isLeft && (
            <div
              className="w-[6px] shrink-0 mr-[1px] -my-[3px] border-l border-r border-[#575156]"
              style={{
                backgroundColor: '#201d1f',
                backgroundImage:
                  'linear-gradient(90deg, transparent 1.5px, #110f11 1.5px, #110f11 2.5px, transparent 2.5px)',
              }}
            />
          )}

          {/* Bande runique verticale extérieure (page droite) */}
          {!isLeft && (
            <div className="w-[22px] shrink-0 mx-[3px] -my-1 py-[6px] bg-[#1d1a1c] border-x border-[#4c474a]">
              <div
                className="w-full h-full"
                style={{
                  backgroundImage: verticalTile,
                  backgroundRepeat: 'repeat-y',
                  backgroundPosition: 'center top',
                }}
              />
            </div>
          )}
        </div>

        {/* Bandeau runique inférieur extensible */}
        <div className="flex items-center">
          {isLeft ? (
            <>
              <CornerMedallion palette={palette} />
              <div className="flex-1 h-[22px] -mx-1 px-[6px] bg-[#1d1a1c] border-y border-[#4c474a]">
                <div
                  className="w-full h-full"
                  style={{
                    backgroundImage: horizontalTile,
                    backgroundRepeat: 'repeat-x',
                    backgroundPosition: 'left center',
                  }}
                />
              </div>
              <SpineCornerCap side="left" vertical="bottom" />
            </>
          ) : (
            <>
              <SpineCornerCap side="right" vertical="bottom" />
              <div className="flex-1 h-[22px] -mx-1 px-[6px] bg-[#1d1a1c] border-y border-[#4c474a]">
                <div
                  className="w-full h-full"
                  style={{
                    backgroundImage: horizontalTile,
                    backgroundRepeat: 'repeat-x',
                    backgroundPosition: 'right center',
                  }}
                />
              </div>
              <CornerMedallion palette={palette} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function GrimoireTheme({ sheet }: GrimoireThemeProps) {
  const accent = sheet.runeAccent ?? 'violet';
  const palette = RUNE_PALETTES[accent];
  const horizontalTile = buildHorizontalRuneTileDataUrl(palette);
  const verticalTile = buildVerticalRuneTileDataUrl(palette);

  const { left: leftSections, right: rightSections } =
    splitSectionsForDoublePage(sheet.sections);

  const densityClasses = SECTION_DENSITY_CLASSES[sheet.layoutDensity];

  return (
    <div
      className="w-[1580px] px-10 pt-6 pb-10 select-none"
      style={{
        background:
          'radial-gradient(ellipse at 50% 0%, #101728 0%, #060913 58%, #020307 100%)',
      }}
    >
      {/* Titre global centré au-dessus du grimoire */}
      {sheet.sheetTitle.trim().length > 0 && (
        <header className="text-center mb-4">
          <h1
            className="font-display font-bold uppercase tracking-[0.11em] text-[38px] leading-tight text-[#e8d9b5]"
            style={{
              textShadow:
                '0 2px 6px rgba(0, 0, 0, 0.9), 0 0 18px rgba(212, 175, 102, 0.16)',
            }}
          >
            {sheet.sheetTitle}
          </h1>
        </header>
      )}

      {/* Couverture cuir sombre du grimoire */}
      <div
        className="relative rounded-[10px] p-[13px]"
        style={{
          background:
            'linear-gradient(180deg, #4b3526 0%, #2f2017 12%, #241811 85%, #19100b 100%)',
          border: '1px solid #5e4433',
          boxShadow:
            '0 26px 60px rgba(0, 0, 0, 0.88), 0 8px 20px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 224, 186, 0.16)',
        }}
      >
        {/* Effet tranche de pages empilées à gauche, droite et en bas */}
        <div
          className="relative rounded-[4px] p-[5px]"
          style={{
            background:
              'linear-gradient(90deg, #8e7552 0%, #bfa67f 1.5%, #5e4a31 3%, #bfa67f 50%, #5e4a31 97%, #bfa67f 98.5%, #8e7552 100%)',
            boxShadow:
              '0 4px 10px rgba(0, 0, 0, 0.65), inset 0 0 0 1px rgba(48, 34, 20, 0.65)',
          }}
        >
          {/* Double page ouverte */}
          <div className="relative flex items-stretch rounded-[2px] overflow-hidden">
            {/* Page gauche */}
            <GrimoirePage
              side="left"
              palette={palette}
              horizontalTile={horizontalTile}
              verticalTile={verticalTile}
            >
              <div className={densityClasses.sectionStackGapClass}>
                {leftSections.map((section) => (
                  <GrimoireSectionBlock
                    key={section.id}
                    section={section}
                    sheet={sheet}
                  />
                ))}
              </div>

              {sheet.statsPlacement === 'left' && sheet.stats.length > 0 && (
                <div className="mt-7 pt-2">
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
            </GrimoirePage>

            {/* Page droite */}
            <GrimoirePage
              side="right"
              palette={palette}
              horizontalTile={horizontalTile}
              verticalTile={verticalTile}
            >
              <div className={densityClasses.sectionStackGapClass}>
                {rightSections.map((section) => (
                  <GrimoireSectionBlock
                    key={section.id}
                    section={section}
                    sheet={sheet}
                  />
                ))}
              </div>

              {sheet.statsPlacement === 'right' && sheet.stats.length > 0 && (
                <div className="mt-7 pt-2">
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
            </GrimoirePage>

            {/* Reliure centrale réaliste en dégradé */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[76px] z-20"
              style={{
                background:
                  'linear-gradient(90deg, rgba(46, 28, 14, 0) 0%, rgba(46, 28, 14, 0.14) 22%, rgba(28, 16, 8, 0.46) 43%, rgba(14, 7, 3, 0.78) 50%, rgba(28, 16, 8, 0.44) 57%, rgba(46, 28, 14, 0.13) 78%, rgba(46, 28, 14, 0) 100%)',
              }}
            />
            {/* Reflet subtil de courbure du papier autour du pli */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[2px] z-20"
              style={{
                background: 'rgba(10, 5, 2, 0.85)',
              }}
            />
          </div>

          {/* Placement "bottom" : cartouche parchemin encadré centré en bas du grimoire */}
          {sheet.statsPlacement === 'bottom' && sheet.stats.length > 0 && (
            <div
              className="relative z-30 border-t border-[#7c6442]/75 px-10 py-4 flex justify-center overflow-hidden"
              style={{
                background:
                  'linear-gradient(180deg, #d5bf97 0%, #e1d2b3 45%, #cbb286 100%)',
                boxShadow: 'inset 0 6px 14px rgba(48, 30, 14, 0.16)',
              }}
            >
              {/* Prolongement subtil de la reliure centrale derrière le cartouche */}
              <div
                className="pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[76px] opacity-40"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(46, 28, 14, 0) 0%, rgba(46, 28, 14, 0.18) 25%, rgba(14, 7, 3, 0.6) 50%, rgba(46, 28, 14, 0.18) 75%, rgba(46, 28, 14, 0) 100%)',
                }}
              />
              <div
                className="relative z-10 rounded-[4px] border border-[#735b3a]/75 px-10 py-3.5"
                style={{
                  background:
                    'linear-gradient(180deg, #ebe0c7 0%, #dfcfad 100%)',
                  boxShadow:
                    'inset 0 0 0 1px rgba(255, 248, 230, 0.55), 0 2px 8px rgba(42, 28, 12, 0.22)',
                }}
              >
                <StatsBlock
                  title={sheet.statsTitle}
                  stats={sheet.stats}
                  density={sheet.layoutDensity}
                  columns={sheet.stats.length >= 3 ? 2 : 1}
                  align="center"
                  orphanAlign={sheet.statsOrphanAlign}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
