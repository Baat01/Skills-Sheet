import type { CSSProperties } from 'react';
import type {
  ColumnsCount,
  LayoutDensity,
  OrphanAlign,
  Section,
  SectionOrphanAlign,
} from '../types/sheet';

export interface SectionDensityClasses {
  sectionTitleClass: string;
  sectionTitleMarginClass: string;
  sectionStackGapClass: string;
  gapXPx: number;
  gapYPx: number;
}

export const SECTION_DENSITY_CLASSES: Record<
  LayoutDensity,
  SectionDensityClasses
> = {
  comfortable: {
    sectionTitleClass: 'text-[28px] leading-[1.1]',
    sectionTitleMarginClass: 'mb-3.5',
    sectionStackGapClass: 'space-y-7',
    gapXPx: 20,
    gapYPx: 16,
  },
  compact: {
    sectionTitleClass: 'text-[24px] leading-[1.1]',
    sectionTitleMarginClass: 'mb-2.5',
    sectionStackGapClass: 'space-y-5',
    gapXPx: 16,
    gapYPx: 12,
  },
  'ultra-compact': {
    sectionTitleClass: 'text-[21px] leading-[1.1]',
    sectionTitleMarginClass: 'mb-2',
    sectionStackGapClass: 'space-y-4',
    gapXPx: 12,
    gapYPx: 10,
  },
};

export function getSkillFlexContainerStyle(
  density: LayoutDensity
): CSSProperties {
  const { gapXPx, gapYPx } = SECTION_DENSITY_CLASSES[density];
  return {
    columnGap: `${gapXPx}px`,
    rowGap: `${gapYPx}px`,
    ['--grid-gap' as string]: `${gapXPx}px`,
  };
}

export function getSkillFlexItemStyle(
  columnsCount: ColumnsCount,
  isFeatured?: boolean
): CSSProperties {
  if (isFeatured || columnsCount === 1) {
    return {
      width: '100%',
      flexGrow: 0,
      flexShrink: 0,
    };
  }

  if (columnsCount === 2) {
    return {
      width: 'calc((100% - var(--grid-gap)) / 2)',
      flexGrow: 0,
      flexShrink: 0,
    };
  }

  return {
    width: 'calc((100% - 2 * var(--grid-gap)) / 3)',
    flexGrow: 0,
    flexShrink: 0,
  };
}

export function resolveOrphanJustifyClass(
  sectionAlign?: SectionOrphanAlign,
  sheetAlign?: OrphanAlign
): 'justify-center' | 'justify-start' {
  const resolved: OrphanAlign =
    sectionAlign && sectionAlign !== 'inherit'
      ? sectionAlign
      : (sheetAlign ?? 'center');
  return resolved === 'left' ? 'justify-start' : 'justify-center';
}

function estimateSectionWeight(section: Section): number {
  const skillsWeight = section.skills.reduce((sum, skill) => {
    const descLines = Math.max(
      1,
      skill.description.split('\n').length,
      Math.ceil(skill.description.length / 75)
    );
    const weight = skill.isFeatured
      ? 2.4 + descLines * 0.4
      : 1 + descLines * 0.35;
    return sum + weight;
  }, 0);

  return 1.8 + skillsWeight / section.columnsCount;
}

export function splitSectionsForDoublePage(sections: Section[]): {
  left: Section[];
  right: Section[];
} {
  const left: Section[] = [];
  const right: Section[] = [];
  let leftWeight = 0;
  let rightWeight = 0;

  // 1. Placer d'abord les sections explicitement assignées à gauche ou droite
  const autoSections: Section[] = [];
  for (const section of sections) {
    if (section.columnTarget === 'left') {
      left.push(section);
      leftWeight += estimateSectionWeight(section);
    } else if (section.columnTarget === 'right') {
      right.push(section);
      rightWeight += estimateSectionWeight(section);
    } else {
      autoSections.push(section);
    }
  }

  // 2. Répartir intelligemment les sections "auto" pour équilibrer la hauteur des 2 pages
  for (const section of autoSections) {
    const weight = estimateSectionWeight(section);
    if (leftWeight <= rightWeight) {
      left.push(section);
      leftWeight += weight;
    } else {
      right.push(section);
      rightWeight += weight;
    }
  }

  return { left, right };
}
