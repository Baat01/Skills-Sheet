import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { CustomAssetTheme } from '../../themes/CustomAssetTheme';
import { GrimoireTheme } from '../../themes/GrimoireTheme';
import { ScrollTheme } from '../../themes/ScrollTheme';
import { SlicedAssetTheme } from '../../themes/SlicedAssetTheme';
import { getThemeDefinition } from '../../themes/registry';
import type { CharacterSheet } from '../../types/sheet';
import { CanvasInteractionProvider } from './CanvasInteractionContext';

export interface SheetCanvasProps {
  sheet: CharacterSheet;
  zoom: number;
  fitToScreen: boolean;
  onEffectiveZoomChange?: (effectiveZoom: number) => void;
  onSelectSkill?: (sectionId: string, skillId: string) => void;
  onSelectStats?: () => void;
  sheetRef?: RefObject<HTMLDivElement | null>;
}

const VIEWPORT_PADDING = 48;

function ThemeRenderer({ sheet }: { sheet: CharacterSheet }) {
  const themeDef = getThemeDefinition(sheet);

  switch (themeDef.kind) {
    case 'procedural-grimoire':
      return <GrimoireTheme sheet={sheet} />;
    case 'procedural-scroll':
      return <ScrollTheme sheet={sheet} />;
    case 'asset-sliced':
      if (themeDef.slices) {
        return (
          <SlicedAssetTheme
            sheet={sheet}
            slices={themeDef.slices}
            cardVariant={themeDef.cardVariant}
          />
        );
      }
      return <GrimoireTheme sheet={sheet} />;
    case 'asset-custom':
      return <CustomAssetTheme sheet={sheet} />;
  }
}

export function SheetCanvas({
  sheet,
  zoom,
  fitToScreen,
  onEffectiveZoomChange,
  onSelectSkill,
  onSelectStats,
  sheetRef,
}: SheetCanvasProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const interactionValue = useMemo(
    () => ({ onSelectSkill, onSelectStats }),
    [onSelectSkill, onSelectStats]
  );

  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [naturalSize, setNaturalSize] = useState({ width: 1520, height: 920 });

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
  }, []);

  let effectiveZoom = zoom;
  if (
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

  const scaledWidth = Math.ceil(naturalSize.width * effectiveZoom);
  const scaledHeight = Math.ceil(naturalSize.height * effectiveZoom);

  return (
    <div
      ref={viewportRef}
      className="relative flex-1 min-h-0 overflow-auto p-6 flex"
      style={{
        backgroundColor: '#090b10',
        backgroundImage:
          'radial-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* Boîte dimensionnée à la taille réelle après zoom (overflow-hidden évite les scrollbars parasites en mode Ajuster) */}
      <div
        className="relative m-auto shrink-0 overflow-hidden rounded-[4px] shadow-2xl"
        style={{
          width: `${scaledWidth}px`,
          height: `${scaledHeight}px`,
        }}
      >
        <div
          className="absolute top-0 left-0"
          style={{
            transform: `scale(${effectiveZoom})`,
            transformOrigin: 'top left',
          }}
        >
          {/* Nœud DOM capturé à l'échelle 1:1 par html-to-image (Étape 4) */}
          <div
            ref={(node) => {
              contentRef.current = node;
              if (sheetRef && 'current' in sheetRef) {
                (sheetRef as { current: HTMLDivElement | null }).current = node;
              }
            }}
            className="w-max"
          >
            <CanvasInteractionProvider value={interactionValue}>
              <ThemeRenderer sheet={sheet} />
            </CanvasInteractionProvider>
          </div>
        </div>
      </div>
    </div>
  );
}
