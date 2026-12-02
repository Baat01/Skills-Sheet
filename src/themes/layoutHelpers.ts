import type { ColumnsCount, LayoutDensity, Section } from '../types/sheet';

export function getSkillGridColumnsClass(columnsCount: ColumnsCount): string {
  switch (columnsCount) {
    case 1:
      return 'grid-cols-1';
    case 2:
      return 'grid-cols-2';
    case 3:
      return 'grid-cols-3';
  }
}

export interface SectionDensityClasses {
  sectionTitleClass: string;
  sectionTitleMarginClass: string;
  sectionStackGapClass: string;
  skillGridGapClass: string;
}

export const SECTION_DENSITY_CLASSES: Record<
  LayoutDensity,
  SectionDensityClasses
> = {
  comfortable: {
    sectionTitleClass: 'text-[28px] leading-[1.1]',
    sectionTitleMarginClass: 'mb-3.5',
    sectionStackGapClass: 'space-y-7',
    skillGridGapClass: 'gap-x-5 gap-y-4',
  },
  compact: {
    sectionTitleClass: 'text-[24px] leading-[1.1]',
    sectionTitleMarginClass: 'mb-2.5',
    sectionStackGapClass: 'space-y-5',
    skillGridGapClass: 'gap-x-4 gap-y-3',
  },
  'ultra-compact': {
    sectionTitleClass: 'text-[21px] leading-[1.1]',
    sectionTitleMarginClass: 'mb-2',
    sectionStackGapClass: 'space-y-4',
    skillGridGapClass: 'gap-x-3 gap-y-2.5',
  },
};

function estimateSectionWeight(section: Section): number {
  const skillsWeight = section.skills.reduce((sum, skill) => {
    const descLines = Math.max(
      1,
      skill.description.split('\n').length,
      Math.ceil(skill.description.length / 75)
    );
    const weight = skill.isFeatured ? 2.4 + descLines * 0.4 : 1 + descLines * 0.35;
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
