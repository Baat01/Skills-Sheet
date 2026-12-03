import { useState } from 'react';
import { SkillCard, type SkillCardVariant } from '../components/canvas/SkillCard';
import { StatsBlock } from '../components/canvas/StatsBlock';
import type { CharacterSheet, Section } from '../types/sheet';
import {
  SECTION_DENSITY_CLASSES,
  getSkillFlexContainerStyle,
  getSkillFlexItemStyle,
  resolveOrphanJustifyClass,
  splitSectionsForDoublePage,
} from './layoutHelpers';
import type { SliceAssetConfig } from './registry';

export interface SlicedAssetThemeProps {
  sheet: CharacterSheet;
  slices: SliceAssetConfig;
  cardVariant?: SkillCardVariant;
}

function SlicedSection({
  section,
  sheet,
  cardVariant,
  textTone,
}: {
  section: Section;
  sheet: CharacterSheet;
  cardVariant: SkillCardVariant;
  textTone: 'dark' | 'light';
}) {
  const density = sheet.layoutDensity;
  const densityClasses = SECTION_DENSITY_CLASSES[density];
  const orphanJustifyClass = resolveOrphanJustifyClass(
    section.orphanAlign,
    sheet.orphanAlign
  );
  const titleColor =
    textTone === 'light' ? 'text-parchment-100' : 'text-[#140f0b]';

  return (
    <section className="min-w-0">
      <h2
        className={[
          'font-display font-small-caps font-semibold tracking-[0.04em]',
          densityClasses.sectionTitleClass,
          densityClasses.sectionTitleMarginClass,
          titleColor,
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
              variant={cardVariant}
              textTone={textTone}
              style={getSkillFlexItemStyle(
                section.columnsCount,
                skill.isFeatured
              )}
            />
          ))}
        </div>
      ) : (
        <p className="text-xs italic opacity-60 py-2">
          Aucune compétence dans cette section.
        </p>
      )}
    </section>
  );
}

/**
 * Moteur de thème local à 3 tranches (top/middle/bottom ou left/middle/right).
 * N'utilise jamais CSS `border-image` afin de préserver la fidélité de l'export `html-to-image`.
 */
export function SlicedAssetTheme({
  sheet,
  slices,
  cardVariant = 'grimoire',
}: SlicedAssetThemeProps) {
  const [hasMissingAsset, setHasMissingAsset] = useState(false);

  const isVertical = slices.orientation === 'vertical';
  const densityClasses = SECTION_DENSITY_CLASSES[sheet.layoutDensity];
  const { left: leftSections, right: rightSections } =
    splitSectionsForDoublePage(sheet.sections);

  const totalColumnUnits = Math.max(
    1,
    sheet.sections.reduce((sum, s) => sum + s.columnsCount, 0)
  );

  const computedWidth =
    slices.layoutMode === 'multi-column'
      ? Math.max(slices.minWidth, totalColumnUnits * 270 + slices.safePadding.left + slices.safePadding.right)
      : slices.minWidth;

  return (
    <div
      className="px-9 pt-6 pb-10 select-none"
      style={{
        width: `${computedWidth + 72}px`,
        background:
          'radial-gradient(ellipse at 50% 0%, #111520 0%, #05070d 65%, #020306 100%)',
      }}
    >
      {sheet.sheetTitle.trim().length > 0 && (
        <header className="text-center mb-4">
          <h1
            className="font-display font-bold uppercase tracking-[0.11em] text-[38px] leading-tight text-[#e8d9b5]"
            style={{ textShadow: '0 2px 6px rgba(0, 0, 0, 0.9)' }}
          >
            {sheet.sheetTitle}
          </h1>
        </header>
      )}

      {/* Conteneur principal : couche 3 tranches en arrière-plan + contenu en avant-plan */}
      <div
        className="relative w-full min-h-[760px] rounded-[6px] overflow-hidden"
        style={{
          backgroundColor: slices.textTone === 'light' ? '#1c1816' : '#dfd1b4',
          boxShadow: '0 24px 56px rgba(0, 0, 0, 0.82)',
        }}
      >
        {/* Arrière-plan 3 tranches (Flexbox + <img> + background-repeat, sans border-image) */}
        {!hasMissingAsset && (
          <div
            className={[
              'pointer-events-none absolute inset-0 z-0 flex',
              isVertical ? 'flex-col' : 'flex-row',
            ].join(' ')}
            aria-hidden="true"
          >
            <img
              src={slices.startSrc}
              alt=""
              onError={() => setHasMissingAsset(true)}
              className={
                isVertical
                  ? 'w-full h-auto shrink-0 block'
                  : 'h-full w-auto shrink-0 block'
              }
            />
            <div
              className="flex-1 min-h-0 min-w-0"
              style={{
                backgroundImage: `url("${slices.middleSrc}")`,
                backgroundRepeat: isVertical ? 'repeat-y' : 'repeat-x',
                backgroundSize: isVertical ? '100% auto' : 'auto 100%',
                backgroundPosition: 'top left',
              }}
            />
            <img
              src={slices.endSrc}
              alt=""
              onError={() => setHasMissingAsset(true)}
              className={
                isVertical
                  ? 'w-full h-auto shrink-0 block'
                  : 'h-full w-auto shrink-0 block'
              }
            />
          </div>
        )}

        {/* Contenu respectant strictement safePadding */}
        <div
          className="relative z-10 min-h-[760px] flex flex-col justify-between"
          style={{
            paddingTop: `${slices.safePadding.top}px`,
            paddingRight: `${slices.safePadding.right}px`,
            paddingBottom: `${slices.safePadding.bottom}px`,
            paddingLeft: `${slices.safePadding.left}px`,
          }}
        >
          {hasMissingAsset && (
            <div className="mb-4 rounded border border-amber-700/40 bg-amber-950/15 px-3 py-2 text-xs text-[#593c14]">
              Assets de tranches introuvables dans <code>public/themes/</code>.
              Consultez <code>public/themes/README.md</code> pour le nommage
              attendu.
            </div>
          )}

          {slices.layoutMode === 'double-page' ? (
            <div className="grid grid-cols-2 gap-14 items-start flex-1">
              <div className="flex flex-col justify-between h-full">
                <div className={densityClasses.sectionStackGapClass}>
                  {leftSections.map((section) => (
                    <SlicedSection
                      key={section.id}
                      section={section}
                      sheet={sheet}
                      cardVariant={cardVariant}
                      textTone={slices.textTone}
                    />
                  ))}
                </div>
                {sheet.statsPlacement === 'left' && sheet.stats.length > 0 && (
                  <div className="mt-7">
                    <StatsBlock
                      title={sheet.statsTitle}
                      stats={sheet.stats}
                      density={sheet.layoutDensity}
                      columns={sheet.stats.length >= 4 ? 2 : 1}
                      align="center"
                      orphanAlign={sheet.statsOrphanAlign}
                      textTone={slices.textTone}
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-col justify-between h-full">
                <div className={densityClasses.sectionStackGapClass}>
                  {rightSections.map((section) => (
                    <SlicedSection
                      key={section.id}
                      section={section}
                      sheet={sheet}
                      cardVariant={cardVariant}
                      textTone={slices.textTone}
                    />
                  ))}
                </div>
                {sheet.statsPlacement === 'right' && sheet.stats.length > 0 && (
                  <div className="mt-7">
                    <StatsBlock
                      title={sheet.statsTitle}
                      stats={sheet.stats}
                      density={sheet.layoutDensity}
                      columns={sheet.stats.length >= 4 ? 2 : 1}
                      align="center"
                      orphanAlign={sheet.statsOrphanAlign}
                      textTone={slices.textTone}
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-7 flex-1">
              {sheet.statsPlacement === 'left' && sheet.stats.length > 0 && (
                <div className="w-[220px] shrink-0">
                  <StatsBlock
                    title={sheet.statsTitle}
                    stats={sheet.stats}
                    density={sheet.layoutDensity}
                    columns={1}
                    align="left"
                    orphanAlign={sheet.statsOrphanAlign}
                    textTone={slices.textTone}
                  />
                </div>
              )}

              <div
                className="flex-1 min-w-0 grid items-start gap-6"
                style={{
                  gridTemplateColumns: `repeat(${totalColumnUnits}, minmax(0, 1fr))`,
                }}
              >
                {sheet.sections.map((section) => (
                  <div
                    key={section.id}
                    className="min-w-0"
                    style={{
                      gridColumn: `span ${section.columnsCount} / span ${section.columnsCount}`,
                    }}
                  >
                    <SlicedSection
                      section={section}
                      sheet={sheet}
                      cardVariant={cardVariant}
                      textTone={slices.textTone}
                    />
                  </div>
                ))}
              </div>

              {sheet.statsPlacement === 'right' && sheet.stats.length > 0 && (
                <div className="w-[220px] shrink-0">
                  <StatsBlock
                    title={sheet.statsTitle}
                    stats={sheet.stats}
                    density={sheet.layoutDensity}
                    columns={1}
                    align="left"
                    orphanAlign={sheet.statsOrphanAlign}
                    textTone={slices.textTone}
                  />
                </div>
              )}
            </div>
          )}

          {sheet.statsPlacement === 'bottom' && sheet.stats.length > 0 && (
            <div className="mt-8 flex justify-center">
              <StatsBlock
                title={sheet.statsTitle}
                stats={sheet.stats}
                density={sheet.layoutDensity}
                columns={sheet.stats.length >= 4 ? 2 : 1}
                align="center"
                orphanAlign={sheet.statsOrphanAlign}
                textTone={slices.textTone}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
