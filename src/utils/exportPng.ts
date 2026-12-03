import { toPng } from 'html-to-image';
import type { CharacterSheet } from '../types/sheet';
import { buildSheetFileSlug } from './sheetSerializer';

export type ExportPixelRatio = 1 | 2 | 3;

export interface ExportPngResult {
  dataUrl: string;
  filename: string;
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
  pixelRatio: ExportPixelRatio;
}

export class ExportPngError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExportPngError';
  }
}

const IMAGE_LOAD_TIMEOUT_MS = 6000;

function waitForImageElement(img: HTMLImageElement): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timerId);
      resolve();
    };

    const timerId = window.setTimeout(done, IMAGE_LOAD_TIMEOUT_MS);

    const decodeAndDone = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(done).catch(done);
      } else {
        done();
      }
    };

    if (img.complete) {
      decodeAndDone();
      return;
    }

    img.addEventListener('load', decodeAndDone, { once: true });
    img.addEventListener('error', done, { once: true });
  });
}

function waitNextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}

async function waitForFontsAndImages(node: HTMLElement): Promise<void> {
  if ('fonts' in document && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const images = Array.from(node.querySelectorAll('img'));
  if (images.length > 0) {
    await Promise.all(images.map((img) => waitForImageElement(img)));
  }

  await waitNextAnimationFrame();
}

/**
 * Capture le nœud interne non zoomé d'une fiche à l'échelle 1:1 réelle,
 * multipliée par pixelRatio (1x, 2x ou 3x), indépendamment du zoom de SheetCanvas.
 */
export async function renderSheetToPngDataUrl(
  node: HTMLElement,
  pixelRatio: ExportPixelRatio = 2
): Promise<Omit<ExportPngResult, 'filename'>> {
  if (!node) {
    throw new ExportPngError(
      "Zone d'aperçu introuvable : impossible de capturer la fiche."
    );
  }

  await waitForFontsAndImages(node);

  // offsetWidth/offsetHeight reflètent la taille CSS 1:1 réelle, sans le transform: scale() du parent
  const naturalWidth = Math.ceil(node.offsetWidth);
  const naturalHeight = Math.ceil(node.offsetHeight);

  if (naturalWidth <= 0 || naturalHeight <= 0) {
    throw new ExportPngError(
      'Dimensions de la fiche invalides pour la génération du PNG.'
    );
  }

  const targetWidth = Math.round(naturalWidth * pixelRatio);
  const targetHeight = Math.round(naturalHeight * pixelRatio);

  let dataUrl: string;
  try {
    // Important :
    // 1. Ne pas passer canvasWidth/canvasHeight en même temps que pixelRatio (sinon scale²).
    // 2. Ne pas passer preferredFontFormat : html-to-image a un bug de regex /g (lastIndex non réinitialisé)
    //    dans filterPreferredFontFormat qui supprime 1 règle @font-face sur 2 (sous-ensemble latin).
    dataUrl = await toPng(node, {
      width: naturalWidth,
      height: naturalHeight,
      pixelRatio,
      skipAutoScale: true,
      cacheBust: false,
      filter: (domNode) => {
        if (domNode instanceof HTMLElement) {
          return domNode.dataset.exportIgnore !== 'true';
        }
        return true;
      },
      style: {
        transform: 'none',
        transformOrigin: 'top left',
        margin: '0',
      },
    });
  } catch (err) {
    const detail = err instanceof Error ? ` (${err.message})` : '';
    throw new ExportPngError(
      `Échec de l'export PNG${detail}. Vérifiez qu'aucune image externe bloquée par CORS n'est présente.`
    );
  }

  if (!dataUrl || !dataUrl.startsWith('data:image/png')) {
    throw new ExportPngError(
      "Le navigateur n'a pas pu produire une image PNG valide."
    );
  }

  return {
    dataUrl,
    width: targetWidth,
    height: targetHeight,
    naturalWidth,
    naturalHeight,
    pixelRatio,
  };
}

export async function exportSheetAsPng(
  node: HTMLElement | null,
  sheet: CharacterSheet,
  pixelRatio: ExportPixelRatio = 2
): Promise<ExportPngResult> {
  if (!node) {
    throw new ExportPngError(
      "L'aperçu de la fiche n'est pas prêt pour l'export."
    );
  }

  const rendered = await renderSheetToPngDataUrl(node, pixelRatio);
  const filename = `${buildSheetFileSlug(sheet)}.png`;

  const link = document.createElement('a');
  link.href = rendered.dataUrl;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return {
    ...rendered,
    filename,
  };
}
