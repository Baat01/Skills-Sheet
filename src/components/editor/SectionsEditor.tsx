import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useActiveSheet, useSheetStore } from '../../store/useSheetStore';
import {
  distributeSheetByPages,
  getPageLabel,
} from '../../themes/layoutHelpers';
import {
  resolveSkillCompact,
  type ColumnsCount,
  type SectionOrphanAlign,
} from '../../types/sheet';
import type { LocalCapabilities } from '../../utils/localDiskSync';
import { FontScaleControl } from './FontScaleControl';
import { IconUploader } from './IconUploader';
import { PagesManager } from './PagesManager';

export interface SkillFocusRequest {
  sectionId: string;
  skillId: string;
  nonce: number;
}

export interface SectionsEditorProps {
  localCapabilities?: LocalCapabilities;
  focusRequest?: SkillFocusRequest | null;
  activePageIndex: number;
  onFocusPage: (pageIndex: number) => void;
}

const COLUMNS_COUNT_OPTIONS: readonly ColumnsCount[] = [1, 2, 3, 4];

const SECTION_ORPHAN_ALIGN_OPTIONS: readonly {
  value: SectionOrphanAlign;
  label: string;
}[] = [
  { value: 'inherit', label: 'Hériter' },
  { value: 'center', label: 'Centré' },
  { value: 'left', label: 'À gauche' },
];

export function SectionsEditor({
  localCapabilities,
  focusRequest,
  activePageIndex,
  onFocusPage,
}: SectionsEditorProps) {
  const sheet = useActiveSheet();
  const savedSkills = useSheetStore((state) => state.savedSkills);

  const addSection = useSheetStore((state) => state.addSection);
  const updateSection = useSheetStore((state) => state.updateSection);
  const moveSectionToPage = useSheetStore((state) => state.moveSectionToPage);
  const setSectionOrphanAlign = useSheetStore(
    (state) => state.setSectionOrphanAlign
  );
  const setSectionTitleFontScale = useSheetStore(
    (state) => state.setSectionTitleFontScale
  );
  const setSectionDescFontScale = useSheetStore(
    (state) => state.setSectionDescFontScale
  );
  const deleteSection = useSheetStore((state) => state.deleteSection);
  const reorderSection = useSheetStore((state) => state.reorderSection);

  const addSkill = useSheetStore((state) => state.addSkill);
  const updateSkill = useSheetStore((state) => state.updateSkill);
  const toggleSkillCompact = useSheetStore(
    (state) => state.toggleSkillCompact
  );
  const setSkillTitleFontScale = useSheetStore(
    (state) => state.setSkillTitleFontScale
  );
  const setSkillDescFontScale = useSheetStore(
    (state) => state.setSkillDescFontScale
  );
  const duplicateSkill = useSheetStore((state) => state.duplicateSkill);
  const deleteSkill = useSheetStore((state) => state.deleteSkill);
  const reorderSkill = useSheetStore((state) => state.reorderSkill);
  const moveSkillToSection = useSheetStore((state) => state.moveSkillToSection);

  const saveSkillToLibrary = useSheetStore((state) => state.saveSkillToLibrary);
  const deleteSavedSkill = useSheetStore((state) => state.deleteSavedSkill);
  const insertSavedSkillIntoSection = useSheetStore(
    (state) => state.insertSavedSkillIntoSection
  );

  const [openSections, setOpenSections] = useState<Record<string, boolean>>(
    () => {
      const firstId = sheet.sections[0]?.id;
      return firstId ? { [firstId]: true } : {};
    }
  );
  const [skillIconErrors, setSkillIconErrors] = useState<
    Record<string, string | null>
  >({});
  const [recentlySavedSkillId, setRecentlySavedSkillId] = useState<
    string | null
  >(null);
  const [libraryPickerSectionId, setLibraryPickerSectionId] = useState<
    string | null
  >(null);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [highlightedSkillId, setHighlightedSkillId] = useState<string | null>(
    null
  );

  const skillCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const skillNameInputRefs = useRef<Record<string, HTMLInputElement | null>>(
    {}
  );

  // Quand on change de fiche, ouvrir automatiquement sa première section
  useEffect(() => {
    const firstId = sheet.sections[0]?.id;
    setOpenSections(firstId ? { [firstId]: true } : {});
    setSkillIconErrors({});
    setLibraryPickerSectionId(null);
    setLibraryQuery('');
    setHighlightedSkillId(null);
  }, [sheet.id]);

  // Ouverture automatique de section, défilement fluide, surbrillance (~1,5 s) et focus depuis un clic sur le canvas
  useEffect(() => {
    if (!focusRequest) return;
    const { sectionId, skillId } = focusRequest;

    setOpenSections((prev) =>
      prev[sectionId] ? prev : { ...prev, [sectionId]: true }
    );
    setHighlightedSkillId(skillId);

    const scrollTimer = window.setTimeout(() => {
      const cardEl = skillCardRefs.current[skillId];
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      const inputEl = skillNameInputRefs.current[skillId];
      if (inputEl) {
        inputEl.focus({ preventScroll: true });
      }
    }, 120);

    const clearTimer = window.setTimeout(() => {
      setHighlightedSkillId((current) =>
        current === skillId ? null : current
      );
    }, 1600);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focusRequest]);

  useEffect(() => {
    if (!recentlySavedSkillId) return;
    const timer = window.setTimeout(() => setRecentlySavedSkillId(null), 1600);
    return () => window.clearTimeout(timer);
  }, [recentlySavedSkillId]);

  const filteredSavedSkills = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    if (!q) return savedSkills;
    return savedSkills.filter((item) => {
      const inName = item.name.toLowerCase().includes(q);
      const inDesc = item.description.toLowerCase().includes(q);
      const inTags = item.tags?.some((tag) => tag.toLowerCase().includes(q));
      return inName || inDesc || Boolean(inTags);
    });
  }, [savedSkills, libraryQuery]);

  const distributed = useMemo(() => distributeSheetByPages(sheet), [sheet]);

  const toggleSection = (sectionId: string) => {
    const nextOpen = !openSections[sectionId];
    setOpenSections((prev) => ({
      ...prev,
      [sectionId]: nextOpen,
    }));
    if (nextOpen) {
      const targetPage = distributed.sectionPageMap.get(sectionId);
      if (targetPage !== undefined) {
        onFocusPage(targetPage);
      }
    }
  };

  const allOpen =
    sheet.sections.length > 0 &&
    sheet.sections.every((section) => Boolean(openSections[section.id]));

  const handleToggleAll = () => {
    if (allOpen) {
      setOpenSections({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const section of sheet.sections) {
      next[section.id] = true;
    }
    setOpenSections(next);
  };

  const handleAddSection = () => {
    const clampedPage = Math.max(
      0,
      Math.min(activePageIndex, distributed.pages.length - 1)
    );
    const newId = addSection({
      title: 'Nouvelle section :',
      columnTarget: distributed.isDoublePage
        ? clampedPage % 2 === 0
          ? 'left'
          : 'right'
        : 'auto',
      pageIndex: clampedPage,
      columnsCount: 2,
    });
    setOpenSections((prev) => ({ ...prev, [newId]: true }));
  };

  const handleAddSkill = (sectionId: string) => {
    addSkill(sectionId, {
      name: 'Nouvelle compétence',
      description: 'Description de la compétence.',
      iconDataUrl: null,
    });
    setOpenSections((prev) => ({ ...prev, [sectionId]: true }));
  };

  const handleToggleLibraryPicker = (sectionId: string) => {
    if (libraryPickerSectionId === sectionId) {
      setLibraryPickerSectionId(null);
    } else {
      setLibraryPickerSectionId(sectionId);
      setLibraryQuery('');
    }
  };

  const totalSkills = sheet.sections.reduce(
    (sum, section) => sum + section.skills.length,
    0
  );

  return (
    <div className="space-y-3">
      {/* Gestionnaire multi-pages */}
      <PagesManager
        activePageIndex={activePageIndex}
        onSelectPage={onFocusPage}
      />

      {/* En-tête récapitulatif + déplier/replier tout */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Layers className="w-3.5 h-3.5 text-amber-400" />
          <span>
            {sheet.sections.length} section
            {sheet.sections.length > 1 ? 's' : ''} · {totalSkills} comp.
          </span>
        </div>

        {sheet.sections.length > 0 && (
          <button
            type="button"
            onClick={handleToggleAll}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 transition-colors"
          >
            {allOpen ? (
              <>
                <ChevronsDownUp className="w-3.5 h-3.5" />
                Tout replier
              </>
            ) : (
              <>
                <ChevronsUpDown className="w-3.5 h-3.5" />
                Tout déplier
              </>
            )}
          </button>
        )}
      </div>

      {/* Liste des sections en accordéons repliables */}
      {sheet.sections.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center space-y-2">
          <p className="text-xs text-slate-400">
            Cette fiche ne contient aucune section.
          </p>
          <button
            type="button"
            onClick={handleAddSection}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/20 border border-amber-500/40 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/30 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Créer une première section
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {sheet.sections.map((section, sectionIndex) => {
            const isOpen = Boolean(openSections[section.id]);
            const isLibraryOpen = libraryPickerSectionId === section.id;
            const resolvedPageIdx =
              distributed.sectionPageMap.get(section.id) ?? 0;
            const targetShort =
              section.pageIndex === undefined &&
              section.columnTarget === 'auto' &&
              distributed.isDoublePage
                ? 'Auto'
                : distributed.isDoublePage
                  ? `P${resolvedPageIdx + 1}(${resolvedPageIdx % 2 === 0 ? 'G' : 'D'})`
                  : `P${resolvedPageIdx + 1}`;

            return (
              <div
                key={section.id}
                className="rounded-lg border border-slate-800/90 bg-slate-900/50 overflow-hidden"
              >
                {/* En-tête d'accordéon de la section */}
                <div className="flex items-center justify-between gap-1 px-2.5 py-2 bg-slate-900/90">
                  <button
                    type="button"
                    onClick={() => toggleSection(section.id)}
                    aria-expanded={isOpen}
                    className="min-w-0 flex-1 flex items-center gap-2 text-left group"
                  >
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-amber-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-200 shrink-0" />
                    )}
                    <span className="truncate font-display text-xs font-semibold tracking-wide text-parchment-100">
                      {section.title || 'Section sans titre'}
                    </span>
                    <span className="shrink-0 rounded-full bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
                      {section.skills.length}
                    </span>
                    <span className="shrink-0 text-[10px] text-slate-500 font-mono">
                      {targetShort}·{section.columnsCount}c
                    </span>
                    {(() => {
                      const tPct = Math.round(
                        (section.titleFontScale ?? section.fontScale ?? 1) * 100
                      );
                      const dPct = Math.round(
                        (section.descFontScale ?? section.fontScale ?? 1) * 100
                      );
                      if (tPct === 100 && dPct === 100) return null;
                      return (
                        <span className="shrink-0 rounded bg-amber-500/15 px-1 text-[9.5px] font-mono text-amber-300">
                          {tPct === dPct ? `${tPct}%` : `T${tPct}/A${dPct}`}
                        </span>
                      );
                    })()}
                  </button>

                  <div className="flex items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => reorderSection(section.id, 'up')}
                      disabled={sectionIndex === 0}
                      title="Monter la section"
                      aria-label="Monter la section"
                      className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => reorderSection(section.id, 'down')}
                      disabled={sectionIndex === sheet.sections.length - 1}
                      title="Descendre la section"
                      aria-label="Descendre la section"
                      className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSection(section.id)}
                      title="Supprimer la section"
                      aria-label={`Supprimer la section ${section.title}`}
                      className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Corps déplié de la section */}
                {isOpen && (
                  <div className="border-t border-slate-800/80 p-3 space-y-3">
                    {/* Paramètres de la section */}
                    <div className="space-y-2.5 pb-2.5 border-b border-slate-800/70">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-400 mb-1">
                          Titre de la section
                        </label>
                        <input
                          type="text"
                          value={section.title}
                          onChange={(e) =>
                            updateSection(section.id, { title: e.target.value })
                          }
                          placeholder="Ex : Passives :"
                          className="w-full rounded-md border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs font-display tracking-wide text-parchment-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label
                            htmlFor={`section-page-${section.id}`}
                            className="block text-[10px] font-medium text-slate-500 mb-1"
                          >
                            Page cible
                          </label>
                          <select
                            id={`section-page-${section.id}`}
                            data-section-page-select={section.id}
                            value={
                              section.pageIndex !== undefined
                                ? String(section.pageIndex)
                                : distributed.isDoublePage &&
                                    section.columnTarget === 'auto'
                                  ? 'auto'
                                  : String(resolvedPageIdx)
                            }
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === 'auto') {
                                moveSectionToPage(section.id, undefined);
                                onFocusPage(0);
                              } else {
                                const nextPageIdx = Number.parseInt(raw, 10);
                                if (Number.isFinite(nextPageIdx)) {
                                  moveSectionToPage(section.id, nextPageIdx);
                                  onFocusPage(nextPageIdx);
                                }
                              }
                            }}
                            aria-label={`Page cible de ${section.title}`}
                            className="w-full rounded border border-slate-800 bg-slate-950/90 px-2 py-1 text-[11px] text-amber-200 focus:border-amber-500/70 focus:outline-none"
                          >
                            {distributed.isDoublePage && (
                              <option value="auto">Auto (P1–P2)</option>
                            )}
                            {distributed.pages.map((page, pageIdx) => (
                              <option key={page.id} value={String(pageIdx)}>
                                {getPageLabel(
                                  pageIdx,
                                  page,
                                  distributed.isDoublePage,
                                  false
                                )}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <span className="block text-[10px] font-medium text-slate-500 mb-1">
                            Colonnes internes
                          </span>
                          <div className="grid grid-cols-4 gap-0.5 rounded border border-slate-800 bg-slate-950/90 p-0.5">
                            {COLUMNS_COUNT_OPTIONS.map((count) => (
                              <button
                                key={count}
                                type="button"
                                data-section-cols={count}
                                onClick={() =>
                                  updateSection(section.id, {
                                    columnsCount: count,
                                  })
                                }
                                className={[
                                  'rounded py-1 text-[11px] font-mono transition-colors',
                                  section.columnsCount === count
                                    ? 'bg-slate-800 text-amber-200 font-semibold'
                                    : 'text-slate-400 hover:text-slate-200',
                                ].join(' ')}
                              >
                                {count}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Alignement des compétences orphelines de la section */}
                      <div>
                        <span className="block text-[10px] font-medium text-slate-500 mb-1">
                          Alignement orphelins
                        </span>
                        <div
                          role="group"
                          aria-label={`Alignement des orphelins de ${section.title}`}
                          className="grid grid-cols-3 gap-0.5 rounded border border-slate-800 bg-slate-950/90 p-0.5"
                        >
                          {SECTION_ORPHAN_ALIGN_OPTIONS.map((option) => {
                            const currentAlign =
                              section.orphanAlign ?? 'inherit';
                            return (
                              <button
                                key={option.value}
                                type="button"
                                onClick={() =>
                                  setSectionOrphanAlign(
                                    section.id,
                                    option.value
                                  )
                                }
                                className={[
                                  'rounded py-1 text-[11px] transition-colors',
                                  currentAlign === option.value
                                    ? 'bg-slate-800 text-amber-200 font-medium'
                                    : 'text-slate-400 hover:text-slate-200',
                                ].join(' ')}
                              >
                                {option.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Taille de police de la section (Titre & Texte séparés) */}
                      <div className="space-y-1.5 pt-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-amber-200/80">
                            Taille titres section
                          </span>
                          <FontScaleControl
                            prefix="T"
                            value={section.titleFontScale ?? section.fontScale}
                            onChange={(scale) =>
                              setSectionTitleFontScale(section.id, scale)
                            }
                            label={`Taille des titres de ${section.title}`}
                            compact
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-400">
                            Taille texte section
                          </span>
                          <FontScaleControl
                            prefix="A"
                            value={section.descFontScale ?? section.fontScale}
                            onChange={(scale) =>
                              setSectionDescFontScale(section.id, scale)
                            }
                            label={`Taille des descriptions de ${section.title}`}
                            compact
                          />
                        </div>
                      </div>
                    </div>

                    {/* Liste des compétences de la section */}
                    <div className="space-y-2.5">
                      {section.skills.length === 0 ? (
                        <p className="rounded border border-dashed border-slate-800 bg-slate-950/40 px-3 py-2.5 text-center text-[11px] text-slate-500">
                          Aucune compétence dans cette section.
                        </p>
                      ) : (
                        section.skills.map((skill, skillIndex) => {
                          const isFeatured = Boolean(skill.isFeatured);
                          const isSkillCompact = resolveSkillCompact(
                            skill,
                            sheet
                          );
                          const isJustSaved = recentlySavedSkillId === skill.id;
                          const isHighlighted = highlightedSkillId === skill.id;
                          return (
                            <div
                              key={skill.id}
                              ref={(el) => {
                                skillCardRefs.current[skill.id] = el;
                              }}
                              data-editor-skill-id={skill.id}
                              data-highlighted={isHighlighted ? 'true' : undefined}
                              className={[
                                'rounded-md border p-2.5 space-y-2 transition-all duration-300',
                                isHighlighted
                                  ? 'border-amber-400 bg-amber-500/15 ring-2 ring-amber-400/90 shadow-[0_0_22px_rgba(251,191,36,0.28)]'
                                  : isFeatured
                                    ? 'border-amber-500/45 bg-amber-950/15'
                                    : 'border-slate-800/90 bg-slate-950/70',
                              ].join(' ')}
                            >
                              {/* Ligne supérieure : Icône 160x160 + Nom + Actions */}
                              <div className="flex items-start gap-2.5">
                                <IconUploader
                                  value={skill.iconDataUrl}
                                  skillId={skill.id}
                                  skillName={skill.name}
                                  skillDescription={skill.description}
                                  sheetTheme={sheet.theme}
                                  localCapabilities={localCapabilities}
                                  onChange={(iconDataUrl) =>
                                    updateSkill(section.id, skill.id, {
                                      iconDataUrl,
                                    })
                                  }
                                  onErrorChange={(err) =>
                                    setSkillIconErrors((prev) => ({
                                      ...prev,
                                      [skill.id]: err,
                                    }))
                                  }
                                />

                                <div className="min-w-0 flex-1 space-y-1.5">
                                  <input
                                    ref={(el) => {
                                      skillNameInputRefs.current[skill.id] = el;
                                    }}
                                    type="text"
                                    value={skill.name}
                                    onChange={(e) =>
                                      updateSkill(section.id, skill.id, {
                                        name: e.target.value,
                                      })
                                    }
                                    placeholder="Nom de la compétence"
                                    aria-label="Nom de la compétence"
                                    className="w-full rounded border border-slate-800 bg-slate-900/90 px-2 py-1 text-xs font-display font-semibold tracking-wide text-parchment-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
                                  />

                                  <div className="flex items-center justify-between gap-1 flex-wrap">
                                    <div className="flex items-center gap-1 flex-wrap">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateSkill(section.id, skill.id, {
                                            isFeatured: !isFeatured,
                                          })
                                        }
                                        title="Compétence signature (pleine largeur)"
                                        className={[
                                          'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors',
                                          isFeatured
                                            ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                                            : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200',
                                        ].join(' ')}
                                      >
                                        <Sparkles className="w-3 h-3" />
                                        Signature
                                      </button>

                                      <label
                                        title="Afficher cette compétence en carte compacte avec détail en pop-up au clic"
                                        className={[
                                          'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer transition-colors select-none',
                                          isSkillCompact
                                            ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                            : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200',
                                        ].join(' ')}
                                      >
                                        <input
                                          type="checkbox"
                                          data-skill-compact-toggle={skill.id}
                                          checked={isSkillCompact}
                                          onChange={(e) =>
                                            toggleSkillCompact(
                                              section.id,
                                              skill.id,
                                              e.target.checked
                                            )
                                          }
                                          className="w-3 h-3 rounded border-slate-700 bg-slate-950 accent-sky-400 cursor-pointer"
                                        />
                                        <span>Compact (pop-up)</span>
                                      </label>
                                    </div>

                                    <div className="flex items-center">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          saveSkillToLibrary({
                                            name: skill.name,
                                            description: skill.description,
                                            iconDataUrl: skill.iconDataUrl,
                                          });
                                          setRecentlySavedSkillId(skill.id);
                                        }}
                                        title="Sauvegarder dans la bibliothèque"
                                        aria-label={`Sauvegarder ${skill.name} dans la bibliothèque`}
                                        className={[
                                          'p-1 rounded transition-colors',
                                          isJustSaved
                                            ? 'text-emerald-400 bg-emerald-950/50'
                                            : 'text-slate-400 hover:text-amber-300 hover:bg-slate-800',
                                        ].join(' ')}
                                      >
                                        {isJustSaved ? (
                                          <BookmarkCheck className="w-3.5 h-3.5" />
                                        ) : (
                                          <Bookmark className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          reorderSkill(
                                            section.id,
                                            skill.id,
                                            'up'
                                          )
                                        }
                                        disabled={skillIndex === 0}
                                        title="Monter la compétence"
                                        aria-label="Monter la compétence"
                                        className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                                      >
                                        <ChevronUp className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          reorderSkill(
                                            section.id,
                                            skill.id,
                                            'down'
                                          )
                                        }
                                        disabled={
                                          skillIndex ===
                                          section.skills.length - 1
                                        }
                                        title="Descendre la compétence"
                                        aria-label="Descendre la compétence"
                                        className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                                      >
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          duplicateSkill(section.id, skill.id)
                                        }
                                        title="Dupliquer la compétence"
                                        aria-label={`Dupliquer ${skill.name}`}
                                        className="p-1 rounded text-slate-400 hover:text-amber-200 hover:bg-slate-800 transition-colors"
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          deleteSkill(section.id, skill.id)
                                        }
                                        title="Supprimer la compétence"
                                        aria-label={`Supprimer ${skill.name}`}
                                        className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Retour d'erreur icône pleine largeur */}
                              {skillIconErrors[skill.id] && (
                                <p
                                  role="alert"
                                  className="rounded border border-rose-500/30 bg-rose-950/30 px-2 py-1 text-[11px] leading-snug text-rose-300"
                                >
                                  {skillIconErrors[skill.id]}
                                </p>
                              )}

                              {/* Courte description (aperçu carte en mode compact) */}
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <label className="block text-[10px] font-medium text-slate-400">
                                    Courte description (aperçu carte)
                                  </label>
                                  {isSkillCompact && (
                                    <span className="text-[9.5px] font-medium text-sky-300">
                                      Actif en compact
                                    </span>
                                  )}
                                </div>
                                <textarea
                                  rows={2}
                                  data-skill-short-desc={skill.id}
                                  value={skill.shortDescription ?? ''}
                                  onChange={(e) =>
                                    updateSkill(section.id, skill.id, {
                                      shortDescription: e.target.value,
                                    })
                                  }
                                  placeholder="Ex : 2d6 dégâts de terre (optionnel, affiché en mode compact)…"
                                  aria-label={`Courte description de ${skill.name || 'la compétence'}`}
                                  className={[
                                    'w-full rounded border bg-slate-900/90 px-2 py-1 text-[11px] leading-snug text-slate-200 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none resize-y',
                                    isSkillCompact
                                      ? 'border-sky-500/40'
                                      : 'border-slate-800',
                                  ].join(' ')}
                                />
                              </div>

                              {/* Description multiligne complète */}
                              <div className="space-y-1">
                                <label className="block text-[10px] font-medium text-slate-500">
                                  Description complète
                                </label>
                                <textarea
                                  rows={3}
                                  value={skill.description}
                                  onChange={(e) =>
                                    updateSkill(section.id, skill.id, {
                                      description: e.target.value,
                                    })
                                  }
                                  placeholder="Description complète de la compétence (Entrée pour un retour à la ligne)…"
                                  aria-label={`Description de ${skill.name || 'la compétence'}`}
                                  className="w-full rounded border border-slate-800 bg-slate-900/90 px-2 py-1.5 text-xs leading-relaxed text-slate-200 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none resize-y"
                                />
                              </div>

                              {/* Pied de carte compétence : taille Titre & Texte + déplacement inter-sections */}
                              <div className="space-y-1.5 pt-0.5">
                                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                                  <div className="flex items-center gap-1">
                                    <span className="text-[10px] text-amber-200/75">
                                      Titre
                                    </span>
                                    <FontScaleControl
                                      prefix="T"
                                      value={
                                        skill.titleFontScale ?? skill.fontScale
                                      }
                                      onChange={(scale) =>
                                        setSkillTitleFontScale(
                                          section.id,
                                          skill.id,
                                          scale
                                        )
                                      }
                                      label={`Taille du titre de ${skill.name}`}
                                      compact
                                    />
                                  </div>

                                  <div className="flex items-center gap-1">
                                    <span className="text-[10px] text-slate-400">
                                      Texte
                                    </span>
                                    <FontScaleControl
                                      prefix="A"
                                      value={
                                        skill.descFontScale ?? skill.fontScale
                                      }
                                      onChange={(scale) =>
                                        setSkillDescFontScale(
                                          section.id,
                                          skill.id,
                                          scale
                                        )
                                      }
                                      label={`Taille de la description de ${skill.name}`}
                                      compact
                                    />
                                  </div>
                                </div>

                                {sheet.sections.length > 1 && (
                                  <div className="flex items-center justify-end gap-1.5">
                                    <label className="text-[10px] text-slate-500">
                                      Section :
                                    </label>
                                    <select
                                      value={section.id}
                                      onChange={(e) => {
                                        const destinationId = e.target.value;
                                        if (destinationId !== section.id) {
                                          moveSkillToSection(
                                            section.id,
                                            destinationId,
                                            skill.id
                                          );
                                          setOpenSections((prev) => ({
                                            ...prev,
                                            [destinationId]: true,
                                          }));
                                        }
                                      }}
                                      aria-label={`Déplacer ${skill.name} vers une autre section`}
                                      className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-300 focus:border-amber-500/70 focus:outline-none max-w-[160px]"
                                    >
                                      {sheet.sections.map((targetSec) => (
                                        <option
                                          key={targetSec.id}
                                          value={targetSec.id}
                                        >
                                          {targetSec.title ||
                                            'Section sans titre'}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Sélecteur filtrable de la bibliothèque de compétences */}
                    {isLibraryOpen && (
                      <div className="rounded-md border border-amber-500/40 bg-slate-950/95 p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                            <BookMarked className="w-3.5 h-3.5 text-amber-400" />
                            Bibliothèque ({savedSkills.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => setLibraryPickerSectionId(null)}
                            aria-label="Fermer la bibliothèque"
                            className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="search"
                            value={libraryQuery}
                            onChange={(e) => setLibraryQuery(e.target.value)}
                            placeholder="Rechercher par nom…"
                            aria-label="Rechercher dans la bibliothèque de compétences"
                            className="w-full rounded border border-slate-800 bg-slate-900 pl-7 pr-2 py-1 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500/70 focus:outline-none"
                          />
                        </div>

                        {filteredSavedSkills.length === 0 ? (
                          <p className="py-3 text-center text-[11px] text-slate-500">
                            {savedSkills.length === 0
                              ? "Aucune compétence enregistrée. Cliquez sur l'icône signet d'une compétence pour l'ajouter ici."
                              : 'Aucun résultat pour cette recherche.'}
                          </p>
                        ) : (
                          <div className="max-h-52 overflow-y-auto editor-scrollbar space-y-1.5 pr-0.5">
                            {filteredSavedSkills.map((saved) => (
                              <div
                                key={saved.id}
                                className="flex items-center gap-2 rounded border border-slate-800 bg-slate-900/80 p-1.5 hover:border-amber-500/40 transition-colors"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    insertSavedSkillIntoSection(
                                      section.id,
                                      saved.id
                                    );
                                    setLibraryPickerSectionId(null);
                                  }}
                                  className="min-w-0 flex-1 flex items-center gap-2 text-left"
                                  title={`Insérer « ${saved.name} » dans ${section.title}`}
                                >
                                  <div className="w-8 h-8 rounded border border-slate-700 bg-slate-950 overflow-hidden shrink-0 flex items-center justify-center">
                                    {saved.iconDataUrl ? (
                                      <img
                                        src={saved.iconDataUrl}
                                        alt={saved.name}
                                        className="w-full h-full object-cover block"
                                      />
                                    ) : (
                                      <Sparkles className="w-3.5 h-3.5 text-slate-600" />
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate font-display text-[11px] font-semibold text-parchment-100">
                                      {saved.name}
                                    </p>
                                    <p className="truncate text-[10px] text-slate-400">
                                      {saved.description.replace(/\n/g, ' ')}
                                    </p>
                                  </div>
                                  <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                                    + Insérer
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => deleteSavedSkill(saved.id)}
                                  title="Supprimer de la bibliothèque"
                                  aria-label={`Supprimer ${saved.name} de la bibliothèque`}
                                  className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 shrink-0 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Boutons d'ajout dans cette section */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAddSkill(section.id)}
                        className="inline-flex items-center justify-center gap-1 rounded-md border border-dashed border-slate-700 bg-slate-950/60 px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:border-amber-500/50 hover:text-amber-200 hover:bg-slate-900 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span>Ajouter</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleLibraryPicker(section.id)}
                        className={[
                          'inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors',
                          isLibraryOpen
                            ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                            : 'border-dashed border-slate-700 bg-slate-950/60 text-slate-300 hover:border-amber-500/50 hover:text-amber-200 hover:bg-slate-900',
                        ].join(' ')}
                      >
                        <BookMarked className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Depuis biblio</span>
                        {savedSkills.length > 0 && (
                          <span className="rounded-full bg-slate-800 px-1.5 text-[10px] font-mono text-amber-200">
                            {savedSkills.length}
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Bouton global d'ajout de section */}
      <button
        type="button"
        onClick={handleAddSection}
        className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 hover:border-amber-500/55 transition-colors"
      >
        <Plus className="w-4 h-4" />
        Ajouter une section
      </button>
    </div>
  );
}
