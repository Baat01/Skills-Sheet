import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { CanvasInteractionProvider } from '../components/canvas/CanvasInteractionContext';
import { ThemeRenderer } from '../components/canvas/ThemeRenderer';
import { getComicPalette, type ComicPalette } from '../themes/comicPalettes';
import { distributeSheetByPages, getPageLabel } from '../themes/layoutHelpers';
import { getThemeDefinition } from '../themes/registry';
import { getSystemPalette, type SystemPalette } from '../themes/systemPalettes';
import { resolveSkillCompact, type CharacterSheet } from '../types/sheet';
import { buildSheetFileSlug } from './sheetSerializer';

export interface ExportInteractiveBookResult {
  html: string;
  filename: string;
  sizeBytes: number;
  pageCount: number;
  spreadCount: number;
}

export class ExportInteractiveBookError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExportInteractiveBookError';
  }
}

const IMAGE_TIMEOUT_MS = 6000;

function waitForImageElement(img: HTMLImageElement): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timerId);
      resolve();
    };
    const timerId = window.setTimeout(done, IMAGE_TIMEOUT_MS);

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

function waitDoubleRaf(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Lecture blob impossible.'));
      }
    };
    reader.onerror = () => reject(new Error('Lecture blob échouée.'));
    reader.readAsDataURL(blob);
  });
}

async function urlToDataUrlCached(
  url: string,
  cache: Map<string, string>
): Promise<string | null> {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  const existing = cache.get(url);
  if (existing !== undefined) return existing;

  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const dataUrl = await blobToDataUrl(await response.blob());
    cache.set(url, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

async function inlineExternalImagesInClone(
  clone: HTMLElement,
  cache: Map<string, string>
): Promise<void> {
  const imgs = Array.from(clone.querySelectorAll('img'));
  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute('src');
      if (!src || src.startsWith('data:') || src.startsWith('blob:')) return;
      const inlined = await urlToDataUrlCached(src, cache);
      if (inlined) {
        img.setAttribute('src', inlined);
      }
    })
  );

  const styledEls = Array.from(clone.querySelectorAll('[style]'));
  await Promise.all(
    styledEls.map(async (el) => {
      if (!(el instanceof HTMLElement)) return;
      const bg = el.style.backgroundImage;
      if (!bg || !bg.includes('url(') || bg.includes('data:')) return;
      const match = /url\(["']?([^"')]+)["']?\)/.exec(bg);
      if (!match) return;
      const rawUrl = match[1];
      if (!rawUrl || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) {
        return;
      }
      const inlined = await urlToDataUrlCached(rawUrl, cache);
      if (inlined) {
        el.style.backgroundImage = bg.replace(rawUrl, inlined);
      }
    })
  );
}

function collectActiveStylesheetCss(): string {
  const chunks: string[] = [];
  for (let i = 0; i < document.styleSheets.length; i += 1) {
    const sheet = document.styleSheets[i];
    try {
      const rules = sheet.cssRules;
      if (!rules) continue;
      for (let j = 0; j < rules.length; j += 1) {
        chunks.push(rules[j].cssText);
      }
    } catch {
      // Ignore les feuilles externes protégées (ex: Google Fonts stylesheet)
    }
  }
  return chunks.join('\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

const STANDALONE_READER_CSS = `
  html, body {
    margin: 0;
    padding: 0;
    min-height: 100%;
    background: #070609;
    color: #f1f5f9;
    overflow-x: hidden;
    font-family: 'Inter', system-ui, -apple-system, sans-serif;
  }

  .book-reader-shell {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    background: #070609;
  }

  .book-reader-topbar {
    position: sticky;
    top: 0;
    z-index: 40;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 14px;
    background: rgba(8, 8, 14, 0.92);
    border-bottom: 1px solid rgba(51, 65, 85, 0.55);
    backdrop-filter: blur(8px);
  }

  .book-reader-title {
    font-family: 'Cinzel', Georgia, serif;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.08em;
    color: #f6e7c8;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .book-reader-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    shrink: 0;
  }

  .book-reader-btn {
    border: 1px solid rgba(71, 85, 105, 0.75);
    background: rgba(15, 23, 42, 0.9);
    color: #e2e8f0;
    border-radius: 6px;
    padding: 5px 10px;
    font-size: 11.5px;
    font-weight: 500;
    cursor: pointer;
    transition: border-color 150ms, color 150ms, background 150ms;
  }

  .book-reader-btn:hover:not(:disabled) {
    border-color: rgba(245, 158, 11, 0.75);
    color: #fde68a;
  }

  .book-reader-btn.is-active {
    border-color: rgba(245, 158, 11, 0.75);
    background: rgba(245, 158, 11, 0.16);
    color: #fde68a;
  }

  .book-reader-btn:disabled {
    opacity: 0.35;
    cursor: default;
  }

  .book-stage {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    overflow: auto;
    padding: 18px 24px 82px;
  }

  .book-scale-box {
    position: relative;
    margin: auto;
    flex-shrink: 0;
  }

  .book-scale-inner {
    position: relative;
    transform-origin: top left;
  }

  .book-spread-item {
    display: none;
    position: relative;
  }

  .book-spread-item.is-active {
    display: block;
  }

  .book-side-arrow {
    position: fixed;
    top: 50%;
    transform: translateY(-50%);
    z-index: 35;
    width: 40px;
    height: 40px;
    border-radius: 9999px;
    border: 1px solid rgba(71, 85, 105, 0.8);
    background: rgba(8, 10, 16, 0.84);
    color: #e2e8f0;
    font-size: 18px;
    line-height: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    box-shadow: 0 10px 25px rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(6px);
  }

  .book-side-arrow:hover {
    border-color: rgba(245, 158, 11, 0.75);
    color: #fde68a;
  }

  .book-side-arrow.is-prev { left: 12px; }
  .book-side-arrow.is-next { right: 12px; }
  .book-side-arrow[hidden] { display: none !important; }

  .book-navbar {
    position: fixed;
    bottom: 14px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 40;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: 9999px;
    border: 1px solid rgba(51, 65, 85, 0.85);
    background: rgba(8, 10, 16, 0.92);
    backdrop-filter: blur(10px);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.75);
    max-width: calc(100vw - 20px);
    overflow-x: auto;
  }

  .book-nav-label {
    font-family: 'Cinzel', Georgia, serif;
    font-size: 12px;
    font-weight: 600;
    color: #f4e6c7;
    white-space: nowrap;
    padding: 0 6px;
  }

  .book-nav-pills {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .book-nav-pill {
    border: 1px solid rgba(51, 65, 85, 0.9);
    background: rgba(15, 23, 42, 0.9);
    color: #94a3b8;
    border-radius: 9999px;
    padding: 3px 9px;
    font-size: 11px;
    font-family: ui-monospace, monospace;
    cursor: pointer;
    white-space: nowrap;
  }

  .book-nav-pill.is-active {
    border-color: rgba(245, 158, 11, 0.75);
    background: rgba(245, 158, 11, 0.22);
    color: #fde68a;
    font-weight: 600;
  }

  .book-flip-stage {
    position: absolute;
    pointer-events: none;
    z-index: 45;
  }

  .book-hud-restore {
    position: fixed;
    top: 12px;
    right: 12px;
    z-index: 60;
    width: 34px;
    height: 34px;
    border-radius: 9999px;
    border: 1px solid rgba(71, 85, 105, 0.75);
    background: rgba(8, 10, 16, 0.78);
    color: #e2e8f0;
    display: none;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    opacity: 0.25;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.55);
    transition: opacity 150ms;
  }

  .book-hud-restore:hover,
  .book-hud-restore:focus-visible {
    opacity: 1;
  }

  body.is-hud-hidden .book-reader-topbar,
  body.is-hud-hidden .book-navbar,
  body.is-hud-hidden .book-side-arrow {
    display: none !important;
  }

  body.is-hud-hidden .book-hud-restore {
    display: inline-flex !important;
  }

  body.is-hud-hidden .book-stage {
    padding-bottom: 24px;
  }

  @media (max-width: 899px) {
    .book-desktop-only {
      display: none !important;
    }

    .book-stage {
      padding: 8px 6px 84px;
      overflow-x: hidden;
    }

    .book-scale-box {
      width: 100% !important;
      height: auto !important;
    }

    .book-scale-inner {
      width: 100% !important;
      transform: none !important;
    }

    .book-spread-root,
    .book-scroll-root,
    .book-system-root {
      width: 100% !important;
      max-width: 540px !important;
      margin: 0 auto !important;
      padding: 10px 8px 20px !important;
      box-sizing: border-box !important;
    }

    .book-sheet-title {
      font-size: 22px !important;
      margin-bottom: 10px !important;
    }

    .book-leather-cover {
      padding: 7px !important;
    }

    .book-page-edges {
      padding: 0 3px !important;
    }

    .book-spread-row {
      display: block !important;
    }

    [data-book-spine="true"] {
      display: none !important;
    }

    body[data-mobile-view="true"] [data-book-page-slot] {
      display: none !important;
    }

    body[data-mobile-view="true"] [data-book-page-slot].is-mobile-active-page {
      display: flex !important;
      width: 100% !important;
    }

    .book-page-face:not(.book-comic-page) > div {
      padding: 8px !important;
    }

    .book-page-face:not(.book-comic-page) > div > div:nth-child(2) {
      min-height: 400px !important;
    }

    .book-page-face:not(.book-comic-page) > div > div:nth-child(2) > div:nth-child(2) {
      padding: 12px 10px !important;
    }

    .book-comic-page > div {
      padding: 10px 10px 18px !important;
    }

    .book-comic-page > div > div:first-child {
      min-height: 400px !important;
      padding: 12px 10px 22px !important;
    }

    .book-bottom-stats {
      padding: 12px 10px !important;
    }

    .book-bottom-stats > div {
      padding: 10px 12px !important;
      width: 100% !important;
      max-width: 100% !important;
      box-sizing: border-box !important;
    }

    body[data-mobile-view="true"] [data-book-bottom-stats-page].is-mobile-hidden {
      display: none !important;
    }

    /* Parchemin & Custom mobile fallback */
    .book-scroll-shell > div:first-child,
    .book-scroll-shell > div:last-child {
      display: none !important;
    }

    .book-scroll-body {
      margin: 0 !important;
      width: 100% !important;
    }

    .book-scroll-paper {
      padding: 16px 14px !important;
    }

    .book-scroll-columns-wrap {
      display: block !important;
    }

    .book-scroll-side-stats {
      width: 100% !important;
      padding: 0 0 14px 0 !important;
      margin-bottom: 14px !important;
      border: none !important;
      border-bottom: 1px solid rgba(158, 147, 129, 0.45) !important;
    }

    .book-scroll-sections-grid {
      grid-template-columns: minmax(0, 1fr) !important;
    }

    .book-scroll-sections-grid > section,
    .book-scroll-sections-grid > div {
      grid-column: span 1 / span 1 !important;
    }

    .book-side-arrow {
      width: 34px;
      height: 34px;
      font-size: 16px;
    }
    .book-side-arrow.is-prev { left: 6px; }
    .book-side-arrow.is-next { right: 6px; }
  }

  @media (max-width: 560px) {
    .book-skills-grid > article {
      width: 100% !important;
    }

    dl:not(.book-comic-stats-list) {
      width: 100% !important;
      max-width: 100% !important;
    }

    dl:not(.book-comic-stats-list) > div {
      width: 100% !important;
      white-space: normal !important;
    }
  }

  /* ─── Pop-up détail compétence (Mode Compact au compte-gouttes) ─── */
  [data-skill-id][data-skill-compact="true"] {
    cursor: pointer;
    transition: filter 150ms;
  }

  [data-skill-id][data-skill-compact="true"]:hover {
    filter: brightness(1.08);
  }

  .book-skill-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 80;
    background: rgba(0, 0, 0, 0.82);
    padding: 16px;
    display: none;
    align-items: center;
    justify-content: center;
  }

  .book-skill-modal-backdrop.is-open {
    display: flex;
  }

  .book-skill-modal-shell {
    width: 100%;
    max-width: 560px;
    max-height: 88vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-sizing: border-box;
  }

  .book-skill-modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 11px 16px;
    flex-shrink: 0;
  }

  .book-skill-modal-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 18px;
  }

  .book-skill-modal-top {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    margin-bottom: 14px;
  }

  .book-skill-modal-icon {
    width: 88px;
    height: 88px;
    border-radius: 5px;
    overflow: hidden;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .book-skill-modal-icon img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .book-skill-modal-close {
    width: 26px;
    height: 26px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    font-size: 16px;
    font-weight: 700;
    cursor: pointer;
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: rgba(15, 23, 42, 0.45);
    color: inherit;
  }

  .book-skill-modal-desc {
    border-radius: 6px;
    padding: 14px;
    font-size: 14px;
    line-height: 1.55;
    white-space: pre-line;
    word-break: break-word;
  }
`;

interface EmbeddedSkillMeta {
  name: string;
  shortDescription: string;
  description: string;
  isFeatured: boolean;
  isCompact: boolean;
  sectionTitle: string;
}

function buildReaderScript(meta: {
  pageCount: number;
  spreadCount: number;
  isDoublePage: boolean;
  isVerticalSystem: boolean;
  statsPageIndex: number;
  pageLabelsDesktop: string[];
  pageLabelsMobile: string[];
  hasAnyCompact: boolean;
  themeKind: string;
  systemPalette: SystemPalette;
  comicPalette: ComicPalette;
  skills: Record<string, EmbeddedSkillMeta>;
}): string {
  return `(function(){
  var META = ${escapeJsonForScript(meta)};
  var stage = document.getElementById('book-stage');
  var scaleBox = document.getElementById('book-scale-box');
  var scaleInner = document.getElementById('book-scale-inner');
  var spreads = Array.prototype.slice.call(document.querySelectorAll('.book-spread-item'));
  var prevSideBtn = document.getElementById('book-prev-side');
  var nextSideBtn = document.getElementById('book-next-side');
  var prevBarBtn = document.getElementById('book-prev-bar');
  var nextBarBtn = document.getElementById('book-next-bar');
  var navLabel = document.getElementById('book-nav-label');
  var navPills = document.getElementById('book-nav-pills');
  var fitBtn = document.getElementById('book-fit-btn');
  var zoomResetBtn = document.getElementById('book-zoom-reset');
  var zoomInBtn = document.getElementById('book-zoom-in');
  var zoomOutBtn = document.getElementById('book-zoom-out');
  var fsBtn = document.getElementById('book-fs-btn');
  var hideHudBtn = document.getElementById('book-hide-hud');
  var restoreHudBtn = document.getElementById('book-restore-hud');

  var activePageIndex = 0;
  var fitToScreen = true;
  var manualZoom = 1;
  var isHudHidden = false;
  var flipTimer = null;

  function isMobile() {
    return window.innerWidth < 900;
  }

  function syncSystemFrameSvgs() {
    var activeSpread = document.querySelector('.book-spread-item.is-active');
    if (!activeSpread) return;
    var svgs = activeSpread.querySelectorAll('[data-system-frame-svg="true"]');
    for (var i = 0; i < svgs.length; i++) {
      var svg = svgs[i];
      var box = svg.parentElement;
      if (!box) continue;
      var W = Math.max(180, Math.round(box.offsetWidth || 0));
      var H = Math.max(180, Math.round(box.offsetHeight || 0));
      if (!W || !H) continue;
      var mobile = isMobile();
      var pad = mobile ? 8 : parseFloat(svg.getAttribute('data-pad') || '12');
      var c1 = mobile ? 18 : parseFloat(svg.getAttribute('data-c1') || '26');
      var gap = mobile ? 7 : parseFloat(svg.getAttribute('data-gap') || '9');

      svg.setAttribute('width', String(W));
      svg.setAttribute('height', String(H));
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);

      var x1 = pad, y1 = pad, x2 = W - pad, y2 = H - pad;
      var inX1 = x1 + gap, inY1 = y1 + gap, inX2 = x2 - gap, inY2 = y2 - gap;
      var inCut = Math.max(4, c1 + gap * (Math.SQRT2 - 1) - gap);

      function oct(ax1, ay1, ax2, ay2, cut) {
        return [
          (ax1 + cut).toFixed(2) + ',' + ay1.toFixed(2),
          (ax2 - cut).toFixed(2) + ',' + ay1.toFixed(2),
          ax2.toFixed(2) + ',' + (ay1 + cut).toFixed(2),
          ax2.toFixed(2) + ',' + (ay2 - cut).toFixed(2),
          (ax2 - cut).toFixed(2) + ',' + ay2.toFixed(2),
          (ax1 + cut).toFixed(2) + ',' + ay2.toFixed(2),
          ax1.toFixed(2) + ',' + (ay2 - cut).toFixed(2),
          ax1.toFixed(2) + ',' + (ay1 + cut).toFixed(2),
        ].join(' ');
      }

      var outerPts = oct(x1, y1, x2, y2, c1);
      var innerPts = oct(inX1, inY1, inX2, inY2, inCut);
      var bandEl = svg.querySelector('[data-sys-band]');
      var panelEl = svg.querySelector('[data-sys-panel]');
      var gridEl = svg.querySelector('[data-sys-grid]');
      var sheenEl = svg.querySelector('[data-sys-sheen]');
      var glow1El = svg.querySelector('[data-sys-glow1]');
      var glow2El = svg.querySelector('[data-sys-glow2]');
      var outerEl = svg.querySelector('[data-sys-outer]');
      var innerEl = svg.querySelector('[data-sys-inner]');
      if (bandEl) bandEl.setAttribute('points', outerPts);
      if (glow1El) glow1El.setAttribute('points', outerPts);
      if (glow2El) glow2El.setAttribute('points', outerPts);
      if (outerEl) outerEl.setAttribute('points', outerPts);
      if (panelEl) panelEl.setAttribute('points', innerPts);
      if (gridEl) gridEl.setAttribute('points', innerPts);
      if (sheenEl) sheenEl.setAttribute('points', innerPts);
      if (innerEl) innerEl.setAttribute('points', innerPts);

      var ornaments = svg.querySelector('[data-sys-ornaments]');
      if (ornaments) {
        var fillColor = META.systemPalette ? META.systemPalette.bright : '#bae6fd';
        var accentColor = META.systemPalette ? META.systemPalette.primary : '#38bdf8';
        var m = c1 / 2 + gap / (2 * Math.SQRT2);
        var r = mobile ? 2.1 : 2.6;
        function diamond(cx, cy) {
          return '<path d="M ' + cx.toFixed(2) + ' ' + (cy - r).toFixed(2) +
            ' L ' + (cx + r).toFixed(2) + ' ' + cy.toFixed(2) +
            ' L ' + cx.toFixed(2) + ' ' + (cy + r).toFixed(2) +
            ' L ' + (cx - r).toFixed(2) + ' ' + cy.toFixed(2) +
            ' Z" fill="' + fillColor + '" fill-opacity="0.78" />';
        }
        var html = diamond(x1 + m, y1 + m) + diamond(x2 - m, y1 + m) + diamond(x2 - m, y2 - m) + diamond(x1 + m, y2 - m);
        var mp = [
          [x1 + 4, y1 + 4, 2.2, 0.42],
          [x2 - 6.2, y1 + 4, 2.2, 0.42],
          [x2 - 6.2, y2 - 6.2, 2.2, 0.36],
          [x1 + 4, y2 - 6.2, 2.2, 0.36]
        ];
        for (var p = 0; p < mp.length; p++) {
          html += '<rect x="' + mp[p][0].toFixed(2) + '" y="' + mp[p][1].toFixed(2) + '" width="' + mp[p][2] + '" height="' + mp[p][2] + '" fill="' + accentColor + '" fill-opacity="' + mp[p][3] + '" />';
        }
        var topLim = pad + c1 + gap * (Math.SQRT2 - 1) + 30;
        var botLim = H - pad - c1 - gap * (Math.SQRT2 - 1) - 30;
        if (botLim > topLim + 40) {
          var lx = (pad + gap * 0.5 - 0.75).toFixed(2);
          var rx = (W - pad - gap * 0.5 - 0.75).toFixed(2);
          var midY = H / 2;
          var ys = [midY];
          for (var off = 120; midY - off >= topLim || midY + off <= botLim; off += 120) {
            if (midY - off >= topLim) ys.push(midY - off);
            if (midY + off <= botLim) ys.push(midY + off);
          }
          for (var k = 0; k < ys.length; k++) {
            var yc = ys[k];
            html += '<rect x="' + lx + '" y="' + (yc - 14).toFixed(2) + '" width="1.5" height="10" fill="' + fillColor + '" fill-opacity="0.42" />';
            html += '<rect x="' + lx + '" y="' + (yc + 6).toFixed(2) + '" width="1.5" height="10" fill="' + fillColor + '" fill-opacity="0.42" />';
            html += '<rect x="' + rx + '" y="' + (yc - 14).toFixed(2) + '" width="1.5" height="10" fill="' + fillColor + '" fill-opacity="0.42" />';
            html += '<rect x="' + rx + '" y="' + (yc + 6).toFixed(2) + '" width="1.5" height="10" fill="' + fillColor + '" fill-opacity="0.42" />';
          }
        }
        ornaments.innerHTML = html;
      }
    }
  }

  function getTotalViews() {
    return isMobile() || !META.isDoublePage ? META.pageCount : META.spreadCount;
  }

  function getCurrentView() {
    return !isMobile() && META.isDoublePage ? Math.floor(activePageIndex / 2) : activePageIndex;
  }

  function clearFlipOverlay() {
    var old = scaleInner.querySelector('.book-flip-stage');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (flipTimer) {
      clearTimeout(flipTimer);
      flipTimer = null;
    }
  }

  function playDesktopFlip(fromSpreadIdx, toSpreadIdx) {
    if (isMobile() || !META.isDoublePage) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var fromEl = spreads[fromSpreadIdx];
    var toEl = spreads[toSpreadIdx];
    if (!fromEl || !toEl) return;
    var pagesRow = toEl.querySelector('[data-book-spread-pages="true"]');
    if (!pagesRow) return;

    var direction = toSpreadIdx > fromSpreadIdx ? 'next' : 'prev';
    var frontSlot = direction === 'next' ? 'right' : 'left';
    var backSlot = direction === 'next' ? 'left' : 'right';
    var frontSrc = fromEl.querySelector('[data-book-page-slot="' + frontSlot + '"]');
    var backSrc = toEl.querySelector('[data-book-page-slot="' + backSlot + '"]');
    if (!frontSrc || !backSrc) return;

    clearFlipOverlay();

    var innerRect = scaleInner.getBoundingClientRect();
    var rowRect = pagesRow.getBoundingClientRect();
    var currentScale = fitToScreen ? getComputedScale(toEl) : manualZoom;
    if (!currentScale || currentScale <= 0) currentScale = 1;

    var host = document.createElement('div');
    host.className = 'book-flip-stage book-perspective';
    host.style.top = ((rowRect.top - innerRect.top) / currentScale) + 'px';
    host.style.left = ((rowRect.left - innerRect.left) / currentScale) + 'px';
    host.style.width = (rowRect.width / currentScale) + 'px';
    host.style.height = (rowRect.height / currentScale) + 'px';

    var leaf = document.createElement('div');
    leaf.className = 'book-flip-leaf ' + (direction === 'next' ? 'book-flip-leaf-next' : 'book-flip-leaf-prev');

    var frontFace = document.createElement('div');
    frontFace.className = 'book-flip-face';
    var frontClone = frontSrc.cloneNode(true);
    frontClone.style.width = '100%';
    frontFace.appendChild(frontClone);
    var sh1 = document.createElement('div');
    sh1.className = 'book-flip-spine-shadow';
    frontFace.appendChild(sh1);

    var backFace = document.createElement('div');
    backFace.className = 'book-flip-face book-flip-face-back';
    var backClone = backSrc.cloneNode(true);
    backClone.style.width = '100%';
    backFace.appendChild(backClone);
    var sh2 = document.createElement('div');
    sh2.className = 'book-flip-spine-shadow';
    backFace.appendChild(sh2);

    leaf.appendChild(frontFace);
    leaf.appendChild(backFace);
    host.appendChild(leaf);
    scaleInner.appendChild(host);

    flipTimer = setTimeout(clearFlipOverlay, 510);
  }

  function getComputedScale(activeSpreadEl) {
    if (isMobile() || !activeSpreadEl) return 1;
    var natW = activeSpreadEl.offsetWidth || 1580;
    var natH = activeSpreadEl.offsetHeight || 920;
    if (!fitToScreen) return manualZoom;
    var padW = Math.max(200, stage.clientWidth - 48);
    if (META.isVerticalSystem) {
      return Math.max(0.45, Math.min(padW / natW, 1.05));
    }
    var padH = Math.max(200, stage.clientHeight - 92);
    return Math.max(0.28, Math.min(padW / natW, padH / natH, 1.25));
  }

  function applyScale() {
    var activeSpread = document.querySelector('.book-spread-item.is-active');
    if (!activeSpread) return;
    if (isMobile()) {
      scaleInner.style.transform = 'none';
      scaleBox.style.width = '100%';
      scaleBox.style.height = 'auto';
      return;
    }
    var natW = activeSpread.offsetWidth || 1580;
    var natH = activeSpread.offsetHeight || 920;
    var s = getComputedScale(activeSpread);
    scaleInner.style.transform = 'scale(' + s + ')';
    scaleBox.style.width = Math.ceil(natW * s) + 'px';
    scaleBox.style.height = Math.ceil(natH * s) + 'px';
    if (zoomResetBtn) zoomResetBtn.textContent = Math.round(s * 100) + '%';
    if (fitBtn) fitBtn.classList.toggle('is-active', fitToScreen);
  }

  function renderPills(totalViews, currentView) {
    if (!navPills) return;
    navPills.innerHTML = '';
    for (var i = 0; i < totalViews; i++) {
      (function(idx){
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'book-nav-pill' + (idx === currentView ? ' is-active' : '');
        if (!isMobile() && META.isDoublePage) {
          var p1 = idx * 2 + 1;
          var p2 = Math.min(p1 + 1, META.pageCount);
          btn.textContent = p1 === p2 ? String(p1) : (p1 + '-' + p2);
          btn.title = META.pageLabelsDesktop[idx] || '';
        } else {
          btn.textContent = String(idx + 1);
          btn.title = META.pageLabelsMobile[idx] || '';
        }
        btn.addEventListener('click', function(){ goToView(idx); });
        navPills.appendChild(btn);
      })(i);
    }
  }

  function syncDom(animateFromSpread) {
    var mobile = isMobile();
    document.body.dataset.mobileView = mobile ? 'true' : 'false';
    var totalViews = getTotalViews();
    var currentView = Math.max(0, Math.min(getCurrentView(), totalViews - 1));
    var targetSpread = (!mobile && META.isDoublePage)
      ? currentView
      : (META.isDoublePage ? Math.floor(activePageIndex / 2) : activePageIndex);

    for (var i = 0; i < spreads.length; i++) {
      spreads[i].classList.toggle('is-active', i === targetSpread);
    }

    var allSlots = document.querySelectorAll('[data-book-page-slot]');
    for (var s = 0; s < allSlots.length; s++) {
      var slot = allSlots[s];
      var slotPage = parseInt(slot.getAttribute('data-book-page-index') || '-1', 10);
      slot.classList.toggle('is-mobile-active-page', mobile && slotPage === activePageIndex);
    }

    var bottomStats = document.querySelectorAll('[data-book-bottom-stats-page]');
    for (var b = 0; b < bottomStats.length; b++) {
      var el = bottomStats[b];
      var isStatsSpread = Math.floor(META.statsPageIndex / 2) === targetSpread;
      var showOnMobile = META.isDoublePage
        ? (activePageIndex === META.statsPageIndex || (META.statsPageIndex >= META.pageCount && isStatsSpread))
        : (activePageIndex === META.statsPageIndex);
      el.classList.toggle('is-mobile-hidden', mobile && !showOnMobile);
    }

    if (navLabel) {
      if (!mobile && META.isDoublePage) {
        var p1 = currentView * 2 + 1;
        var p2 = Math.min(p1 + 1, META.pageCount);
        navLabel.textContent = p1 === p2
          ? ('Page ' + p1 + ' / ' + META.pageCount)
          : ('Pages ' + p1 + '–' + p2 + ' / ' + META.pageCount);
      } else {
        navLabel.textContent = 'Page ' + (activePageIndex + 1) + ' / ' + META.pageCount;
      }
    }

    var hasMulti = totalViews > 1;
    var canPrev = hasMulti && currentView > 0;
    var canNext = hasMulti && currentView < totalViews - 1;
    if (prevSideBtn) prevSideBtn.hidden = !canPrev;
    if (nextSideBtn) nextSideBtn.hidden = !canNext;
    if (prevBarBtn) prevBarBtn.disabled = !canPrev;
    if (nextBarBtn) nextBarBtn.disabled = !canNext;
    var navbar = document.getElementById('book-navbar');
    if (navbar) navbar.style.display = (hasMulti && !isHudHidden) ? 'flex' : 'none';

    renderPills(totalViews, currentView);
    syncSystemFrameSvgs();
    applyScale();

    if (typeof animateFromSpread === 'number' && animateFromSpread !== targetSpread) {
      playDesktopFlip(animateFromSpread, targetSpread);
    }
  }

  function goToView(targetView) {
    var totalViews = getTotalViews();
    var clampedView = Math.max(0, Math.min(targetView, totalViews - 1));
    var prevSpread = Math.floor(activePageIndex / 2);
    if (!isMobile() && META.isDoublePage) {
      var nextPage = Math.min(clampedView * 2, META.pageCount - 1);
      if (nextPage === activePageIndex && clampedView === getCurrentView()) return;
      activePageIndex = nextPage;
      syncDom(prevSpread);
    } else {
      if (clampedView === activePageIndex) return;
      activePageIndex = clampedView;
      stage.scrollTop = 0;
      syncDom();
    }
  }

  if (prevSideBtn) prevSideBtn.addEventListener('click', function(){ goToView(getCurrentView() - 1); });
  if (nextSideBtn) nextSideBtn.addEventListener('click', function(){ goToView(getCurrentView() + 1); });
  if (prevBarBtn) prevBarBtn.addEventListener('click', function(){ goToView(getCurrentView() - 1); });
  if (nextBarBtn) nextBarBtn.addEventListener('click', function(){ goToView(getCurrentView() + 1); });

  if (fitBtn) fitBtn.addEventListener('click', function(){ fitToScreen = !fitToScreen; applyScale(); });
  if (zoomResetBtn) zoomResetBtn.addEventListener('click', function(){ fitToScreen = false; manualZoom = 1; applyScale(); });
  if (zoomInBtn) zoomInBtn.addEventListener('click', function(){
    var s = getComputedScale(document.querySelector('.book-spread-item.is-active'));
    fitToScreen = false; manualZoom = Math.min(1.5, Math.round((s + 0.1) * 100) / 100); applyScale();
  });
  if (zoomOutBtn) zoomOutBtn.addEventListener('click', function(){
    var s = getComputedScale(document.querySelector('.book-spread-item.is-active'));
    fitToScreen = false; manualZoom = Math.max(0.4, Math.round((s - 0.1) * 100) / 100); applyScale();
  });

  function setHudHidden(next) {
    isHudHidden = Boolean(next);
    document.body.classList.toggle('is-hud-hidden', isHudHidden);
    syncDom();
  }

  if (hideHudBtn) hideHudBtn.addEventListener('click', function(){ setHudHidden(true); });
  if (restoreHudBtn) restoreHudBtn.addEventListener('click', function(){ setHudHidden(false); });

  if (fsBtn) {
    if (!document.fullscreenEnabled) {
      fsBtn.style.display = 'none';
    } else {
      fsBtn.addEventListener('click', function(){
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(function(){});
        } else if (document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(function(){});
        }
      });
    }
  }

  var modal = document.getElementById('book-skill-modal');
  var modalShell = document.getElementById('book-skill-modal-shell');
  var modalClose = document.getElementById('book-skill-modal-close');
  var modalHeadTitle = document.getElementById('book-skill-modal-head-title');
  var modalSectionBadge = document.getElementById('book-skill-modal-section');
  var modalFeaturedBadge = document.getElementById('book-skill-modal-featured');
  var modalTitle = document.getElementById('book-skill-modal-title');
  var modalShort = document.getElementById('book-skill-modal-short');
  var modalDesc = document.getElementById('book-skill-modal-desc');
  var modalIconBox = document.getElementById('book-skill-modal-icon');

  function closeSkillModal() {
    if (modal) modal.classList.remove('is-open');
  }

  function openSkillModal(skillId, articleEl) {
    if (!modal || !META.skills) return;
    var info = META.skills[skillId];
    if (!info) return;

    var sys = META.systemPalette;
    var comic = META.comicPalette;
    var isSys = META.themeKind === 'procedural-system';
    var isScroll = META.themeKind === 'procedural-scroll';
    var isComic = META.themeKind === 'procedural-comic';

    if (modalShell) {
      if (isSys && sys) {
        modalShell.style.background = sys.panelBg;
        modalShell.style.border = '2px solid ' + sys.borderOuter;
        modalShell.style.boxShadow = '0 0 32px ' + sys.glowStrong + ', 0 24px 54px rgba(0,0,0,0.9)';
        modalShell.style.borderRadius = '6px';
        modalShell.style.color = sys.softText;
      } else if (isComic && comic) {
        modalShell.style.background = comic.paperBg;
        modalShell.style.border = '3px solid ' + comic.ink;
        modalShell.style.boxShadow = '8px 8px 0 ' + comic.ink;
        modalShell.style.borderRadius = '0px';
        modalShell.style.color = comic.ink;
      } else if (isScroll) {
        modalShell.style.background = 'linear-gradient(180deg, #edeae2 0%, #dfd9cb 100%)';
        modalShell.style.border = '2px solid #967223';
        modalShell.style.boxShadow = '0 24px 60px rgba(0,0,0,0.85)';
        modalShell.style.borderRadius = '8px';
        modalShell.style.color = '#1d150f';
      } else {
        modalShell.style.background = 'linear-gradient(180deg, #e7dac0 0%, #d5c09b 100%)';
        modalShell.style.border = '2px solid rgba(168, 85, 247, 0.55)';
        modalShell.style.boxShadow = '0 24px 60px rgba(0,0,0,0.88)';
        modalShell.style.borderRadius = '8px';
        modalShell.style.color = '#1d150f';
      }
    }

    var headEl = modalHeadTitle && modalHeadTitle.parentElement;
    if (headEl) {
      if (isSys && sys) {
        headEl.style.background = 'rgba(8, 22, 42, 0.75)';
        headEl.style.borderBottom = '1px solid ' + sys.borderInner;
        headEl.style.color = sys.bright;
      } else if (isComic && comic) {
        headEl.style.backgroundColor = comic.paperBg;
        headEl.style.backgroundImage = 'radial-gradient(' + comic.benDayDot + ' 1.45px, transparent 1.65px)';
        headEl.style.backgroundSize = '7px 7px';
        headEl.style.borderBottom = '2.5px solid ' + comic.ink;
        headEl.style.color = comic.ink;
      } else if (isScroll) {
        headEl.style.background = 'linear-gradient(180deg, #c79c30 0%, #e7cb65 50%, #b38922 100%)';
        headEl.style.borderBottom = '1px solid #755613';
        headEl.style.color = '#2b1f09';
      } else {
        headEl.style.background = 'linear-gradient(180deg, #272225 0%, #171416 100%)';
        headEl.style.borderBottom = '1.5px solid rgba(168, 85, 247, 0.55)';
        headEl.style.color = '#efe1c2';
      }
    }

    if (modalHeadTitle) {
      if (isComic && comic) {
        modalHeadTitle.textContent = info.name || 'Compétence';
        modalHeadTitle.style.fontFamily = "'Bangers', 'Barlow Condensed', sans-serif";
        modalHeadTitle.style.background = comic.ribbonBg;
        modalHeadTitle.style.color = comic.ink;
        modalHeadTitle.style.border = '2.5px solid ' + comic.ink;
        modalHeadTitle.style.boxShadow = '3px 3px 0 ' + comic.ink;
        modalHeadTitle.style.padding = '3px 12px';
        modalHeadTitle.style.transform = 'rotate(-1.2deg)';
        modalHeadTitle.style.display = 'inline-block';
      } else {
        modalHeadTitle.textContent = isSys ? '< DÉTAIL DE COMPÉTENCE >' : (info.sectionTitle || 'Détail de compétence');
        modalHeadTitle.style.fontFamily = isSys ? "'Chakra Petch', sans-serif" : "'Cinzel', Georgia, serif";
        modalHeadTitle.style.background = 'transparent';
        modalHeadTitle.style.border = 'none';
        modalHeadTitle.style.boxShadow = 'none';
        modalHeadTitle.style.padding = '0';
        modalHeadTitle.style.transform = 'none';
      }
    }

    if (modalClose) {
      if (isComic && comic) {
        modalClose.style.borderRadius = '9999px';
        modalClose.style.width = '30px';
        modalClose.style.height = '30px';
        modalClose.style.background = comic.accentBg;
        modalClose.style.color = '#ffffff';
        modalClose.style.border = '2.5px solid ' + comic.ink;
        modalClose.style.boxShadow = '2px 2px 0 ' + comic.ink;
      } else {
        modalClose.style.borderRadius = '4px';
        modalClose.style.width = '26px';
        modalClose.style.height = '26px';
        modalClose.style.background = 'rgba(15, 23, 42, 0.45)';
        modalClose.style.color = 'inherit';
        modalClose.style.border = '1px solid rgba(148, 163, 184, 0.35)';
        modalClose.style.boxShadow = 'none';
      }
    }

    if (modalSectionBadge) {
      if ((isSys && info.sectionTitle && sys) || (isComic && info.sectionTitle && comic)) {
        modalSectionBadge.style.display = 'inline-block';
        modalSectionBadge.textContent = info.sectionTitle;
        if (isComic && comic) {
          modalSectionBadge.style.borderColor = comic.ink;
          modalSectionBadge.style.background = comic.ribbonBg;
          modalSectionBadge.style.color = comic.ink;
          modalSectionBadge.style.borderWidth = '2px';
          modalSectionBadge.style.fontFamily = "'Barlow Condensed', sans-serif";
          modalSectionBadge.style.fontWeight = '800';
        } else if (sys) {
          modalSectionBadge.style.borderColor = sys.borderInner;
          modalSectionBadge.style.background = 'transparent';
          modalSectionBadge.style.color = sys.mutedText;
        }
      } else {
        modalSectionBadge.style.display = 'none';
      }
    }

    if (modalFeaturedBadge) {
      modalFeaturedBadge.style.display = info.isFeatured ? 'inline-block' : 'none';
      if (isSys && sys) {
        modalFeaturedBadge.style.borderColor = sys.borderOuter;
        modalFeaturedBadge.style.color = sys.bright;
        modalFeaturedBadge.style.background = sys.glow;
      } else if (isComic && comic) {
        modalFeaturedBadge.style.borderColor = comic.ink;
        modalFeaturedBadge.style.borderWidth = '2px';
        modalFeaturedBadge.style.color = '#ffffff';
        modalFeaturedBadge.style.background = comic.accentBg;
        modalFeaturedBadge.style.fontFamily = "'Barlow Condensed', sans-serif";
        modalFeaturedBadge.style.fontWeight = '800';
      } else {
        modalFeaturedBadge.style.borderColor = 'rgba(133,94,16,0.5)';
        modalFeaturedBadge.style.color = '#5a3f09';
        modalFeaturedBadge.style.background = 'rgba(166,124,30,0.16)';
      }
    }

    if (modalTitle) {
      modalTitle.textContent = isSys ? ('[ ' + (info.name || 'Compétence') + ' ]') : (info.name || 'Compétence');
      modalTitle.style.fontFamily = isSys
        ? "'Chakra Petch', sans-serif"
        : isComic
          ? "'Barlow Condensed', sans-serif"
          : "'Cinzel', Georgia, serif";
      modalTitle.style.fontStyle = isComic ? 'italic' : 'normal';
      modalTitle.style.textTransform = isComic ? 'uppercase' : 'none';
      modalTitle.style.color = isSys && sys ? sys.bright : (isComic && comic ? comic.ink : '#17110b');
      modalTitle.style.textShadow = isSys && sys ? ('0 0 10px ' + sys.glow) : 'none';
    }

    if (modalShort) {
      if (info.shortDescription) {
        modalShort.style.display = 'block';
        modalShort.textContent = info.shortDescription;
        modalShort.style.color = isSys && sys ? sys.mutedText : (isComic ? '#3c3328' : '#4d3c28');
        modalShort.style.fontFamily = isComic ? "'Comic Neue', Inter, sans-serif" : "'Inter', sans-serif";
      } else {
        modalShort.style.display = 'none';
      }
    }

    if (modalDesc) {
      modalDesc.textContent = info.description || 'Aucune description détaillée.';
      if (isSys && sys) {
        modalDesc.style.background = sys.cardBg;
        modalDesc.style.border = '1px solid ' + sys.borderInner;
        modalDesc.style.color = sys.softText;
        modalDesc.style.boxShadow = 'none';
        modalDesc.style.borderRadius = '6px';
        modalDesc.style.fontFamily = "'Inter', sans-serif";
      } else if (isComic && comic) {
        modalDesc.style.background = comic.cardBg;
        modalDesc.style.border = '2px solid ' + comic.ink;
        modalDesc.style.color = comic.ink;
        modalDesc.style.boxShadow = '3px 3px 0 ' + comic.ink;
        modalDesc.style.borderRadius = '0px';
        modalDesc.style.fontFamily = "'Comic Neue', Inter, sans-serif";
        modalDesc.style.fontWeight = '700';
      } else {
        modalDesc.style.background = 'rgba(255, 250, 238, 0.45)';
        modalDesc.style.border = '1px solid rgba(107, 84, 52, 0.35)';
        modalDesc.style.color = '#221912';
        modalDesc.style.boxShadow = 'none';
        modalDesc.style.borderRadius = '6px';
        modalDesc.style.fontFamily = "'Inter', sans-serif";
        modalDesc.style.fontWeight = '400';
      }
    }

    if (modalIconBox) {
      modalIconBox.innerHTML = '';
      if (isSys && sys) {
        modalIconBox.style.border = '2px solid ' + sys.borderOuter;
        modalIconBox.style.background = sys.iconInnerBg;
        modalIconBox.style.boxShadow = '0 0 12px ' + sys.glow;
        modalIconBox.style.borderRadius = '5px';
      } else if (isComic && comic) {
        modalIconBox.style.border = '3px solid ' + comic.ink;
        modalIconBox.style.background = comic.cardBg;
        modalIconBox.style.boxShadow = '4px 4px 0 ' + comic.ink;
        modalIconBox.style.borderRadius = '0px';
      } else {
        modalIconBox.style.border = '2px solid #594322';
        modalIconBox.style.background = '#1f1915';
        modalIconBox.style.boxShadow = 'none';
        modalIconBox.style.borderRadius = '5px';
      }
      var imgEl = articleEl ? articleEl.querySelector('img') : null;
      if (imgEl && imgEl.getAttribute('src')) {
        var clonedImg = document.createElement('img');
        clonedImg.src = imgEl.getAttribute('src');
        clonedImg.alt = info.name || '';
        modalIconBox.appendChild(clonedImg);
      } else {
        var ph = document.createElement('span');
        ph.textContent = '★';
        ph.style.fontSize = '24px';
        ph.style.opacity = '0.55';
        modalIconBox.appendChild(ph);
      }
    }

    modal.classList.add('is-open');
  }

  if (META.hasAnyCompact) {
    stage.addEventListener('click', function(e){
      var target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      var card = target.closest('[data-skill-id][data-skill-compact="true"]');
      if (!card) return;
      var skId = card.getAttribute('data-skill-id');
      if (skId && META.skills[skId] && META.skills[skId].isCompact) {
        openSkillModal(skId, card);
      }
    });
  }

  if (modal) {
    modal.addEventListener('click', function(e){
      if (e.target === modal) closeSkillModal();
    });
  }
  if (modalClose) {
    modalClose.addEventListener('click', closeSkillModal);
  }

  window.addEventListener('keydown', function(e){
    if (e.key === 'Escape') {
      if (modal && modal.classList.contains('is-open')) {
        e.preventDefault();
        closeSkillModal();
        return;
      }
      if (isHudHidden) {
        e.preventDefault();
        setHudHidden(false);
        return;
      }
      return;
    }
    if ((e.key === 'h' || e.key === 'H') && !e.altKey && !e.ctrlKey && !e.metaKey) {
      if (modal && modal.classList.contains('is-open')) return;
      var ae = document.activeElement;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return;
      e.preventDefault();
      setHudHidden(!isHudHidden);
    }
  });

  window.addEventListener('resize', function(){
    syncDom();
  });

  syncDom();
})();`;
}

/**
 * Génère le fichier HTML complet, 100 % autonome, fidèle au thème actif et navigable
 * sur PC (double-page 3D + zoom) comme sur mobile (1 page + swipe).
 */
export async function buildInteractiveBookHtml(
  sheet: CharacterSheet
): Promise<ExportInteractiveBookResult> {
  const distributed = distributeSheetByPages(sheet);
  const spreadCount = distributed.isDoublePage
    ? distributed.spreadCount
    : distributed.pages.length;
  const pageCount = distributed.pages.length;

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '0';
  host.style.pointerEvents = 'none';
  host.style.opacity = '1';
  document.body.appendChild(host);

  const root = createRoot(host);
  const assetCache = new Map<string, string>();
  const spreadMarkups: string[] = [];

  try {
    for (let sIdx = 0; sIdx < spreadCount; sIdx += 1) {
      root.render(
        createElement(
          CanvasInteractionProvider,
          { value: { readOnly: true } },
          createElement(ThemeRenderer, {
            sheet,
            viewIndex: sIdx,
            singlePageIndex: distributed.isDoublePage ? undefined : sIdx,
            mobileFluid: false,
          })
        )
      );

      if ('fonts' in document && document.fonts?.ready) {
        await document.fonts.ready;
      }
      const imgs = Array.from(host.querySelectorAll('img'));
      if (imgs.length > 0) {
        await Promise.all(imgs.map((img) => waitForImageElement(img)));
      }
      await waitDoubleRaf();

      const renderedEl = host.firstElementChild as HTMLElement | null;
      if (!renderedEl) {
        throw new ExportInteractiveBookError(
          `Impossible de générer le rendu de la vue ${sIdx + 1}.`
        );
      }

      const clone = renderedEl.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('[data-export-ignore="true"]').forEach((el) => {
        el.remove();
      });
      await inlineExternalImagesInClone(clone, assetCache);

      spreadMarkups.push(
        `<div class="book-spread-item${sIdx === 0 ? ' is-active' : ''}" data-spread-wrapper="${sIdx}">${clone.outerHTML}</div>`
      );
    }
  } finally {
    root.unmount();
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }

  const appCss = collectActiveStylesheetCss();
  const titleText =
    sheet.characterName?.trim() || sheet.sheetTitle.trim() || 'Grimoire JDR';
  const pageLabelsDesktop = Array.from({ length: spreadCount }, (_, sIdx) => {
    if (!distributed.isDoublePage) {
      return getPageLabel(sIdx, distributed.pages[sIdx], false);
    }
    const p1 = getPageLabel(sIdx * 2, distributed.pages[sIdx * 2], true, true);
    const p2 =
      sIdx * 2 + 1 < pageCount
        ? getPageLabel(sIdx * 2 + 1, distributed.pages[sIdx * 2 + 1], true, true)
        : null;
    return p2 ? `${p1} | ${p2}` : p1;
  });
  const pageLabelsMobile = distributed.pages.map((p, idx) =>
    getPageLabel(idx, p, distributed.isDoublePage, false)
  );

  const themeDef = getThemeDefinition(sheet);
  const isVerticalSystem = themeDef.kind === 'procedural-system';
  const systemPalette = getSystemPalette(sheet.runeAccent ?? 'cyan');
  const comicPalette = getComicPalette(sheet.runeAccent ?? 'crimson');
  const skillsMap: Record<string, EmbeddedSkillMeta> = {};
  for (const sec of sheet.sections) {
    const secTitle = sec.title.trim().replace(/\s*:+\s*$/, '');
    for (const sk of sec.skills) {
      skillsMap[sk.id] = {
        name: sk.name,
        shortDescription: sk.shortDescription?.trim() ?? '',
        description: sk.description,
        isFeatured: Boolean(sk.isFeatured),
        isCompact: resolveSkillCompact(sk, sheet),
        sectionTitle: secTitle,
      };
    }
  }
  const hasAnyCompact = Object.values(skillsMap).some((s) => s.isCompact);

  const prefix =
    sheet.theme === 'scroll'
      ? 'parchemin'
      : sheet.theme === 'system'
        ? 'systeme'
        : sheet.theme === 'comic'
          ? 'comic'
          : sheet.theme === 'custom'
            ? 'fiche'
            : 'grimoire';
  const filename = `${prefix}-${buildSheetFileSlug(sheet)}.html`;

  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(titleText)} — Livre Interactif</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bangers&family=Barlow+Condensed:ital,wght@0,600;0,700;0,800;1,600;1,700;1,800&family=Chakra+Petch:wght@500;600;700&family=Cinzel:wght@400;600;700&family=Comic+Neue:wght@400;700&family=Inter:wght@400;500;600&family=Rajdhani:wght@500;600;700&display=swap" rel="stylesheet" crossorigin="anonymous" />
  <style>
${appCss}
${STANDALONE_READER_CSS}
  </style>
</head>
<body>
  <div class="book-reader-shell">
    <header class="book-reader-topbar">
      <div class="book-reader-title">${escapeHtml(titleText)}</div>
      <div class="book-reader-actions">
        <div class="book-desktop-only" style="display:flex;align-items:center;gap:4px;">
          <button type="button" id="book-zoom-out" class="book-reader-btn" aria-label="Zoom arrière">−</button>
          <button type="button" id="book-zoom-reset" class="book-reader-btn" title="Zoom 100%">100%</button>
          <button type="button" id="book-zoom-in" class="book-reader-btn" aria-label="Zoom avant">+</button>
          <button type="button" id="book-fit-btn" class="book-reader-btn is-active">Ajuster</button>
        </div>
        <button type="button" id="book-hide-hud" class="book-reader-btn" title="Masquer les barres d'interface (H)">Masquer HUD</button>
        <button type="button" id="book-fs-btn" class="book-reader-btn book-desktop-only">Plein écran</button>
      </div>
    </header>

    <button type="button" id="book-restore-hud" class="book-hud-restore" title="Afficher le HUD (H)" aria-label="Afficher le HUD (H)">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
    </button>

    <main id="book-stage" class="book-stage">
      <button type="button" id="book-prev-side" class="book-side-arrow is-prev" aria-label="Page précédente" hidden>&#8249;</button>
      <div id="book-scale-box" class="book-scale-box">
        <div id="book-scale-inner" class="book-scale-inner">
          ${spreadMarkups.join('\n          ')}
        </div>
      </div>
      <button type="button" id="book-next-side" class="book-side-arrow is-next" aria-label="Page suivante" hidden>&#8250;</button>
    </main>

    <nav id="book-navbar" class="book-navbar" aria-label="Navigation des pages">
      <button type="button" id="book-prev-bar" class="book-reader-btn" aria-label="Page précédente">&larr;</button>
      <span id="book-nav-label" class="book-nav-label">Page 1 / ${pageCount}</span>
      <div id="book-nav-pills" class="book-nav-pills"></div>
      <button type="button" id="book-next-bar" class="book-reader-btn" aria-label="Page suivante">&rarr;</button>
    </nav>

    <div id="book-skill-modal" class="book-skill-modal-backdrop" role="dialog" aria-modal="true" aria-label="Détail de compétence">
      <div id="book-skill-modal-shell" class="book-skill-modal-shell">
        <div class="book-skill-modal-head">
          <span id="book-skill-modal-head-title" style="font-size:12.5px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;">&lt; DÉTAIL DE COMPÉTENCE &gt;</span>
          <button type="button" id="book-skill-modal-close" class="book-skill-modal-close" aria-label="Fermer">&times;</button>
        </div>
        <div class="book-skill-modal-body">
          <div class="book-skill-modal-top">
            <div id="book-skill-modal-icon" class="book-skill-modal-icon"></div>
            <div style="min-width:0;flex:1;">
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                <span id="book-skill-modal-section" style="display:none;font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:0.1em;padding:2px 7px;border:1px solid;"></span>
                <span id="book-skill-modal-featured" style="display:none;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;padding:2px 7px;border:1px solid;">Compétence Signature</span>
              </div>
              <h2 id="book-skill-modal-title" style="margin:0 0 6px;font-size:21px;font-weight:700;line-height:1.2;word-break:break-word;"></h2>
              <p id="book-skill-modal-short" style="display:none;margin:0;font-size:13px;line-height:1.35;"></p>
            </div>
          </div>
          <div id="book-skill-modal-desc" class="book-skill-modal-desc"></div>
        </div>
      </div>
    </div>
  </div>
  <script>
${buildReaderScript({
  pageCount,
  spreadCount,
  isDoublePage: distributed.isDoublePage,
  isVerticalSystem,
  statsPageIndex: distributed.statsPageIndex,
  pageLabelsDesktop,
  pageLabelsMobile,
  hasAnyCompact,
  themeKind: themeDef.kind,
  systemPalette,
  comicPalette,
  skills: skillsMap,
})}
  </script>
</body>
</html>`;

  const sizeBytes = new Blob([html], { type: 'text/html;charset=utf-8' }).size;

  return {
    html,
    filename,
    sizeBytes,
    pageCount,
    spreadCount,
  };
}

export async function exportInteractiveBookHtml(
  sheet: CharacterSheet
): Promise<Omit<ExportInteractiveBookResult, 'html'>> {
  const result = await buildInteractiveBookHtml(sheet);
  const blob = new Blob([result.html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = result.filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);

  return {
    filename: result.filename,
    sizeBytes: result.sizeBytes,
    pageCount: result.pageCount,
    spreadCount: result.spreadCount,
  };
}
