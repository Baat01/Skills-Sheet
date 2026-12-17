import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { CanvasInteractionProvider } from '../components/canvas/CanvasInteractionContext';
import { ThemeRenderer } from '../components/canvas/ThemeRenderer';
import { distributeSheetByPages, getPageLabel } from '../themes/layoutHelpers';
import type { CharacterSheet } from '../types/sheet';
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
    background: radial-gradient(ellipse at 50% 0%, #111524 0%, #070609 65%, #030305 100%);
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
    .book-scroll-root {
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
      padding: 3px !important;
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

    .book-page-face > div {
      padding: 8px !important;
    }

    .book-page-face > div > div:nth-child(2) {
      min-height: 400px !important;
    }

    .book-page-face > div > div:nth-child(2) > div:nth-child(2) {
      padding: 12px 10px !important;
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

    dl {
      width: 100% !important;
      max-width: 100% !important;
    }

    dl > div {
      width: 100% !important;
      white-space: normal !important;
    }
  }
`;

function buildReaderScript(meta: {
  pageCount: number;
  spreadCount: number;
  isDoublePage: boolean;
  statsPageIndex: number;
  pageLabelsDesktop: string[];
  pageLabelsMobile: string[];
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

  var activePageIndex = 0;
  var fitToScreen = true;
  var manualZoom = 1;
  var lastWheelTime = 0;
  var touchStart = null;
  var flipTimer = null;

  function isMobile() {
    return window.innerWidth < 900;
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
    if (navbar) navbar.style.display = hasMulti ? 'flex' : 'none';

    renderPills(totalViews, currentView);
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

  window.addEventListener('keydown', function(e){
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goToView(getCurrentView() + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goToView(getCurrentView() - 1);
    }
  });

  stage.addEventListener('wheel', function(e){
    if (getTotalViews() <= 1) return;
    var delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 12) return;
    var hasScroll = stage.scrollHeight > stage.clientHeight + 10;
    if (hasScroll && !e.shiftKey) {
      var atTop = stage.scrollTop <= 2;
      var atBottom = stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 2;
      if ((delta < 0 && !atTop) || (delta > 0 && !atBottom)) return;
    }
    var now = Date.now();
    if (now - lastWheelTime < 450) return;
    if (delta > 0 && getCurrentView() < getTotalViews() - 1) {
      lastWheelTime = now;
      goToView(getCurrentView() + 1);
    } else if (delta < 0 && getCurrentView() > 0) {
      lastWheelTime = now;
      goToView(getCurrentView() - 1);
    }
  }, { passive: true });

  stage.addEventListener('touchstart', function(e){
    if (e.touches.length === 1) {
      touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  }, { passive: true });

  stage.addEventListener('touchend', function(e){
    if (!touchStart || !e.changedTouches[0]) return;
    var dx = e.changedTouches[0].clientX - touchStart.x;
    var dy = e.changedTouches[0].clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) goToView(getCurrentView() + 1);
      else goToView(getCurrentView() - 1);
    }
  }, { passive: true });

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

  const prefix =
    sheet.theme === 'scroll'
      ? 'parchemin'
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
  <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet" />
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
        <button type="button" id="book-fs-btn" class="book-reader-btn book-desktop-only">Plein écran</button>
      </div>
    </header>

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
  </div>
  <script>
${buildReaderScript({
  pageCount,
  spreadCount,
  isDoublePage: distributed.isDoublePage,
  statsPageIndex: distributed.statsPageIndex,
  pageLabelsDesktop,
  pageLabelsMobile,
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
