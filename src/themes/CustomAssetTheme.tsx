import { SkillCard } from '../components/canvas/SkillCard';
import { StatsBlock } from '../components/canvas/StatsBlock';
import {
  DEFAULT_CUSTOM_THEME_CONFIG,
  type BackgroundFitMode,
  type CharacterSheet,
  type Section,
} from '../types/sheet';
import {
  SECTION_DENSITY_CLASSES,
  getSkillFlexContainerStyle,
  getSkillFlexItemStyle,
  resolveOrphanJustifyClass,
  splitSectionsForDoublePage,
} from './layoutHelpers';

export interface CustomAssetThemeProps {
  sheet: CharacterSheet;
}

function getObjectFitClass(fitMode: BackgroundFitMode): string {
  switch (fitMode) {
    case 'cover':
      return 'object-cover';
    case 'contain':
      return 'object-contain';
    case 'stretch':
      return 'object-fill';
  }
}

function CustomSectionBlock({
  section,
  sheet,
  textTone,
}: {
  section: Section;
  sheet: CharacterSheet;
  textTone: 'dark' | 'light';
}) {
  const density = sheet.layoutDensity;
  const densityClasses = SECTION_DENSITY_CLASSES[density];
  const orphanJustifyClass = resolveOrphanJustifyClass(
    section.orphanAlign,
    sheet.orphanAlign
  );
  const titleColorClass =
    textTone === 'light' ? 'text-parchment-100' : 'text-[#140f0b]';
  const emptyColorClass =
    textTone === 'light' ? 'text-parchment-200/70' : 'text-[#6d5940]';

  return (
    <section className="min-w-0">
      <h2
        className={[
          'font-display font-small-caps font-semibold tracking-[0.04em]',
          densityClasses.sectionTitleClass,
          densityClasses.sectionTitleMarginClass,
          titleColorClass,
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
              variant="neutral"
              textTone={textTone}
              style={getSkillFlexItemStyle(
                section.columnsCount,
                skill.isFeatured
              )}
            />
          ))}
        </div>
      ) : (
        <p className={`text-xs italic py-2 ${emptyColorClass}`}>
          Aucune compétence dans cette section.
        </p>
      )}
    </section>
  );
}

export function CustomAssetTheme({ sheet }: CustomAssetThemeProps) {
  const config = sheet.customThemeConfig ?? DEFAULT_CUSTOM_THEME_CONFIG;
  const densityClasses = SECTION_DENSITY_CLASSES[sheet.layoutDensity];

  const hasExplicitLeftOrRight = sheet.sections.some(
    (s) => s.columnTarget === 'left' || s.columnTarget === 'right'
  );
  const useDoublePage = hasExplicitLeftOrRight && sheet.sections.length <= 4;

  const { left: leftSections, right: rightSections } =
    splitSectionsForDoublePage(sheet.sections);

  const totalColumnUnits = Math.max(
    1,
    sheet.sections.reduce((sum, section) => sum + section.columnsCount, 0)
  );

  const fitClass = getObjectFitClass(config.fitMode);
  const opacityRatio = Math.max(0, Math.min(100, config.opacity)) / 100;
  const brightnessPercent = Math.max(10, Math.min(200, config.brightness));
  const overlayTone = config.overlayTone ?? 'light';
  const overlayOpacityRatio =
    Math.max(0, Math.min(90, config.overlayOpacity ?? 0)) / 100;
  const textTone: 'dark' | 'light' = overlayTone === 'dark' ? 'light' : 'dark';
  const overlayColor =
    overlayTone === 'dark'
      ? `rgba(10, 12, 18, ${overlayOpacityRatio})`
      : `rgba(244, 236, 218, ${overlayOpacityRatio})`;

  return (
    <div
      className="w-[1480px] px-9 pt-6 pb-10 select-none"
      style={{
        background:
          'radial-gradient(ellipse at 50% 0%, #141824 0%, #07090f 65%, #020305 100%)',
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

      <div
        className="relative w-full min-h-[780px] rounded-[8px] overflow-hidden border border-[#6e5c44]/60"
        style={{
          backgroundColor: overlayTone === 'dark' ? '#12151f' : '#e3d6bc',
          boxShadow: '0 24px 56px rgba(0, 0, 0, 0.82)',
        }}
      >
        {/* Couche image de fond personnalisée (ou texture parchemin par défaut si non importée) */}
        {sheet.customBackgroundUrl ? (
          <div
            className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
            aria-hidden="true"
          >
            <img
              src={sheet.customBackgroundUrl}
              alt=""
              className={`w-full h-full block ${fitClass}`}
              style={{
                opacity: opacityRatio,
                filter: `brightness(${brightnessPercent}%)`,
              }}
            />
          </div>
        ) : (
          <div
            className="pointer-events-none absolute inset-0 z-0"
            style={{
              opacity: opacityRatio,
              filter: `brightness(${brightnessPercent}%)`,
              backgroundImage:
                overlayTone === 'dark'
                  ? [
                      'radial-gradient(ellipse at 50% 20%, rgba(71, 85, 105, 0.25) 0%, transparent 60%)',
                      'linear-gradient(180deg, #1a1f2e 0%, #131722 50%, #0d1018 100%)',
                    ].join(', ')
                  : [
                      'radial-gradient(ellipse at 50% 20%, rgba(255, 250, 238, 0.45) 0%, transparent 60%)',
                      'linear-gradient(180deg, #e7dbc2 0%, #dfd0b1 50%, #d2be96 100%)',
                    ].join(', '),
            }}
            aria-hidden="true"
          />
        )}

        {/* Voile de contraste configurable pour préserver la lisibilité du texte */}
        {overlayOpacityRatio > 0 && (
          <div
            className="pointer-events-none absolute inset-0 z-[1]"
            style={{ backgroundColor: overlayColor }}
            aria-hidden="true"
          />
        )}

        {/* Contenu avec marges intérieures personnalisables */}
        <div
          className="relative z-10 min-h-[780px] flex flex-col justify-between"
          style={{
            paddingTop: `${config.padding.top}px`,
            paddingRight: `${config.padding.right}px`,
            paddingBottom: `${config.padding.bottom}px`,
            paddingLeft: `${config.padding.left}px`,
          }}
        >
          {useDoublePage ? (
            <div className="grid grid-cols-2 gap-12 items-start flex-1">
              <div className="flex flex-col justify-between h-full">
                <div className={densityClasses.sectionStackGapClass}>
                  {leftSections.map((section) => (
                    <CustomSectionBlock
                      key={section.id}
                      section={section}
                      sheet={sheet}
                      textTone={textTone}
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
                      textTone={textTone}
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-col justify-between h-full">
                <div className={densityClasses.sectionStackGapClass}>
                  {rightSections.map((section) => (
                    <CustomSectionBlock
                      key={section.id}
                      section={section}
                      sheet={sheet}
                      textTone={textTone}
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
                      textTone={textTone}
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
                    textTone={textTone}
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
                    <CustomSectionBlock
                      section={section}
                      sheet={sheet}
                      textTone={textTone}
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
                    textTone={textTone}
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
                textTone={textTone}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
