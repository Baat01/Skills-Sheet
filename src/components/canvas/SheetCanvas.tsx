import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { ChevronLeft, ChevronRight, Mouse } from 'lucide-react';
import { GrimoirePageSurface } from '../../themes/GrimoireTheme';
import {
  distributeSheetByPages,
  getPageLabel,
} from '../../themes/layoutHelpers';
import { getThemeDefinition } from '../../themes/registry';
import type { CharacterSheet } from '../../types/sheet';
import { CanvasInteractionProvider } from './CanvasInteractionContext';
import { ThemeRenderer } from './ThemeRenderer';

export interface SheetCanvasProps {
  sheet: CharacterSheet;
  zoom: number;
  fitToScreen: boolean;
  activePageIndex: number;
  onChangePageIndex: (nextPageIndex: number) => void;
  readOnly?: boolean;
  isMobileViewport?: boolean;
  onEffectiveZoomChange?: (effectiveZoom: number) => void;
  onSelectSkill?: (sectionId: string, skillId: string) => void;
  onSelectStats?: () => void;
  sheetRef?: RefObject<HTMLDivElement | null>;
}

const VIEWPORT_PADDING = 48;
const WHEEL_DEBOUNCE_MS = 450;
const PAGE_TURN_DURATION_MS = 500;
const SWIPE_THRESHOLD_PX = 50;

interface PageTurnState {
  direction: 'next' | 'prev';
  fromView: number;
  toView: number;
  nonce: number;
}

interface OverlayBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  if (target.closest('[role="dialog"]')) {
    return true;
  }
  return false;
}

export function SheetCanvas({
  sheet,
  zoom,
  fitToScreen,
  activePageIndex,
  onChangePageIndex,
  readOnly = false,
  isMobileViewport = false,
  onEffectiveZoomChange,
  onSelectSkill,
  onSelectStats,
  sheetRef,
}: SheetCanvasProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const distributed = useMemo(() => distributeSheetByPages(sheet), [sheet]);
  const themeDef = useMemo(() => getThemeDefinition(sheet), [sheet]);
  const isGrimoire3DEligible = themeDef.kind === 'procedural-grimoire';

  const isDoublePageView = distributed.isDoublePage && !isMobileViewport;
  const totalPages = distributed.pages.length;
  const totalViews = isDoublePageView
    ? distributed.spreadCount
    : totalPages;

  const clampedPageIndex = Math.max(0, Math.min(activePageIndex, totalPages - 1));
  const currentView = isDoublePageView
    ? Math.floor(clampedPageIndex / 2)
    : clampedPageIndex;

  const interactionValue = useMemo(
    () =>
      readOnly
        ? { readOnly: true }
        : { readOnly: false, onSelectSkill, onSelectStats },
    [readOnly, onSelectSkill, onSelectStats]
  );

  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [naturalSize, setNaturalSize] = useState({ width: 1520, height: 920 });
  const [wheelPageTurnEnabled, setWheelPageTurnEnabled] = useState<boolean>(
    readOnly
  );
  const [pageTurn, setPageTurn] = useState<PageTurnState | null>(null);
  const [flipBox, setFlipBox] = useState<OverlayBox | null>(null);

  const prevSheetIdRef = useRef<string>(sheet.id);
  const prevViewRef = useRef<number>(currentView);
  const lastWheelTurnRef = useRef<number>(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setWheelPageTurnEnabled(readOnly);
  }, [readOnly]);

  // Réinitialise l'animation lors d'un changement de personnage
  useEffect(() => {
    if (prevSheetIdRef.current !== sheet.id) {
      prevSheetIdRef.current = sheet.id;
      prevViewRef.current = currentView;
      setPageTurn(null);
    }
  }, [sheet.id, currentView]);

  // Déclenche l'animation 3D lorsqu'on change de page/feuillet
  useEffect(() => {
    const previousView = prevViewRef.current;
    if (previousView === currentView) return;
    prevViewRef.current = currentView;

    if (previousView >= totalViews || currentView >= totalViews) {
      setPageTurn(null);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setPageTurn(null);
      return;
    }

    const direction: 'next' | 'prev' =
      currentView > previousView ? 'next' : 'prev';
    const turn: PageTurnState = {
      direction,
      fromView: previousView,
      toView: currentView,
      nonce: Date.now() + Math.random(),
    };
    setPageTurn(turn);

    const timer = window.setTimeout(() => {
      setPageTurn((curr) => (curr?.nonce === turn.nonce ? null : curr));
    }, PAGE_TURN_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [currentView, totalViews]);

  useLayoutEffect(() => {
    const viewportEl = viewportRef.current;
    const contentEl = contentRef.current;
    if (!viewportEl || !contentEl) return;

    const updateViewport = () => {
      setViewportSize({
        width: viewportEl.clientWidth,
        height: viewportEl.clientHeight,
      });
    };

    const updateContent = () => {
      const nextWidth = contentEl.offsetWidth;
      const nextHeight = contentEl.offsetHeight;
      if (nextWidth > 0 && nextHeight > 0) {
        setNaturalSize((prev) =>
          prev.width === nextWidth && prev.height === nextHeight
            ? prev
            : { width: nextWidth, height: nextHeight }
        );
      }
    };

    updateViewport();
    updateContent();

    const observer = new ResizeObserver(() => {
      updateViewport();
      updateContent();
    });

    observer.observe(viewportEl);
    observer.observe(contentEl);

    return () => observer.disconnect();
  }, [isMobileViewport, totalViews]);

  let effectiveZoom = zoom;
  if (isMobileViewport) {
    effectiveZoom = 1;
  } else if (
    fitToScreen &&
    viewportSize.width > VIEWPORT_PADDING &&
    viewportSize.height > VIEWPORT_PADDING &&
    naturalSize.width > 0 &&
    naturalSize.height > 0
  ) {
    const scaleX = (viewportSize.width - VIEWPORT_PADDING) / naturalSize.width;
    const scaleY = (viewportSize.height - VIEWPORT_PADDING) / naturalSize.height;
    effectiveZoom = Math.max(0.35, Math.min(scaleX, scaleY, 1.25));
  }

  useEffect(() => {
    onEffectiveZoomChange?.(effectiveZoom);
  }, [effectiveZoom, onEffectiveZoomChange]);

  // Mesure exacte de la boîte double-page pour l'overlay 3D du Grimoire
  useLayoutEffect(() => {
    if (!pageTurn || !isDoublePageView || !isGrimoire3DEligible) {
      setFlipBox(null);
      return;
    }

    const contentEl = contentRef.current;
    const spreadPagesEl = contentEl?.querySelector(
      '[data-book-spread-pages="true"]'
    ) as HTMLElement | null;

    if (!contentEl || !spreadPagesEl) {
      setFlipBox(null);
      return;
    }

    const contentRect = contentEl.getBoundingClientRect();
    const pagesRect = spreadPagesEl.getBoundingClientRect();
    const scale = effectiveZoom > 0 ? effectiveZoom : 1;

    setFlipBox({
      top: (pagesRect.top - contentRect.top) / scale,
      left: (pagesRect.left - contentRect.left) / scale,
      width: pagesRect.width / scale,
      height: pagesRect.height / scale,
    });
  }, [pageTurn, isDoublePageView, isGrimoire3DEligible, effectiveZoom]);

  const goToView = useCallback(
    (targetView: number) => {
      const clampedView = Math.max(0, Math.min(targetView, totalViews - 1));
      if (clampedView === currentView) return;
      const nextPageIdx = isDoublePageView ? clampedView * 2 : clampedView;
      onChangePageIndex(Math.min(nextPageIdx, totalPages - 1));
    },
    [currentView, isDoublePageView, onChangePageIndex, totalPages, totalViews]
  );

  const canGoPrev = currentView > 0;
  const canGoNext = currentView < totalViews - 1;

  // Navigation clavier (ArrowLeft / ArrowRight)
  useEffect(() => {
    if (totalViews <= 1) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (isEditableKeyboardTarget(event.target)) return;

      if (event.key === 'ArrowRight' && currentView < totalViews - 1) {
        event.preventDefault();
        goToView(currentView + 1);
      } else if (event.key === 'ArrowLeft' && currentView > 0) {
        event.preventDefault();
        goToView(currentView - 1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentView, totalViews, goToView]);

  // Molette de souris avec debounce (~450ms)
  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (totalViews <= 1) return;
    if (Math.abs(event.deltaY) < 12 && Math.abs(event.deltaX) < 12) return;

    const dominantDelta =
      Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ? event.deltaX
        : event.deltaY;

    const viewportEl = viewportRef.current;
    const hasVerticalOverflow = viewportEl
      ? viewportEl.scrollHeight > viewportEl.clientHeight + 10
      : false;

    const allowInEditor = event.shiftKey || wheelPageTurnEnabled;
    if (!readOnly && !allowInEditor) {
      return;
    }

    if (hasVerticalOverflow && !event.shiftKey && viewportEl) {
      const atTop = viewportEl.scrollTop <= 2;
      const atBottom =
        viewportEl.scrollTop + viewportEl.clientHeight >=
        viewportEl.scrollHeight - 2;
      if ((dominantDelta < 0 && !atTop) || (dominantDelta > 0 && !atBottom)) {
        return;
      }
    }

    const now = Date.now();
    if (now - lastWheelTurnRef.current < WHEEL_DEBOUNCE_MS) {
      return;
    }

    if (dominantDelta > 0 && canGoNext) {
      lastWheelTurnRef.current = now;
      goToView(currentView + 1);
    } else if (dominantDelta < 0 && canGoPrev) {
      lastWheelTurnRef.current = now;
      goToView(currentView - 1);
    }
  };

  // Swipe horizontal tactile sur mobile (seuil 50px)
  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (totalViews <= 1 || event.touches.length !== 1) return;
    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    if (totalViews <= 1 || !touchStartRef.current) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0 && canGoNext) {
        goToView(currentView + 1);
      } else if (dx > 0 && canGoPrev) {
        goToView(currentView - 1);
      }
    }
  };

  const scaledWidth = Math.ceil(naturalSize.width * effectiveZoom);
  const scaledHeight = Math.ceil(naturalSize.height * effectiveZoom);

  // Calcul des faces recto / verso pour l'animation 3D double-page Grimoire
  const renderGrimoireFlipOverlay = () => {
    if (!pageTurn || !flipBox || !isDoublePageView || !isGrimoire3DEligible) {
      return null;
    }

    const fromLeftIdx = pageTurn.fromView * 2;
    const fromRightIdx = fromLeftIdx + 1;
    const toLeftIdx = pageTurn.toView * 2;
    const toRightIdx = toLeftIdx + 1;

    const frontPageIdx =
      pageTurn.direction === 'next' ? fromRightIdx : fromLeftIdx;
    const backPageIdx =
      pageTurn.direction === 'next' ? toLeftIdx : toRightIdx;
    const frontSide: 'left' | 'right' =
      pageTurn.direction === 'next' ? 'right' : 'left';
    const backSide: 'left' | 'right' =
      pageTurn.direction === 'next' ? 'left' : 'right';

    const frontIsBlank = frontPageIdx >= totalPages;
    const backIsBlank = backPageIdx >= totalPages;

    return (
      <div
        key={pageTurn.nonce}
        data-export-ignore="true"
        aria-hidden="true"
        className="pointer-events-none absolute z-40 book-perspective"
        style={{
          top: `${flipBox.top}px`,
          left: `${flipBox.left}px`,
          width: `${flipBox.width}px`,
          height: `${flipBox.height}px`,
        }}
      >
        <div
          className={[
            'book-flip-leaf',
            pageTurn.direction === 'next'
              ? 'book-flip-leaf-next'
              : 'book-flip-leaf-prev',
          ].join(' ')}
        >
          <div className="book-flip-face">
            <GrimoirePageSurface
              sheet={sheet}
              pageIndex={frontPageIdx}
              side={frontSide}
              sections={
                frontIsBlank ? [] : (distributed.sectionsByPage[frontPageIdx] ?? [])
              }
              showStats={
                !frontIsBlank &&
                sheet.statsPlacement !== 'bottom' &&
                distributed.statsPageIndex === frontPageIdx &&
                sheet.stats.length > 0
              }
              pageTitle={distributed.pages[frontPageIdx]?.title}
              isBlankTrailingPage={frontIsBlank}
            />
            <div className="book-flip-spine-shadow" />
          </div>

          <div className="book-flip-face book-flip-face-back">
            <GrimoirePageSurface
              sheet={sheet}
              pageIndex={backPageIdx}
              side={backSide}
              sections={
                backIsBlank ? [] : (distributed.sectionsByPage[backPageIdx] ?? [])
              }
              showStats={
                !backIsBlank &&
                sheet.statsPlacement !== 'bottom' &&
                distributed.statsPageIndex === backPageIdx &&
                sheet.stats.length > 0
              }
              pageTitle={distributed.pages[backPageIdx]?.title}
              isBlankTrailingPage={backIsBlank}
            />
            <div className="book-flip-spine-shadow" />
          </div>
        </div>
      </div>
    );
  };

  const singleTurnAnimClass =
    pageTurn && (!isDoublePageView || !isGrimoire3DEligible)
      ? pageTurn.direction === 'next'
        ? 'book-single-turn-next'
        : 'book-single-turn-prev'
      : '';

  const currentRangeLabel = isDoublePageView
    ? (() => {
        const leftNum = currentView * 2 + 1;
        const rightNum = Math.min(leftNum + 1, totalPages);
        return leftNum === rightNum
          ? `Page ${leftNum} / ${totalPages}`
          : `Pages ${leftNum}–${rightNum} / ${totalPages}`;
      })()
    : `Page ${currentView + 1} / ${totalPages}`;

  return (
    <div
      ref={viewportRef}
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={[
        'relative flex-1 min-h-0 overflow-auto flex flex-col',
        isMobileViewport ? 'p-2 pb-20' : 'p-6 pb-20',
      ].join(' ')}
      style={{
        backgroundColor: '#090b10',
        backgroundImage:
          'radial-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* Flèches latérales discrètes quand multi-pages */}
      {totalViews > 1 && canGoPrev && (
        <button
          type="button"
          data-export-ignore="true"
          data-page-prev="true"
          onClick={() => goToView(currentView - 1)}
          aria-label="Page précédente"
          title="Page précédente (←)"
          className={[
            'fixed top-1/2 -translate-y-1/2 z-30 rounded-full border border-slate-700/80 bg-slate-950/80 backdrop-blur-md text-slate-200 hover:border-amber-400/70 hover:text-amber-200 shadow-2xl transition-all',
            isMobileViewport ? 'left-2 p-2' : 'left-auto ml-2 p-2.5',
          ].join(' ')}
          style={
            !isMobileViewport
              ? {
                  position: 'sticky',
                  alignSelf: 'flex-start',
                  top: '50%',
                  marginBottom: '-44px',
                }
              : undefined
          }
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      )}

      {totalViews > 1 && canGoNext && (
        <button
          type="button"
          data-export-ignore="true"
          data-page-next="true"
          onClick={() => goToView(currentView + 1)}
          aria-label="Page suivante"
          title="Page suivante (→)"
          className={[
            'z-30 rounded-full border border-slate-700/80 bg-slate-950/80 backdrop-blur-md text-slate-200 hover:border-amber-400/70 hover:text-amber-200 shadow-2xl transition-all',
            isMobileViewport ? 'fixed right-2 top-1/2 -translate-y-1/2 p-2' : 'mr-2 p-2.5',
          ].join(' ')}
          style={
            !isMobileViewport
              ? {
                  position: 'sticky',
                  alignSelf: 'flex-end',
                  top: '50%',
                  marginBottom: '-44px',
                }
              : undefined
          }
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      )}

      {/* Boîte dimensionnée à la taille réelle après zoom (overflow-hidden évite les scrollbars parasites en mode Ajuster) */}
      <div
        className={[
          'relative m-auto shrink-0 rounded-[4px] shadow-2xl',
          isMobileViewport ? 'w-full flex justify-center' : 'overflow-hidden',
        ].join(' ')}
        style={
          isMobileViewport
            ? undefined
            : {
                width: `${scaledWidth}px`,
                height: `${scaledHeight}px`,
              }
        }
      >
        <div
          className={isMobileViewport ? 'w-full flex justify-center' : 'absolute top-0 left-0'}
          style={
            isMobileViewport
              ? undefined
              : {
                  transform: `scale(${effectiveZoom})`,
                  transformOrigin: 'top left',
                }
          }
        >
          {/* Nœud DOM capturé à l'échelle 1:1 par html-to-image */}
          <div
            ref={(node) => {
              contentRef.current = node;
              if (sheetRef && 'current' in sheetRef) {
                (sheetRef as { current: HTMLDivElement | null }).current = node;
              }
            }}
            className={[
              isMobileViewport ? 'w-full flex justify-center' : 'w-max relative',
              singleTurnAnimClass,
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <CanvasInteractionProvider value={interactionValue}>
              <ThemeRenderer
                sheet={sheet}
                viewIndex={currentView}
                singlePageIndex={isMobileViewport ? clampedPageIndex : undefined}
                mobileFluid={isMobileViewport}
              />
              {renderGrimoireFlipOverlay()}
            </CanvasInteractionProvider>
          </div>
        </div>
      </div>

      {/* Barre de pagination compacte centrée en bas (exclue de l'export PNG) */}
      {totalViews > 1 && (
        <nav
          data-export-ignore="true"
          data-pagination-bar="true"
          aria-label="Pagination du grimoire"
          className={[
            'z-30 mx-auto mt-3 flex items-center gap-1.5 rounded-full border border-slate-800/90 bg-slate-950/90 backdrop-blur-md px-3 py-1.5 shadow-2xl max-w-full overflow-x-auto',
            readOnly ? 'fixed bottom-4 left-1/2 -translate-x-1/2' : 'sticky bottom-2',
          ].join(' ')}
        >
          <button
            type="button"
            onClick={() => goToView(currentView - 1)}
            disabled={!canGoPrev}
            aria-label="Page précédente"
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 hover:text-amber-200 disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <span
            data-pagination-label="true"
            className="px-1.5 text-xs font-display font-semibold tracking-wider text-parchment-100 whitespace-nowrap"
          >
            {currentRangeLabel}
          </span>

          {/* Pastilles / sommaire cliquable */}
          <div className="flex items-center gap-1 px-1">
            {Array.from({ length: totalViews }, (_, vIdx) => {
              const isActive = vIdx === currentView;
              const pillLabel = isDoublePageView
                ? (() => {
                    const p1 = vIdx * 2 + 1;
                    const p2 = Math.min(p1 + 1, totalPages);
                    return p1 === p2 ? `${p1}` : `${p1}-${p2}`;
                  })()
                : `${vIdx + 1}`;
              const pageTitle = isDoublePageView
                ? [
                    getPageLabel(
                      vIdx * 2,
                      distributed.pages[vIdx * 2],
                      true,
                      true
                    ),
                    vIdx * 2 + 1 < totalPages
                      ? getPageLabel(
                          vIdx * 2 + 1,
                          distributed.pages[vIdx * 2 + 1],
                          true,
                          true
                        )
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' | ')
                : getPageLabel(vIdx, distributed.pages[vIdx], false);

              return (
                <button
                  key={vIdx}
                  type="button"
                  onClick={() => goToView(vIdx)}
                  title={pageTitle}
                  aria-label={`Aller à ${pageTitle}`}
                  aria-current={isActive ? 'page' : undefined}
                  className={[
                    'rounded-full px-2 py-0.5 text-[11px] font-mono transition-colors whitespace-nowrap',
                    isActive
                      ? 'bg-amber-500/25 border border-amber-400/70 text-amber-200 font-semibold'
                      : 'border border-slate-800 bg-slate-900/90 text-slate-400 hover:border-slate-700 hover:text-slate-200',
                  ].join(' ')}
                >
                  {pillLabel}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => goToView(currentView + 1)}
            disabled={!canGoNext}
            aria-label="Page suivante"
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 hover:text-amber-200 disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          {!readOnly && !isMobileViewport && (
            <>
              <div className="w-px h-4 bg-slate-800 mx-0.5" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setWheelPageTurnEnabled((prev) => !prev)}
                title="Activer/désactiver le tournage de page à la molette sans Shift (Shift+Molette fonctionne toujours)"
                aria-pressed={wheelPageTurnEnabled}
                className={[
                  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] transition-colors whitespace-nowrap',
                  wheelPageTurnEnabled
                    ? 'bg-amber-500/20 border border-amber-500/50 text-amber-200'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800',
                ].join(' ')}
              >
                <Mouse className="w-3 h-3" />
                <span>Molette</span>
              </button>
            </>
          )}
        </nav>
      )}
    </div>
  );
}
